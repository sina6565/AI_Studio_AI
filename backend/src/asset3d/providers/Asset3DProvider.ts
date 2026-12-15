/**
 * SINA AI STUDIO - provider-agnostic contract for 3D asset generation.
 * Every provider returns a validated GLB (glTF 2.0 binary). Original SINA code.
 */
import { GlbStats } from '../glb/GlbValidator';
import { AssetPlan } from '../planner';

export type Asset3DMode = 'procedural' | 'image_to_3d' | 'text_image_3d';

export interface ReferenceImage {
  bytes: Buffer;
  mime: 'image/png' | 'image/jpeg' | 'image/webp';
}

export interface Asset3DRequest {
  prompt: string;
  seed?: number;
  /** Final height of the asset in metres (the planner picks a kind-specific default). */
  heightM?: number;
  /** Also produce a lower-detail LOD1 GLB when the provider supports it. */
  lod?: boolean;
  referenceImage?: ReferenceImage;
  signal?: AbortSignal;
}

export interface Asset3DResult {
  glb: Buffer;
  lodGlb?: Buffer;
  provider: string;
  mode: Asset3DMode;
  stats: GlbStats;
  lodStats?: GlbStats;
  plan?: AssetPlan;
  metadata: Record<string, unknown>;
}

export interface ProviderLicense {
  code: string;
  weights?: string;
  notes?: string;
}

export interface Asset3DProvider {
  readonly name: string;
  /** procedural: prompt only. image_to_3d: needs a reference image. */
  readonly inputKind: 'prompt' | 'image';
  readonly license: ProviderLicense;
  /** Configured on this server (no network call). */
  isEnabled(): boolean;
  healthCheck(): Promise<boolean>;
  generate(request: Asset3DRequest): Promise<Asset3DResult>;
}

export class Asset3DError extends Error {
  constructor(public readonly code: string, message: string, public readonly statusCode = 502, public readonly retryable = false) {
    super(message);
    this.name = 'Asset3DError';
  }
}
