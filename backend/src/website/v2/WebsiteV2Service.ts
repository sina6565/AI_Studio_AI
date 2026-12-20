import { ZodError } from 'zod';
import { cleanFileContinuation, extractJson, parsePartialFiles } from './llmJson';
import { sanitizeGeneratedFiles, validateGeneratedPath } from './pathSafety';
import { renderComponentFiles, renderShellFiles } from './design';
import { isDarkColor } from './color';
import { applyTextEdits, TextEdit } from './textEdits';
import { themeFor } from './themes';
import { EditFocus, MAX_FILE_CHARS, editPrompt, layoutPrompt, pagePrompt, planPrompt, planRetryPrompt, repairPrompt, stylesPrompt } from './prompts';
import { BuildResult, SandboxBuilder } from './SandboxBuilder';
import {
  PagePlan, ProgressReport, SitePlan, SourceFiles, TextGenerate, WebsiteBrief, WebsiteBuildError,
  pageComponentName, pageFilePath, sitePlanSchema,
} from './types';

/**
 * Website Builder v2 pipeline: plan → generate → sandbox build → verify →
 * repair (max N) → artifacts. Design inspired by the per-task
 * build/test/repair loop idea of chaitin/MonkeyCode (concept only; no code
 * from that AGPL-3.0 project is used).
 */

export interface RepairRecord {
  iteration: number;
  stage?: string;
  errorCount: number;
  errorsSample: string[];
  changedFiles: string[];
  rejected: string[];
}

export interface WebsiteV2Result {
  plan: SitePlan;
  files: SourceFiles;
  changedFiles: string[];
  build: BuildResult;
  repairs: RepairRecord[];
  llmCalls: number;
}

export interface WebsiteV2Options {
  maxRepairs: number;
  providerRetryDelayMs: number;
  maxRateLimitWaitMs: number;
  /** Continuation calls allowed for one truncated reply. */
  maxContinuations: number;
  /**
   * 'deterministic' (default): styles.css, Layout and Placeholder come from the
   * built-in design system. 'llm': the model writes styles and layout (old path).
   */
  shell: 'deterministic' | 'llm';
}

/** Apply the builder's structured choices to a validated plan (theme palette/type are authoritative). */
export function applyBrief(plan: SitePlan, brief?: WebsiteBrief): SitePlan {
  if (!brief) return plan;
  const theme = themeFor(brief.theme);
  return {
    ...plan,
    ...(theme ? { palette: { ...theme.palette }, fontStyle: theme.fontStyle, theme: theme.id } : {}),
    ...(brief.fontStyle ? { fontStyle: brief.fontStyle } : {}),
    ...(brief.location ? { location: { ...brief.location } } : {}),
  };
}

function isTruncation(error: unknown): boolean {
  return /Unterminated|Unexpected end|end of JSON|no JSON object/i.test((error as Error)?.message || '');
}

export function continuationPrompt(prompt: string, partial: string): string {
  return [
    prompt,
    '',
    'You already started replying, but your reply was cut off by a length limit. Your partial reply is between the markers:',
    '<<<PARTIAL',
    partial,
    'PARTIAL>>>',
    'Output ONLY the remaining characters that come right after the partial reply, starting at the exact next character. Do not repeat anything, no markdown fences, no explanation: partial + your output must be the complete JSON object.',
  ].join('\n');
}

export function fileContinuationPrompt(prompt: string, filePath: string, contentSoFar: string): string {
  return [
    prompt,
    '',
    `Your reply was cut off by a length limit while writing ${filePath}. The file so far is between the markers:`,
    '<<<FILE',
    contentSoFar,
    'FILE>>>',
    `Output ONLY the rest of ${filePath} as raw source code, starting at the exact next character after the marker. No JSON, no escaping, no markdown fences, no explanation, and do not repeat anything already written.`,
  ].join('\n');
}

