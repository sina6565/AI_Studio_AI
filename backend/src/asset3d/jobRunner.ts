/**
 * SINA AI STUDIO - asset_3d_generation job: input schema and runner.
 * Original SINA code.
 */
import { z } from 'zod';
import { IProvider } from '../providers/interfaces/IProvider';
import { ValidationError } from '../types/errors';
import { decodeReferenceImage, getAsset3DService } from './Asset3DService';
import { assetDownloadPath, saveAssetFile } from './storage';

export const ASSET3D_ENGINE = 'asset3d';
export const ASSET3D_PROVIDER = 'asset3d';

export const asset3dInputSchema = z.object({
  prompt: z.string().trim().min(1).max(2000),
  mode: z.enum(['auto', 'procedural', 'gpu']).default('auto'),
  seed: z.number().int().min(0).max(4294967295).optional(),
  heightM: z.number().min(0.01).max(200).optional(),
  lod: z.boolean().default(true),
  /** base64 or data: URL, PNG/JPEG/WebP, at most ~6 MB of base64 text */
  referenceImage: z.string().min(16).max(8_000_000).optional(),
  /** "character" = a 3D character figure (Plus-only, monetization/policy.ts); "asset" or absent = a free 3D asset. */
  purpose: z.enum(['asset', 'character']).optional(),
}).strict();
export type Asset3DJobInput = z.infer<typeof asset3dInputSchema>;

export function parseAsset3DInput(input: unknown): Asset3DJobInput {
  const parsed = asset3dInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new ValidationError(
      `Invalid 3D asset input: ${parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ')}`,
      { errors: parsed.error.issues },
    );
  }
  return parsed.data;
}

/** The provider the text -> image step uses: the Image Pool when present, else any image provider. */
export function pickImageProvider(providers: IProvider[]): IProvider | undefined {
  return providers.find((p) => p.name === 'image-pool') || providers.find((p) => p.capabilities.includes('image_generation'));
}

export interface RunAsset3DJobArgs {
  jobId: string;
  userId: string;
  input: Record<string, any>;
  providers: IProvider[];
  report: (percentage: number, stage: string) => Promise<void>;
}

export async function runAsset3DJob(args: RunAsset3DJobArgs): Promise<{ id: string; url: string; format: string; size: number; metadata: Record<string, unknown> }> {
  const input = parseAsset3DInput(args.input);
  await args.report(25, 'planning_asset');
  const referenceImage = input.referenceImage ? decodeReferenceImage(input.referenceImage) : undefined;
  const result = await getAsset3DService().generateAsset(input.prompt, {
    mode: input.mode,
    seed: input.seed,
    heightM: input.heightM,
    lod: input.lod,
    referenceImage,
    imageProvider: pickImageProvider(args.providers),
    onStage: (stage, pct) => args.report(pct, stage),
  });
  await args.report(85, 'storing_glb');
  saveAssetFile(args.jobId, 'model', result.glb);
  if (result.lodGlb) saveAssetFile(args.jobId, 'lod1', result.lodGlb);
  return {
    id: args.jobId,
    url: assetDownloadPath(args.jobId, 'model'),
    format: 'model/gltf-binary',
    size: result.glb.length,
    metadata: {
      engine: ASSET3D_ENGINE,
      provider: result.provider,
      mode: result.mode,
      fallback: result.fallback,
      attempts: result.attempts,
      plan: result.plan,
      stats: result.stats,
      lod: result.lodGlb ? { url: assetDownloadPath(args.jobId, 'lod1'), size: result.lodGlb.length, stats: result.lodStats } : null,
      // Procedural output is deterministic, so a wiped disk can rebuild it from these.
      regenerable: result.mode === 'procedural',
      request: { prompt: input.prompt, seed: result.plan?.seed, heightM: result.plan?.heightM, lod: input.lod },
      license: result.mode === 'procedural' ? 'SINA AI STUDIO original procedural output' : result.metadata.license,
    },
  };
}
