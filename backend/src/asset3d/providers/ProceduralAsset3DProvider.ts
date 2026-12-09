/**
 * SINA AI STUDIO - built-in, free, CPU-only 3D asset provider.
 * Always enabled; deterministic for the same prompt + seed. Original SINA code.
 */
import { buildProceduralGlb, PROCEDURAL_GENERATOR } from '../proceduralBuilder';
import { Asset3DProvider, Asset3DRequest, Asset3DResult } from './Asset3DProvider';

export const PROCEDURAL_PROVIDER_NAME = 'sina-procedural';

export class ProceduralAsset3DProvider implements Asset3DProvider {
  readonly name = PROCEDURAL_PROVIDER_NAME;
  readonly inputKind = 'prompt' as const;
  readonly license = { code: 'SINA AI STUDIO original code', notes: 'No third-party model or weights.' };

  isEnabled(): boolean { return true; }

  async healthCheck(): Promise<boolean> { return true; }

  async generate(request: Asset3DRequest): Promise<Asset3DResult> {
    const built = buildProceduralGlb(request.prompt, { seed: request.seed, heightM: request.heightM, lod: request.lod });
    return {
      glb: built.glb,
      lodGlb: built.lod?.glb,
      provider: this.name,
      mode: 'procedural',
      stats: built.validation.stats,
      lodStats: built.lod?.validation.stats,
      plan: built.plan,
      metadata: { generator: PROCEDURAL_GENERATOR },
    };
  }
}
