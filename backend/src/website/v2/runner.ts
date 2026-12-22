import { auditWebsite } from './qa';
import { IProvider } from '../../providers/interfaces/IProvider';
import { Router } from '../../routing/Router';
import logger from '../../utils/logger';
import { buildWebsite } from '../WebsiteBuilderService';
import { jobDistDir, previewBasePath, writeSourceZip } from './artifacts';
import { SandboxBuilder } from './SandboxBuilder';
import { WebsiteV2Service, detectLanguage } from './WebsiteV2Service';
import {
  ProgressReport, SitePlan, SourceFiles, TextGenerate, WEBSITE_V2_ENGINE, WebsiteBuildError, WebsiteV2Input,
  websiteV2InputSchema,
} from './types';

export interface WebsiteV2JobContext {
  jobId: string;
  userId: string;
  input: unknown;
  providers: IProvider[];
  router: Router;
  report: ProgressReport;
  /** Loads a parent job for edits (must return null when not found). */
  loadJob: (jobId: string) => Promise<any>;
  /** Injection points for tests. */
  builder?: SandboxBuilder;
  serviceOptions?: ConstructorParameters<typeof WebsiteV2Service>[2];
}

export interface WebsiteJobOutput {
  id: string;
  url: string;
  format: string;
  size: number;
  metadata: Record<string, any>;
}

async function resolveTextGenerator(providers: IProvider[], router: Router): Promise<{ generate: TextGenerate; providerName: string } | null> {
  const textProviders = providers.filter((provider) =>
    provider.capabilities.includes('text_generation') && typeof provider.generateText === 'function');
  if (!textProviders.length) return null;
  const decision = await router.route('text_generation', textProviders, {
    jobType: 'website_build' as any,
    capabilities: ['text_generation' as any],
  });
  const provider = textProviders.find((candidate) => candidate.name === decision.providerName) || textProviders[0];
  return {
    providerName: provider.name,
    generate: async ({ system, prompt, temperature, maxOutputTokens }) => {
      const output = await provider.generateText!({ prompt, systemInstruction: system, temperature, maxOutputTokens, taskType: 'website_build' });
      return String(output.text ?? '');
    },
  };
}

/** Deterministic template fallback when no text provider is configured. */
function templateFallback(input: WebsiteV2Input, language: 'en' | 'fa'): WebsiteJobOutput {
  const words = input.prompt.replace(/\s+/g, ' ').trim();
  const name = words.split(' ').slice(0, 4).join(' ').slice(0, 70) || 'SINA Website';
  const result = buildWebsite({
    name,
    tagline: words.slice(0, 160),
    description: words.slice(0, 2000),
    kind: 'business',
    palette: 'midnight',
    language,
  });
  return {
    ...result,
    metadata: {
      ...result.metadata,
      engine: 'template-fallback',
      fallback: true,
      fallbackReason: 'No text generation provider is available, so the local template builder was used instead of AI generation.',
    },
  };
}

