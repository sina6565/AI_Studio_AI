/**
 * Decides whether the home page may run the WebGL universe (desktop quality)
 * or keeps the light 2D poster. Phones and weak devices keep the poster
 * (owner, 2026-12-21: the website carries the heavy visuals, phones stay light).
 */

export type FlagshipMode = '3d' | '2d';

export interface CapabilityInput {
  /** ?gl=1 forces the WebGL scene, ?gl=0 the poster (QA and screenshots). */
  search: string;
  reducedMotion: boolean;
  finePointer: boolean;
  width: number;
  tier: 'high' | 'low';
  saveData: boolean;
  /** WebGL renderer string, or null when WebGL is unavailable. */
  renderer: string | null;
}

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

export function flagshipMode(c: CapabilityInput): FlagshipMode {
  const gl = new URLSearchParams(c.search).get('gl');
  if (gl === '0') return '2d';
  if (gl === '1') return c.renderer !== null ? '3d' : '2d';
  if (c.reducedMotion || c.saveData || c.tier !== 'high') return '2d';
  if (!c.finePointer || c.width < 1024) return '2d';
  if (c.renderer === null || SOFTWARE.test(c.renderer)) return '2d';
  return '3d';
}

/** Reads the WebGL renderer once (null without WebGL). Cheap: a throwaway 1×1 context. */
export function probeRenderer(): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') || canvas.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return String(name || 'webgl');
  } catch {
    return null;
  }
}

export function readCapability(): CapabilityInput & { renderer: string | null } {
  const mm = (q: string) => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q).matches : false);
  const nav = (typeof navigator !== 'undefined' ? navigator : {}) as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  const lowHw = (nav.hardwareConcurrency ?? 8) < 4 || (nav.deviceMemory ?? 8) < 4;
  const base: CapabilityInput = {
    search: typeof location !== 'undefined' ? location.search : '',
    reducedMotion: mm('(prefers-reduced-motion: reduce)'),
    finePointer: mm('(hover: hover) and (pointer: fine)'),
    width: typeof window !== 'undefined' ? window.innerWidth : 0,
    tier: lowHw ? 'low' : 'high',
    saveData: !!nav.connection?.saveData,
    renderer: 'unprobed',
  };
  // Only open a WebGL context when everything else allows the scene.
  if (flagshipMode(base) === '2d' && new URLSearchParams(base.search).get('gl') !== '1') return { ...base, renderer: null };
  return { ...base, renderer: probeRenderer() };
}
