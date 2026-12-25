import { PagePlan, SitePlan, SourceFiles, WebsiteBrief, pageComponentName, pageFilePath } from './types';
import { ALLOWED_MODULES } from './pathSafety';
import { SECTION_TEMPLATES, sectionRecipe, themeFor } from './themes';
import { LUCIDE_ICONS } from './icons';

/** Prompt builders for the planner, generator, repairer and editor. */

const JSON_ONLY = 'Reply with ONLY one JSON object. No markdown fences, no comments, no prose before or after it.';

/** Copywriting rules shared by the planner and page writer (free models drift to generic filler without them). */
export const COPY_RULES = [
  'Hero headline: at most 8 words naming a concrete outcome for the visitor; a one-sentence subheadline that says who it is for and why it is different; a verb-first primary button ("Book a table", "Start free trial").',
  'Use specifics: real-sounding names, places, prices, opening hours, numbers and results that fit this business. Testimonials have a name and a role or city.',
  'Avoid clichés and filler: "Welcome to", "We are passionate", "unlock", "elevate", "seamless", "cutting-edge", "world-class", "your one-stop shop", lorem ipsum.',
];

export const CSS_VOCABULARY = [
  'container', 'section', 'section-title', 'section-lead', 'hero', 'hero-split', 'hero-centered', 'hero-image', 'hero-copy', 'hero-media',
  'hero-title', 'hero-subtitle', 'hero-actions', 'hero-proof',
  'btn', 'btn-primary', 'btn-outline', 'btn-block', 'grid', 'grid-2', 'grid-3', 'grid-4', 'grid-auto', 'card', 'card-title', 'muted', 'badge',
  'stack', 'cta', 'form', 'field', 'input', 'textarea', 'list', 'faq', 'faq-item', 'price', 'stat', 'stats-band', 'testimonial', 'stars',
  'eyebrow', 'split', 'feature-icon', 'price-card', 'featured', 'steps', 'step', 'gallery', 'gallery-item', 'prose',
  'bento', 'bento-item', 'span-2', 'row-2', 'logos', 'logo-word', 'team-card', 'post-card', 'post-meta',
  'menu-list', 'menu-item', 'menu-dots', 'contact-list', 'reveal',
];

const PLACEHOLDER_RULE = 'For images use the provided component: import Placeholder from "../components/Placeholder"; then <Placeholder kind="hero" | "gallery" | "team" | "avatar" | "product" | "map" label="short caption" seed={n} />. Never use <img> with remote URLs.';

export const ICON_NAMES_FOR_PROMPT = Object.keys(LUCIDE_ICONS);

const ICON_RULE = `For icons use the provided component: import Icon from "../components/Icon"; then <Icon name="rocket" /> (no emoji icons). Available names: ${ICON_NAMES_FOR_PROMPT.join(', ')}.`;

const MAP_RULE = 'For a map use the provided component: import MapEmbed from "../components/MapEmbed"; then <MapEmbed /> (it shows the user\'s location from site config with OpenStreetMap; never invent coordinates).';

const CODE_RULES = [
  'React 18 + TypeScript function components only. JSX uses the automatic runtime: do NOT import React just for JSX; import hooks/types by name, e.g. import { useState } from "react"; import type { ReactNode } from "react".',
  `Allowed imports: ${Array.from(ALLOWED_MODULES).join(', ')} and relative project files. No other npm packages exist.`,
  'Routing uses react-router-dom v7 (Link, NavLink, useLocation; same component API as v6). The app is already wrapped in a HashRouter; never render another Router.',
  'No network access of any kind (no fetch, XMLHttpRequest, WebSocket), no localStorage/sessionStorage/cookies, no eval, no dynamic import(), no <script>, no remote images/fonts/URLs in src or CSS. Use the Placeholder component, inline SVG, emoji or CSS gradients for visuals.',
  'Forms must not submit anywhere: handle onSubmit with event.preventDefault() and show a local confirmation with useState.',
  'Write complete, compiling code: every identifier defined, every import used and correct, valid JSX, keys on list items.',
  'Responsive (mobile first, works from 320px), accessible (semantic landmarks, alt text, labels, focus styles).',
  'Each file content is a JSON string: escape double quotes and backslashes, encode newlines as \\n.',
];

function languageRule(plan: Pick<SitePlan, 'language'>): string {
  return plan.language === 'fa'
    ? 'All visible text must be natural Persian (Farsi). The document is right-to-left: prefer CSS logical properties (margin-inline-start, padding-inline, inset-inline-start, text-align: start) over left/right.'
    : 'All visible text must be natural, specific English copy (no lorem ipsum).';
}