/** Append raw continuation text, dropping an overlap the model repeated. */
export function joinRaw(soFar: string, next: string): string {
  const maxOverlap = Math.min(400, soFar.length, next.length);
  for (let size = maxOverlap; size >= 16; size -= 1) {
    if (soFar.endsWith(next.slice(0, size))) return soFar + next.slice(size);
  }
  return soFar + next;
}

/** Stitch a continuation onto a truncated reply, removing fences and overlap. */
export function joinContinuation(partial: string, more: string): string {
  let next = more.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^\s*```(?:json|JSON)?\s*\n?/, '').replace(/\n?```\s*$/, '');
  if (/^\s*\{/.test(next) && /^\s*(?:```(?:json|JSON)?\s*)?\{/.test(partial)) {
    // The model restarted from scratch instead of continuing.
    return next;
  }
  const maxOverlap = Math.min(300, partial.length, next.length);
  for (let size = maxOverlap; size >= 12; size -= 1) {
    if (partial.endsWith(next.slice(0, size))) {
      next = next.slice(size);
      break;
    }
  }
  return partial + next;
}

function retryAfterMs(error: unknown): number | null {
  let current: any = error;
  for (let depth = 0; current && depth < 3; depth += 1) {
    if (typeof current.retryAfterMs === 'number' && current.retryAfterMs >= 0) return current.retryAfterMs;
    current = current.cause;
  }
  return null;
}

function causeMessage(error: unknown): string {
  const cause = (error as any)?.cause;
  return cause instanceof Error ? ` (cause: ${cause.message.slice(0, 200)})` : '';
}

const DEFAULT_PALETTE = { primary: '#5b5ce2', accent: '#22c3a6', background: '#0b1020', surface: '#151c33', text: '#f4f6ff' };

export function detectLanguage(prompt: string, requested?: string): 'en' | 'fa' {
  if (requested === 'en' || requested === 'fa') return requested;
  return /[\u0600-\u06FF]/.test(prompt) ? 'fa' : 'en';
}

function slugify(value: unknown, fallback: string): string {
  const slug = String(value ?? '').toLowerCase().normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/g, '');
  return /^[a-z]/.test(slug) ? slug : fallback;
}

function clip(value: unknown, max: number, fallback = ''): string {
  const text = typeof value === 'string' ? value.trim() : (value === undefined || value === null ? '' : String(value).trim());
  return (text || fallback).slice(0, max);
}

/** Coerce a model's plan towards the schema (truncation, slugs, defaults) before strict validation. */
export function normalizePlanCandidate(raw: unknown, language: 'en' | 'fa'): unknown {
  const source = (raw && typeof raw === 'object' && (raw as any).plan && typeof (raw as any).plan === 'object') ? (raw as any).plan : raw;
  if (!source || typeof source !== 'object') return source;
  const plan = source as Record<string, any>;
  const palette = { ...DEFAULT_PALETTE } as Record<string, string>;
  if (plan.palette && typeof plan.palette === 'object') {
    for (const key of Object.keys(DEFAULT_PALETTE)) {
      const value = String(plan.palette[key] ?? '').trim();
      if (/^#[0-9a-fA-F]{6}$/.test(value)) palette[key] = value;
      else if (/^#[0-9a-fA-F]{3}$/.test(value)) palette[key] = '#' + value.slice(1).split('').map((c) => c + c).join('');
    }
  }
  const usedIds = new Set<string>();
  const usedPaths = new Set<string>();
  const pages = Array.isArray(plan.pages) ? plan.pages.slice(0, 6).map((page: any, index: number) => {
    let id = slugify(page?.id ?? page?.title, index === 0 ? 'home' : `page-${index + 1}`);
    while (usedIds.has(id)) id = `${id.slice(0, 26)}-${index + 1}`;
    usedIds.add(id);
    let pagePath = index === 0 ? '/' : (typeof page?.path === 'string' && /^\/[a-z0-9-]{1,30}$/.test(page.path) ? page.path : '/' + id);
    if (index > 0 && usedPaths.has(pagePath)) pagePath = '/' + id;
    usedPaths.add(pagePath);
    const sectionIds = new Set<string>();
    const sections = Array.isArray(page?.sections) ? page.sections.slice(0, 8).map((section: any, sIndex: number) => {
      let sid = slugify(section?.id ?? section?.kind ?? section?.heading, `section-${sIndex + 1}`);
      while (sectionIds.has(sid)) sid = `${sid.slice(0, 26)}-${sIndex + 1}`;
      sectionIds.add(sid);
      return {
        id: sid,
        kind: clip(section?.kind ?? section?.type, 40, 'content'),
        heading: clip(section?.heading ?? section?.title, 140, `Section ${sIndex + 1}`),
        summary: clip(section?.summary ?? section?.content ?? section?.description, 600),
        components: Array.isArray(section?.components) ? section.components.slice(0, 8).map((c: unknown) => clip(c, 60)).filter(Boolean) : [],
      };
    }) : [];
    return { id, title: clip(page?.title, 60, id), path: pagePath, purpose: clip(page?.purpose ?? page?.description, 400), sections };
  }) : plan.pages;
  return {
    siteName: clip(plan.siteName ?? plan.name, 70),
    tagline: clip(plan.tagline, 200, clip(plan.siteName ?? plan.name, 200)),
    description: clip(plan.description, 1000),
    language,
    palette,
    fontStyle: ['sans', 'serif', 'rounded', 'mono'].includes(plan.fontStyle) ? plan.fontStyle : 'sans',
    pages,
    features: Array.isArray(plan.features) ? plan.features.slice(0, 12).map((f: unknown) => clip(f, 80)).filter(Boolean) : [],
  };
}

export function renderAppTsx(plan: SitePlan): string {
  const imports = plan.pages.map((page) => `import ${pageComponentName(page)} from './pages/${pageComponentName(page)}';`);
  const routes = plan.pages.map((page) => `        <Route path="${page.path}" element={<${pageComponentName(page)} />} />`);
  return [
    "import { Navigate, Route, Routes } from 'react-router-dom';",
    "import Layout from './components/Layout';",
    ...imports,
    '',
    'export default function App() {',
    '  return (',
    '    <Layout>',
    '      <Routes>',
    ...routes,
    '        <Route path="*" element={<Navigate to="/" replace />} />',
    '      </Routes>',
    '    </Layout>',
    '  );',
    '}',
    '',
  ].join('\n');
}

export function renderSiteConfig(plan: SitePlan): string {
  const site = {
    name: plan.siteName,
    tagline: plan.tagline,
    description: plan.description,
    language: plan.language,
    dir: plan.language === 'fa' ? 'rtl' : 'ltr',
    baseDark: isDarkColor(plan.palette.background),
    ...(plan.location ? { location: plan.location } : {}),
    pages: plan.pages.map((page) => ({ id: page.id, title: page.title, path: page.path })),
  };
  return [
    'export interface SitePage { id: string; title: string; path: string }',
    'export interface SiteLocation { label: string; lat?: number; lon?: number }',
    "export interface SiteConfig { name: string; tagline: string; description: string; language: 'en' | 'fa'; dir: 'ltr' | 'rtl'; baseDark: boolean; location?: SiteLocation; pages: SitePage[] }",
    '',
    `export const site: SiteConfig = ${JSON.stringify(site, null, 2)};`,
    '',
  ].join('\n');
}

function implicatedFiles(files: SourceFiles, errors: string[]): string[] {
  const text = errors.join('\n');
  const named = Object.keys(files).filter((filePath) => text.includes(filePath));
  if (named.length) {
    // Include siteConfig/App for context when a page or layout is broken.
    return Array.from(new Set([...named, 'src/siteConfig.ts']));
  }
  return Object.keys(files).sort();
}

export class WebsiteV2Service {
  private readonly options: WebsiteV2Options;
  private llmCalls = 0;

  constructor(
    private readonly generate: TextGenerate,
    private readonly builder: SandboxBuilder = new SandboxBuilder(),
    options: Partial<WebsiteV2Options> = {},
  ) {
    this.options = {
      maxRepairs: Number(process.env.WEBSITE_V2_MAX_REPAIRS || 3),
      providerRetryDelayMs: 3000,
      maxRateLimitWaitMs: 90000,
      maxContinuations: Number(process.env.WEBSITE_V2_MAX_CONTINUATIONS || 2),
      shell: process.env.WEBSITE_V2_SHELL === 'llm' ? 'llm' : 'deterministic',
      ...options,
    };
  }

  private async callModel(system: string, prompt: string, label: string): Promise<string> {
    let lastError: unknown;
    const maxAttempts = 4;
    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        this.llmCalls += 1;
        const text = await this.generate({ system, prompt, temperature: 0.4, maxOutputTokens: 8192 });
        if (!text || !text.trim()) throw new Error('empty response');
        return text;
      } catch (error) {
        lastError = error;
        const hint = retryAfterMs(error);
        // Free tiers rate-limit hard (e.g. one reply per 45 s): honour the
        // provider's wait hint; other errors get one short retry.
        if (attempt === maxAttempts - 1 || (hint === null && attempt >= 1) || (hint !== null && hint > this.options.maxRateLimitWaitMs)) break;
        const delay = hint ?? this.options.providerRetryDelayMs;
        if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
    throw new WebsiteBuildError('WEBSITE_LLM_UNAVAILABLE', `${label}: the text provider failed: ${(lastError as Error)?.message || 'unknown error'}${causeMessage(lastError)}`);
  }

  private async askJson(system: string, prompt: string, label: string): Promise<any> {
    let lastError: unknown;
    let lastLength = 0;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const retryNote = attempt === 0 ? '' : isTruncation(lastError)
        ? `\n\nYour previous reply was cut off after about ${lastLength} characters, so it was not valid JSON. Reply again with ONLY the JSON object and keep every file well under ${Math.round(MAX_FILE_CHARS * 0.7)} characters.`
        : `\n\nYour previous reply could not be parsed as JSON (${(lastError as Error)?.message}). Reply again with ONLY the JSON object.`;
      let text = await this.callModel(system, prompt + retryNote, label);
      // Free tiers cap reply length; when a reply is cut off mid-JSON, ask the
      // model to continue from the exact next character and stitch the parts.
      for (let continuation = 0; ; continuation += 1) {
        try {
          return extractJson(text);
        } catch (error) {
          lastError = error;
          lastLength = text.length;
          if (!isTruncation(error) || continuation >= this.options.maxContinuations || text.length < 500) break;
          const more = await this.callModel(system, continuationPrompt(prompt, text), `${label} (continuation)`);
          text = joinContinuation(text, more);
        }
      }
    }
    throw new WebsiteBuildError('WEBSITE_LLM_INVALID_JSON', `${label}: the model did not return valid JSON after 2 attempts (${(lastError as Error)?.message})`);
  }

  /**
   * Ask for a {"files":[...]} reply. When a provider cuts the reply off inside
   * a file, keep the complete files and ask the model to continue that one
   * file as raw source (no JSON escaping), then stitch it. The build step
   * verifies the stitched result like any other code.
   */
  private async askFiles(system: string, prompt: string, label: string): Promise<any> {
    let text = await this.callModel(system, prompt, label);
    try {
      return extractJson(text);
    } catch (error) {
      if (!isTruncation(error) && !/control character|Bad (escaped|control)/i.test((error as Error).message)) {
        // Not a cut-off: one plain retry through askJson semantics.
        text = await this.callModel(system, prompt + `\n\nYour previous reply could not be parsed as JSON (${(error as Error).message}). Reply again with ONLY the JSON object.`, label);
        try { return extractJson(text); } catch (second) {
          throw new WebsiteBuildError('WEBSITE_LLM_INVALID_JSON', `${label}: the model did not return valid JSON after 2 attempts (${(second as Error).message})`);
        }
      }
    }
    const recovered = parsePartialFiles(text);
    if (!recovered.partial) {
      if (recovered.complete.length) return { files: recovered.complete };
      throw new WebsiteBuildError('WEBSITE_LLM_INVALID_JSON', `${label}: the reply was cut off before any file could be recovered`);
    }
    let content = recovered.partial.content;
    const firstLength = text.length;
    for (let continuation = 0; continuation < this.options.maxContinuations; continuation += 1) {
      const more = await this.callModel(system, fileContinuationPrompt(prompt, recovered.partial.path, content), `${label} (continuation)`);
      const cleaned = cleanFileContinuation(more);
      content = joinRaw(content, cleaned);
      // Stop unless this continuation was itself cut off (about as long as the cap).
      if (more.length < firstLength * 0.8) break;
    }
    return { files: [...recovered.complete, { path: recovered.partial.path, content }] };
  }

  async plan(userPrompt: string, language: 'en' | 'fa', brief?: WebsiteBrief): Promise<SitePlan> {
    const base = planPrompt(userPrompt, language, brief);
    let prompt = base.prompt;
    let issues = '';
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const raw = await this.askJson(base.system, prompt, 'planner');
      const parsed = sitePlanSchema.safeParse(normalizePlanCandidate(raw, language));
      if (parsed.success) return applyBrief(parsed.data, brief);
      issues = formatZod(parsed.error);
      prompt = planRetryPrompt(base, issues);
    }
    throw new WebsiteBuildError('WEBSITE_PLAN_INVALID', 'The site plan from the model failed validation twice: ' + issues.slice(0, 800));
  }

  private filesFrom(raw: any, base: SourceFiles = {}): { files: SourceFiles; rejected: string[] } {
    const entries = Array.isArray(raw) ? raw : raw?.files;
    try {
      return sanitizeGeneratedFiles(entries, base);
    } catch (error) {
      throw new WebsiteBuildError('WEBSITE_SOURCE_LIMIT', (error as Error).message);
    }
  }

  async generateShell(plan: SitePlan, userPrompt: string): Promise<SourceFiles> {
    // Two small calls instead of one large one: free tiers truncate long replies.
    const styles = stylesPrompt(plan);
    const { files: styleFiles } = this.filesFrom(await this.askFiles(styles.system, styles.prompt, 'style generator'));
    const layout = layoutPrompt(plan, userPrompt);
    const { files: layoutFiles } = this.filesFrom(await this.askFiles(layout.system, layout.prompt, 'layout generator'));
    const allowed: SourceFiles = {};
    if (styleFiles['src/styles.css']) allowed['src/styles.css'] = styleFiles['src/styles.css'];
    for (const [filePath, content] of Object.entries(layoutFiles)) {
      if (filePath.startsWith('src/components/')) allowed[filePath] = content;
    }
    return allowed;
  }

  async generatePage(plan: SitePlan, page: PagePlan, userPrompt: string): Promise<SourceFiles> {
    const { system, prompt } = pagePrompt(plan, page, userPrompt);
    const expected = pageFilePath(page);
    const cssPath = expected.replace(/\.tsx$/, '.css');
    const { files } = this.filesFrom(await this.askFiles(system, prompt, `page generator (${page.id})`));
    const result: SourceFiles = {};
    if (files[expected]) result[expected] = files[expected];
    else {
      // Accept a single misnamed page component rather than failing outright.
      const tsx = Object.keys(files).filter((filePath) => filePath.endsWith('.tsx'));
      if (tsx.length === 1) result[expected] = files[tsx[0]];
    }
    if (files[cssPath]) result[cssPath] = files[cssPath]; // tolerated if the model still returns one
    // Missing pages are left for the build/repair loop to report honestly.
    return result;
  }

  async generateFiles(plan: SitePlan, userPrompt: string, report: ProgressReport): Promise<SourceFiles> {
    await report(25, this.options.shell === 'llm' ? 'generating_layout' : 'designing');
    const shell = this.options.shell === 'llm'
      ? { ...(await this.generateShell(plan, userPrompt)), ...renderComponentFiles() }
      : renderShellFiles(plan);
    const files: SourceFiles = {
      'src/App.tsx': renderAppTsx(plan),
      'src/siteConfig.ts': renderSiteConfig(plan),
      ...shell,
    };
    for (const [index, page] of plan.pages.entries()) {
      await report(30 + Math.round((index / plan.pages.length) * 35), 'generating_page', { page: page.id, index: index + 1, total: plan.pages.length });
      Object.assign(files, await this.generatePage(plan, page, userPrompt));
    }
    return files;
  }

  async repair(plan: SitePlan, files: SourceFiles, errors: string[]): Promise<{ files: SourceFiles; changed: string[]; rejected: string[] }> {
    const { system, prompt } = repairPrompt(plan, files, errors, implicatedFiles(files, errors));
    const raw = await this.askFiles(system, prompt, 'repairer');
    const { files: merged, rejected } = this.filesFrom(raw, files);
    const changed = Object.keys(merged).filter((filePath) => merged[filePath] !== files[filePath]);
    return { files: merged, changed, rejected };
  }

  async buildWithRepair(files: SourceFiles, plan: SitePlan, outDir: string, report: ProgressReport): Promise<{ files: SourceFiles; build: BuildResult; repairs: RepairRecord[] }> {
    if (!this.builder.isAvailable()) {
      throw new WebsiteBuildError('WEBSITE_SANDBOX_UNAVAILABLE', 'The website build sandbox is not installed on this server (backend/website-template node_modules missing).');
    }
    let current = files;
    const repairs: RepairRecord[] = [];
    for (let iteration = 0; ; iteration += 1) {
      await report(iteration === 0 ? 70 : Math.min(90, 72 + iteration * 6), iteration === 0 ? 'building' : 'rebuilding', { iteration });
      const build = await this.builder.build(current, plan, outDir);
      if (build.ok) return { files: current, build, repairs };
      if (iteration >= this.options.maxRepairs) {
        throw new WebsiteBuildError(
          'WEBSITE_BUILD_FAILED',
          `The generated website still fails to build after ${this.options.maxRepairs} repair attempt(s) (${build.stage}): ${build.errors.slice(0, 5).join(' | ').slice(0, 1500)}`,
          { stage: build.stage, errors: build.errors.slice(0, 20), repairs },
        );
      }
      await report(Math.min(90, 72 + iteration * 6), 'repairing', {
        iteration: iteration + 1, maxRepairs: this.options.maxRepairs, stage: build.stage, errors: build.errors.slice(0, 5),
      });
      const patch = await this.repair(plan, current, build.errors);
      repairs.push({
        iteration: iteration + 1,
        stage: build.stage,
        errorCount: build.errors.length,
        errorsSample: build.errors.slice(0, 3).map((error) => error.slice(0, 300)),
        changedFiles: patch.changed,
        rejected: patch.rejected,
      });
      current = patch.files;
    }
  }

  async create(userPrompt: string, language: 'en' | 'fa', outDir: string, report: ProgressReport, brief?: WebsiteBrief): Promise<WebsiteV2Result> {
    this.llmCalls = 0;
    await report(10, 'planning');
    const plan = await this.plan(userPrompt, language, brief);
    await report(20, 'planned', { siteName: plan.siteName, pages: plan.pages.map((page) => page.title), theme: plan.theme });
    const files = await this.generateFiles(plan, userPrompt, report);
    const built = await this.buildWithRepair(files, plan, outDir, report);
    return { plan, ...built, changedFiles: Object.keys(built.files).sort(), llmCalls: this.llmCalls };
  }

  /** Inline text edits: exact replacements, no model call, one verified build (no repair loop). */
  async textEdit(parent: { plan: SitePlan; files: SourceFiles }, edits: TextEdit[], outDir: string, report: ProgressReport): Promise<WebsiteV2Result> {
    this.llmCalls = 0;
    const plan = sitePlanSchema.parse(parent.plan);
    await report(20, 'applying_text_edits', { count: edits.length });
    const result = applyTextEdits(plan, parent.files, edits);
    if (!result.applied.length) {
      throw new WebsiteBuildError('WEBSITE_TEXT_NOT_FOUND', 'None of the texts to replace were found in the website.', { missing: result.missing });
    }
    const files: SourceFiles = { ...result.files, 'src/siteConfig.ts': renderSiteConfig(result.plan) };
    if (!this.builder.isAvailable()) {
      throw new WebsiteBuildError('WEBSITE_SANDBOX_UNAVAILABLE', 'The website build sandbox is not installed on this server (backend/website-template node_modules missing).');
    }
    await report(60, 'building');
    const build = await this.builder.build(files, result.plan, outDir);
    if (!build.ok) {
      throw new WebsiteBuildError('WEBSITE_TEXT_EDIT_BUILD_FAILED', 'The edited text broke the build; the website was left unchanged: ' + build.errors.slice(0, 3).join(' | ').slice(0, 800));
    }
    const changedFiles = Object.keys(files).filter((filePath) => files[filePath] !== parent.files[filePath]).sort();
    return { plan: result.plan, files, changedFiles, build, repairs: [], llmCalls: 0 };
  }

  async edit(parent: { plan: SitePlan; files: SourceFiles }, instruction: string, outDir: string, report: ProgressReport, focus?: EditFocus): Promise<WebsiteV2Result> {
    this.llmCalls = 0;
    const plan = sitePlanSchema.parse(parent.plan);
    await report(15, focus ? 'regenerating_section' : 'planning_edit', focus ? { ...focus } : undefined);
    // Sites built before a shared component (Placeholder, Icon, MapEmbed) existed get it, so edits may use it.
    const base: SourceFiles = { ...parent.files };
    for (const [filePath, content] of Object.entries(renderComponentFiles())) {
      if (!base[filePath]) base[filePath] = content;
    }
    const { system, prompt } = editPrompt(plan, base, instruction, focus);
    const raw = await this.askFiles(system, prompt, 'editor');
    const { files: merged } = this.filesFrom(raw, base);
    for (const deleted of Array.isArray(raw?.deleted) ? raw.deleted : []) {
      try {
        const safe = validateGeneratedPath(deleted);
        if (safe !== 'src/App.tsx' && safe !== 'src/styles.css') delete merged[safe];
      } catch {
        // ignore unsafe deletion requests
      }
    }
    const changed = Array.from(new Set([...Object.keys(merged), ...Object.keys(base)]))
      .filter((filePath) => merged[filePath] !== base[filePath]).sort();
    if (!changed.length) {
      throw new WebsiteBuildError('WEBSITE_EDIT_NO_CHANGES', 'The model returned no file changes for this edit instruction.');
    }
    await report(50, 'applying_edit', { changedFiles: changed });
    const built = await this.buildWithRepair(merged, plan, outDir, report);
    const finalChanged = Array.from(new Set([...Object.keys(built.files), ...Object.keys(parent.files)]))
      .filter((filePath) => built.files[filePath] !== parent.files[filePath]).sort();
    return { plan, ...built, changedFiles: finalChanged, llmCalls: this.llmCalls };
  }
}

function formatZod(error: ZodError): string {
  return error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`).join('\n');
}