export async function runWebsiteV2Job(ctx: WebsiteV2JobContext): Promise<WebsiteJobOutput> {
  const parsed = websiteV2InputSchema.safeParse(ctx.input);
  if (!parsed.success) {
    throw new WebsiteBuildError('WEBSITE_INPUT_INVALID', parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '));
  }
  const input = parsed.data;
  let parent: { plan: SitePlan; files: SourceFiles; prompt: string } | null = null;
  if (input.editOf) {
    const parentJob = await ctx.loadJob(input.editOf);
    const metadata = parentJob?.output?.metadata;
    if (!parentJob || parentJob.userId !== ctx.userId) {
      throw new WebsiteBuildError('WEBSITE_PARENT_NOT_FOUND', 'The website to edit was not found.');
    }
    if (parentJob.status !== 'completed' || metadata?.engine !== WEBSITE_V2_ENGINE || !metadata?.files || !metadata?.plan) {
      throw new WebsiteBuildError('WEBSITE_PARENT_NOT_EDITABLE', 'Only completed AI-generated (v2) websites can be edited with a prompt.');
    }
    parent = { plan: metadata.plan, files: metadata.files, prompt: String(metadata.prompt || input.prompt) };
  }
  const language = parent ? parent.plan.language : detectLanguage(input.prompt, input.language);

  // Inline text edits never need a model: apply, rebuild, done.
  if (parent && input.textEdits?.length) {
    const service = new WebsiteV2Service(async () => { throw new Error('no model for text edits'); }, ctx.builder || new SandboxBuilder(), ctx.serviceOptions);
    const result = await service.textEdit(parent, input.textEdits, jobDistDir(ctx.jobId), ctx.report);
    return packageResult(ctx, input, parent, result, 'none (text edit)');
  }

  const text = await resolveTextGenerator(ctx.providers, ctx.router).catch((error) => {
    logger.warn('[WebsiteV2] Text provider routing failed', { message: (error as Error).message });
    return null;
  });
  if (!text) {
    if (parent) throw new WebsiteBuildError('WEBSITE_NO_TEXT_PROVIDER', 'Editing needs an AI text provider, and none is available right now.');
    logger.warn(`[WebsiteV2] No text provider for job ${ctx.jobId}; using template fallback`);
    await ctx.report(40, 'building_template_fallback');
    return templateFallback(input, language);
  }

  const service = new WebsiteV2Service(text.generate, ctx.builder || new SandboxBuilder(), ctx.serviceOptions);
  const outDir = jobDistDir(ctx.jobId);
  const result = parent
    ? await service.edit(parent, input.instruction!, outDir, ctx.report, input.focus)
    : await service.create(input.prompt, language, outDir, ctx.report, input.brief);
  return packageResult(ctx, input, parent, result, text.providerName);
}

async function packageResult(
  ctx: WebsiteV2JobContext,
  input: WebsiteV2Input,
  parent: { plan: SitePlan; files: SourceFiles; prompt: string } | null,
  result: Awaited<ReturnType<WebsiteV2Service['create']>>,
  providerName: string,
): Promise<WebsiteJobOutput> {
  await ctx.report(94, 'packaging');
  const zip = writeSourceZip(ctx.jobId, result.plan, result.files);
  const previewPath = previewBasePath(ctx.jobId) + '/';
  const fileList = Object.keys(result.files).sort().map((filePath) => ({ path: filePath, bytes: Buffer.byteLength(result.files[filePath], 'utf8') }));

  return {
    id: ctx.jobId,
    url: previewPath,
    format: 'text/html',
    size: result.build.distBytes || 0,
    metadata: {
      engine: WEBSITE_V2_ENGINE,
      version: 2,
      prompt: parent ? parent.prompt : input.prompt,
      instruction: input.instruction,
      parentJobId: input.editOf,
      editKind: input.textEdits ? 'text' : input.focus ? 'section' : input.editOf ? 'prompt' : undefined,
      focus: input.focus,
      brief: input.brief,
      language: result.plan.language,
      direction: result.plan.language === 'fa' ? 'rtl' : 'ltr',
      plan: result.plan,
      files: result.files,
      fileList,
      changedFiles: result.changedFiles,
      previewPath,
      previewRequiresToken: true,
      artifacts: {
        distBytes: result.build.distBytes || 0,
        zipBytes: zip.zipBytes,
        fileCount: fileList.length,
        builtAt: new Date().toISOString(),
        storage: 'local-disk',
      },
      build: {
        verified: true,
        typecheck: process.env.WEBSITE_V2_TYPECHECK !== 'false',
        bundler: 'esbuild',
        durationMs: result.build.durationMs,
        iterations: result.repairs.length + 1,
        repairs: result.repairs,
      },
      qa: auditWebsite(result.plan, result.files),
      provider: providerName,
      llmCalls: result.llmCalls,
      hostedPublishing: false,
      shareable: true,
    },
  };
}