function briefLines(brief: WebsiteBrief | undefined, language: 'en' | 'fa'): string[] {
  if (!brief) return [];
  const lines: string[] = ['', 'The user already chose the following in the step-by-step builder. Follow it exactly:'];
  if (brief.siteType) lines.push(`- Site type: ${brief.siteType}.`);
  if (brief.sections?.length) lines.push(`- The home page has exactly these sections, in this order (use them as section "kind"): ${brief.sections.join(', ')}.`);
  if (brief.pages?.length) lines.push(`- Besides home, add these pages (translate the navigation label into ${language === 'fa' ? 'Persian' : 'English'} if needed): ${brief.pages.join(', ')}.`);
  else if (brief.sections?.length) lines.push('- Keep it a focused site: home plus at most 2 extra pages.');
  const theme = themeFor(brief.theme);
  if (theme) lines.push(`- Visual mood: ${theme.mood}. (The palette is fixed by the theme; still return one.)`);
  return lines;
}

export function planPrompt(userPrompt: string, language: 'en' | 'fa', brief?: WebsiteBrief): { system: string; prompt: string } {
  return {
    system: [
      'You are a senior product designer planning a small multi-page marketing/informational website from one user request.',
      JSON_ONLY,
    ].join('\n'),
    prompt: [
      'User request:',
      '"""',
      userPrompt,
      '"""',
      '',
      `Site language: ${language === 'fa' ? 'Persian (fa, right-to-left)' : 'English (en)'}. Write siteName, tagline, titles, headings and summaries in that language.`,
      ...briefLines(brief, language),
      'Return a JSON object with exactly this shape:',
      '{',
      '  "siteName": string (max 70 chars),',
      '  "tagline": string (max 200),',
      '  "description": string (max 600) written as "Audience: …. Promise: …. Proof: …. Tone: …." — who the site is for, the main benefit, why to believe it, and the voice,',
      `  "language": "${language}",`,
      '  "palette": { "primary": "#rrggbb", "accent": "#rrggbb", "background": "#rrggbb", "surface": "#rrggbb", "text": "#rrggbb" } (good contrast between text and background),',
      '  "fontStyle": "sans" | "serif" | "rounded" | "mono",',
      '  "pages": [ { "id": "home" (lowercase ascii slug), "title": short navigation label (1-3 words), "path": "/" for the first page, otherwise "/slug", "purpose": string,',
      `      "sections": [ { "id": ascii slug, "kind": one of ${Object.keys(SECTION_TEMPLATES).map((k) => '"' + k + '"').join('|')}, "heading": string, "summary": what the section says (max 400), "components": [short component ideas] } ] } ],`,
      '  "features": [ short strings such as "contact form with local confirmation", "pricing table", "faq accordion", "mobile menu" ]',
      '}',
      'Rules: 2 to 5 pages (1 only if the request is clearly a single landing page), the first page is the home page with path "/", 2 to 6 sections per page (the home page starts with a "hero"), unique ids and paths.',
      'Think like a strategist first: decide the audience, the one promise and the proof (written into "description"), then plan pages and sections that tell that story in order (hook → value → proof → action).',
      'Write specific, benefit-driven headings and summaries for this exact business (real-sounding names, numbers, places), never generic filler.',
      ...COPY_RULES,
      'Keep it compact: minified JSON on one line (no indentation), each summary under 200 characters, at most 4 components per section. The whole reply must stay under 4000 characters.',
    ].join('\n'),
  };
}

export function planRetryPrompt(previous: { prompt: string }, issues: string): string {
  return previous.prompt + '\n\nYour previous plan failed validation:\n' + issues.slice(0, 2000) + '\nFix every issue and return the full corrected JSON object.';
}

function planSummary(plan: SitePlan): string {
  return JSON.stringify({
    siteName: plan.siteName,
    tagline: plan.tagline,
    language: plan.language,
    palette: plan.palette,
    fontStyle: plan.fontStyle,
    features: plan.features,
    pages: plan.pages.map((page) => ({ id: page.id, title: page.title, path: page.path })),
  }, null, 2);
}

/** Per-file size budget: free tiers cap reply length (~2k tokens on anonymous Pollinations). */
export const MAX_FILE_CHARS = Number(process.env.WEBSITE_V2_MAX_FILE_CHARS || 3500);

const SHELL_CLASSES = 'site-header, brand, nav-toggle, site-nav (and .site-nav.open for the open mobile menu), site-footer; NavLink adds the "active" class';

export function stylesPrompt(plan: SitePlan): { system: string; prompt: string } {
  return {
    system: ['You are an expert visual designer writing compact, modern CSS.', JSON_ONLY].join('\n'),
    prompt: [
      'Site plan:',
      planSummary(plan),
      '',
      `Return {"files":[{"path":"src/styles.css","content":"..."}]} — the complete design system in at most ${MAX_FILE_CHARS} characters of CSS:`,
      `- CSS variables from the palette (--color-primary, --color-accent, --color-bg, --color-surface, --color-text) and a ${plan.fontStyle} system font stack (no web fonts, no @import, no url()).`,
      `- Base element styles; header/nav/footer classes: ${SHELL_CLASSES}. The nav is hidden behind .nav-toggle below 640px and shown when .site-nav.open.`,
      `- These utility classes, used by every page: ${CSS_VOCABULARY.map((name) => '.' + name).join(' ')}.`,
      '- Responsive breakpoints at 640px and 960px, :focus-visible styles, prefers-reduced-motion support.',
      '- ' + languageRule(plan),
      '- Compact formatting (one rule per line). Encode newlines in the JSON string as \\n.',
    ].join('\n'),
  };
}

export function layoutPrompt(plan: SitePlan, userPrompt: string): { system: string; prompt: string } {
  return {
    system: ['You are an expert React + TypeScript front-end engineer.', JSON_ONLY].join('\n'),
    prompt: [
      'Original request: ' + userPrompt,
      'Site plan:',
      planSummary(plan),
      '',
      'Already provided (do not return them): src/main.tsx (HashRouter, imports ./App and ./styles.css), src/App.tsx (routes), src/styles.css (styles),',
      'src/siteConfig.ts which exports: export const site: { name: string; tagline: string; description: string; language: "en" | "fa"; dir: "ltr" | "rtl"; pages: { id: string; title: string; path: string }[] }',
      '',
      `Return {"files":[{"path":"src/components/Layout.tsx","content":"..."}]} (at most ${MAX_FILE_CHARS} characters of code):`,
      '`export default function Layout({ children }: { children: ReactNode })` rendering a header (site.name linking to "/", a NavLink per site.pages entry using page.path and page.title, `end` on "/", a mobile menu button toggling the nav with useState and closing it when a link is clicked), <main>{children}</main>, and a footer with the site name, tagline and the current year.',
      `Use exactly these class names: ${SHELL_CLASSES}. Import { site } from "../siteConfig".`,
      '',
      'Rules:',
      ...CODE_RULES.map((rule) => '- ' + rule),
      '- ' + languageRule(plan),
    ].join('\n'),
  };
}

function recipeForKind(kind: string, themeId?: string): string | undefined {
  const variant = themeFor(themeId)?.heroVariant;
  const key = String(kind || '').toLowerCase().trim();
  if ((key === 'hero' || key === 'intro' || key === 'banner') && variant && variant !== 'split') return SECTION_TEMPLATES['hero-' + variant];
  return sectionRecipe(kind);
}

function sectionRecipes(page: PagePlan, only?: string, themeId?: string): string[] {
  const lines = page.sections
    .filter((section) => !only || section.id === only)
    .map((section) => {
      const recipe = recipeForKind(section.kind, themeId);
      return recipe ? `- Section "${section.id}" → ${recipe}.` : '';
    })
    .filter(Boolean);
  return lines.length ? ['Section recipes (layout guidance; write your own specific copy):', ...lines] : [];
}

export function pagePrompt(plan: SitePlan, page: PagePlan, userPrompt: string): { system: string; prompt: string } {
  const component = pageComponentName(page);
  const filePath = pageFilePath(page);
  return {
    system: ['You are an expert React + TypeScript front-end engineer and copywriter.', JSON_ONLY].join('\n'),
    prompt: [
      'Original request: ' + userPrompt,
      'Site: ' + plan.siteName + ' — ' + plan.tagline,
      ...(plan.description ? ['Positioning (keep every page consistent with it): ' + plan.description.slice(0, 600)] : []),
      'Pages (for internal links use <Link to={path}>): ' + plan.pages.map((p) => `${p.title} → ${p.path}`).join(', '),
      'Write this page:',
      JSON.stringify(page, null, 2),
      '',
      `Return {"files":[{"path":"${filePath}","content":"..."}]} where the file default-exports \`function ${component}()\` rendering one <section className="section"> per planned section, in order, with real, specific copy.`,
      `Keep the file under ${MAX_FILE_CHARS} characters: concise copy, data arrays mapped to JSX, no comments. Style it with the shared classes already defined in src/styles.css: ${CSS_VOCABULARY.join(', ')} (inline style objects are fine for small tweaks; do not return a CSS file).`,
      '`site` has ONLY these fields: name, tagline, description, language, dir, pages[{id,title,path}] — write any other details (address, phone, hours, prices) directly in the page.',
      'The page may import only from "react", "react-router-dom", "../siteConfig" (exports `site`), "../components/Placeholder", "../components/Icon" and "../components/MapEmbed" (default exports). Define any helper components inside the page file. Do NOT render the header, nav or footer (Layout does).',
      PLACEHOLDER_RULE,
      ICON_RULE,
      MAP_RULE,
      'Design quality: one idea per section, short punchy headings, specific numbers and names, at most 2 buttons per section, alternate layouts between sections (centred grids, split rows, bands) so the page has rhythm.',
      ...COPY_RULES,
      ...sectionRecipes(page, undefined, plan.theme),
      '',
      'Rules:',
      ...CODE_RULES.map((rule) => '- ' + rule),
      '- ' + languageRule(plan),
    ].join('\n'),
  };
}

function filesBlock(files: SourceFiles, paths: string[], budget = 45000): string {
  let used = 0;
  const parts: string[] = [];
  for (const filePath of paths) {
    const content = files[filePath];
    if (content === undefined) continue;
    if (used + content.length > budget) {
      parts.push(`--- ${filePath} (omitted: context budget) ---`);
      continue;
    }
    used += content.length;
    parts.push(`--- ${filePath} ---\n${content}`);
  }
  return parts.join('\n\n');
}

export function repairPrompt(plan: SitePlan, files: SourceFiles, errors: string[], implicated: string[]): { system: string; prompt: string } {
  return {
    system: ['You fix build errors in a small React + TypeScript website with minimal, targeted changes.', JSON_ONLY].join('\n'),
    prompt: [
      'The project failed to build. Errors (TypeScript, esbuild or static safety checks):',
      errors.join('\n').slice(0, 6000),
      '',
      'Project files: ' + Object.keys(files).sort().join(', ') + ', plus template-owned src/main.tsx (cannot be changed).',
      'Relevant files:',
      filesBlock(files, implicated),
      '',
      `Return {"files":[{"path":"...","content":"<full corrected file>"}]} containing ONLY the files you changed or created, each with its complete new content (each under ${MAX_FILE_CHARS} characters). Keep everything that already works.`,
      'Rules:',
      ...CODE_RULES.map((rule) => '- ' + rule),
      '- ' + languageRule(plan),
    ].join('\n'),
  };
}

export interface EditFocus { pageId: string; sectionId?: string }

export function editPrompt(plan: SitePlan, files: SourceFiles, instruction: string, focus?: EditFocus): { system: string; prompt: string } {
  const focusPage = focus ? plan.pages.find((page) => page.id === focus.pageId) : undefined;
  const focusSection = focusPage && focus?.sectionId ? focusPage.sections.find((section) => section.id === focus.sectionId) : undefined;
  const focusLines: string[] = focusPage ? [
    '',
    focusSection
      ? `Scope: change ONLY the section "${focusSection.id}" (${focusSection.kind}: "${focusSection.heading}") inside ${pageFilePath(focusPage)}. Rewrite that section with fresh, better copy and layout; keep every other section of the file byte-for-byte unchanged.`
      : `Scope: change ONLY ${pageFilePath(focusPage)}.`,
    ...sectionRecipes(focusPage, focusSection?.id, plan.theme),
    PLACEHOLDER_RULE,
    ICON_RULE,
    MAP_RULE,
  ] : [];
  const visible = focusPage
    ? Object.fromEntries(Object.entries(files).filter(([filePath]) => filePath === pageFilePath(focusPage) || filePath === 'src/siteConfig.ts'))
    : files;
  const order = Object.keys(visible).sort((a, b) => {
    const rank = (p: string) => (p === 'src/App.tsx' ? 0 : p === 'src/siteConfig.ts' ? 1 : p.startsWith('src/pages/') ? 2 : 3);
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  return {
    system: ['You edit an existing React + TypeScript website according to an instruction, changing as few files as possible.', JSON_ONLY].join('\n'),
    prompt: [
      'Edit instruction:',
      '"""',
      instruction,
      '"""',
      'Site plan:',
      planSummary(plan),
      ...focusLines,
      focusPage ? 'Current files in scope (other files exist and must not be returned):' : 'Current files:',
      filesBlock(visible, order, 60000),
      '',
      'Return {"files":[{"path":"...","content":"<full new file>"}],"deleted":["paths to remove"]} with ONLY changed or new files (complete content). To add a page, create src/pages/<Name>Page.tsx and update both src/App.tsx (Route) and src/siteConfig.ts (pages list).',
      'Rules:',
      ...CODE_RULES.map((rule) => '- ' + rule),
      '- ' + languageRule(plan),
    ].join('\n'),
  };
}
