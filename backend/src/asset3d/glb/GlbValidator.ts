/**
 * SINA AI STUDIO - structural GLB validator (fail-closed).
 *
 * Original SINA code. Every GLB this platform serves - procedural or from a
 * GPU worker - passes through validateGlb() first. It checks the binary
 * container, the JSON chunk, buffer/accessor ranges, POSITION bounds against
 * the real data, index ranges, unit normals, external references and a size
 * cap, and reports scene bounds in metres.
 */
import { CHUNK_BIN, CHUNK_JSON, GLB_MAGIC } from './GlbWriter';

export const DEFAULT_MAX_GLB_BYTES = 25 * 1024 * 1024;

export interface GlbValidationOptions {
  maxBytes?: number;
  maxTriangles?: number;
  /** Extensions a GLB may list in extensionsRequired. Anything else is rejected. */
  allowedRequiredExtensions?: string[];
  /** Checks NORMAL accessors for unit length (on by default). */
  checkNormals?: boolean;
}

export interface GlbStats {
  bytes: number;
  meshes: number;
  primitives: number;
  vertices: number;
  triangles: number;
  materials: number;
  textures: number;
  bounds: { min: [number, number, number]; max: [number, number, number] } | null;
  sizeM: [number, number, number] | null;
}

export interface GlbValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  stats: GlbStats;
  json?: any;
}

const COMPONENT_BYTES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const DEFAULT_ALLOWED_REQUIRED = ['KHR_texture_transform', 'KHR_materials_emissive_strength', 'KHR_materials_unlit', 'KHR_mesh_quantization', 'EXT_texture_webp'];

type M4 = number[];
const ident = (): M4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a: M4, b: M4): M4 {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}
function nodeMatrix(node: any): M4 {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) return node.matrix.map(Number);
  const [tx, ty, tz] = Array.isArray(node.translation) ? node.translation : [0, 0, 0];
  const [x, y, z, w] = Array.isArray(node.rotation) ? node.rotation : [0, 0, 0, 1];
  const [sx, sy, sz] = Array.isArray(node.scale) ? node.scale : [1, 1, 1];
  const r = [
    1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0,
    2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0,
    2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0,
    0, 0, 0, 1,
  ];
  const s = [sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1];
  const t = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, tx, ty, tz, 1];
  return mul(t, mul(r, s));
}

export function validateGlb(glb: Buffer, options: GlbValidationOptions = {}): GlbValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_GLB_BYTES;
  const stats: GlbStats = { bytes: glb.length, meshes: 0, primitives: 0, vertices: 0, triangles: 0, materials: 0, textures: 0, bounds: null, sizeM: null };
  const fail = (msg: string): GlbValidationResult => { errors.push(msg); return { valid: false, errors, warnings, stats }; };

  if (glb.length > maxBytes) return fail(`GLB is ${glb.length} bytes, over the ${maxBytes} byte cap`);
  if (glb.length < 28) return fail('GLB is too small to hold a header and a JSON chunk');
  if (glb.readUInt32LE(0) !== GLB_MAGIC) return fail('Missing glTF magic header');
  if (glb.readUInt32LE(4) !== 2) return fail(`Unsupported GLB container version ${glb.readUInt32LE(4)}`);
  if (glb.readUInt32LE(8) !== glb.length) return fail('Header length does not match the file length');

  const jsonLen = glb.readUInt32LE(12);
  if (glb.readUInt32LE(16) !== CHUNK_JSON) return fail('First chunk is not JSON');
  if (jsonLen % 4 !== 0) errors.push('JSON chunk length is not 4-byte aligned');
  if (20 + jsonLen > glb.length) return fail('JSON chunk runs past the end of the file');
  let json: any;
  try { json = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8')); } catch { return fail('JSON chunk is not valid JSON'); }
  if (!json || typeof json !== 'object') return fail('JSON chunk is not an object');

  let bin: Buffer | undefined;
  const binStart = 20 + jsonLen;
  if (binStart < glb.length) {
    if (binStart + 8 > glb.length) return fail('Truncated BIN chunk header');
    const binLen = glb.readUInt32LE(binStart);
    if (glb.readUInt32LE(binStart + 4) !== CHUNK_BIN) return fail('Second chunk is not BIN');
    if (binStart + 8 + binLen > glb.length) return fail('BIN chunk runs past the end of the file');
    bin = glb.subarray(binStart + 8, binStart + 8 + binLen);
  }

  if (json.asset?.version !== '2.0') errors.push('asset.version must be "2.0"');
  const required: string[] = Array.isArray(json.extensionsRequired) ? json.extensionsRequired : [];
  const allowed = new Set(options.allowedRequiredExtensions ?? DEFAULT_ALLOWED_REQUIRED);
  for (const ext of required) if (!allowed.has(ext)) errors.push(`Required extension ${ext} is not supported`);

  const buffers: any[] = Array.isArray(json.buffers) ? json.buffers : [];
  buffers.forEach((b, i) => {
    if (b.uri !== undefined) errors.push(`buffers[${i}] references an external or data URI; only the embedded BIN chunk is allowed`);
    if (i === 0 && bin && b.byteLength > bin.length) errors.push('buffers[0].byteLength is larger than the BIN chunk');
    if (i > 0) errors.push('Only one embedded buffer is allowed in a GLB');
  });
  const images: any[] = Array.isArray(json.images) ? json.images : [];
  images.forEach((img, i) => { if (img.uri !== undefined) errors.push(`images[${i}] references a URI; textures must be embedded`); });
  stats.textures = Array.isArray(json.textures) ? json.textures.length : 0;
  stats.materials = Array.isArray(json.materials) ? json.materials.length : 0;

  const views: any[] = Array.isArray(json.bufferViews) ? json.bufferViews : [];
  views.forEach((v, i) => {
    const off = v.byteOffset || 0;
    if (v.buffer !== 0 || !bin) { errors.push(`bufferViews[${i}] must point at the embedded buffer`); return; }
    if (off < 0 || v.byteLength <= 0 || off + v.byteLength > (buffers[0]?.byteLength ?? 0)) errors.push(`bufferViews[${i}] is out of range`);
  });

  const accessors: any[] = Array.isArray(json.accessors) ? json.accessors : [];
  const readAccessor = (index: number): { data: number[]; size: number; count: number } | null => {
    const a = accessors[index];
    if (!a) { errors.push(`accessor ${index} does not exist`); return null; }
    if (a.sparse) { warnings.push(`accessor ${index} is sparse; its data was not checked`); return null; }
    const size = TYPE_SIZE[a.type];
    const comp = COMPONENT_BYTES[a.componentType];
    if (!size || !comp || !Number.isInteger(a.count) || a.count < 1) { errors.push(`accessor ${index} has an invalid type, componentType or count`); return null; }
    const view = views[a.bufferView];
    if (!view || !bin) { errors.push(`accessor ${index} has no valid bufferView`); return null; }
    const stride = view.byteStride || size * comp;
    const start = (view.byteOffset || 0) + (a.byteOffset || 0);
    const end = start + stride * (a.count - 1) + size * comp;
    if (end > (view.byteOffset || 0) + view.byteLength || end > bin.length) { errors.push(`accessor ${index} reads past its bufferView`); return null; }
    if (start % comp !== 0) errors.push(`accessor ${index} is not aligned to its component size`);
    const data: number[] = new Array(a.count * size);
    for (let i = 0; i < a.count; i++) {
      for (let k = 0; k < size; k++) {
        const at = start + i * stride + k * comp;
        let value: number;
        switch (a.componentType) {
        case 5126: value = bin.readFloatLE(at); break;
        case 5125: value = bin.readUInt32LE(at); break;
        case 5123: value = bin.readUInt16LE(at); break;
        case 5122: value = bin.readInt16LE(at); break;
        case 5121: value = bin.readUInt8(at); break;
        default: value = bin.readInt8(at);
        }
        data[i * size + k] = value;
      }
    }
    return { data, size, count: a.count };
  };

  const meshes: any[] = Array.isArray(json.meshes) ? json.meshes : [];
  stats.meshes = meshes.length;
  const meshLocalBounds: Array<{ min: number[]; max: number[] } | null> = [];
  meshes.forEach((mesh, mi) => {
    let mMin = [Infinity, Infinity, Infinity], mMax = [-Infinity, -Infinity, -Infinity];
    for (const [pi, prim] of (Array.isArray(mesh.primitives) ? mesh.primitives : []).entries()) {
      stats.primitives++;
      if (prim.extensions?.KHR_draco_mesh_compression) { errors.push(`meshes[${mi}].primitives[${pi}] uses Draco compression, which is not accepted`); continue; }
      const mode = prim.mode ?? 4;
      const posIndex = prim.attributes?.POSITION;
      if (posIndex === undefined) { errors.push(`meshes[${mi}].primitives[${pi}] has no POSITION`); continue; }
      const posAcc = accessors[posIndex];
      if (!posAcc || posAcc.type !== 'VEC3') { errors.push(`meshes[${mi}].primitives[${pi}] POSITION must be a VEC3 accessor`); continue; }
      if (posAcc.componentType !== 5126 && !required.includes('KHR_mesh_quantization')) { errors.push(`meshes[${mi}].primitives[${pi}] POSITION must be float VEC3`); continue; }
      if (!Array.isArray(posAcc.min) || !Array.isArray(posAcc.max)) errors.push(`meshes[${mi}].primitives[${pi}] POSITION accessor needs min and max`);
      const pos = readAccessor(posIndex);
      if (!pos) continue;
      const vc = pos.count;
      stats.vertices += vc;
      const realMin = [Infinity, Infinity, Infinity], realMax = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < pos.data.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          const value = pos.data[i + k];
          if (!Number.isFinite(value)) { errors.push(`meshes[${mi}].primitives[${pi}] POSITION has a non-finite value`); i = pos.data.length; break; }
          if (value < realMin[k]) realMin[k] = value;
          if (value > realMax[k]) realMax[k] = value;
        }
      }
      if (Array.isArray(posAcc.min) && Array.isArray(posAcc.max) && posAcc.componentType === 5126) {
        for (let k = 0; k < 3; k++) {
          const tol = 1e-4 * Math.max(1, Math.abs(realMax[k]), Math.abs(realMin[k]));
          if (Math.abs(posAcc.min[k] - realMin[k]) > tol || Math.abs(posAcc.max[k] - realMax[k]) > tol) {
            errors.push(`meshes[${mi}].primitives[${pi}] POSITION min/max do not match the data`);
            break;
          }
        }
      }
      for (let k = 0; k < 3; k++) { mMin[k] = Math.min(mMin[k], realMin[k]); mMax[k] = Math.max(mMax[k], realMax[k]); }

      if (prim.attributes.NORMAL !== undefined && options.checkNormals !== false) {
        const nAcc = accessors[prim.attributes.NORMAL];
        if (nAcc?.componentType === 5126) {
          const nrm = readAccessor(prim.attributes.NORMAL);
          if (nrm) {
            if (nrm.count !== vc) errors.push(`meshes[${mi}].primitives[${pi}] NORMAL count differs from POSITION`);
            let bad = 0;
            for (let i = 0; i < nrm.data.length; i += 3) {
              const l = Math.hypot(nrm.data[i], nrm.data[i + 1], nrm.data[i + 2]);
              if (!(Math.abs(l - 1) <= 0.01)) bad++;
            }
            if (bad) errors.push(`meshes[${mi}].primitives[${pi}] has ${bad} non-unit normals`);
          }
        }
      }
      for (const [name, idx] of Object.entries(prim.attributes || {})) {
        if (name !== 'POSITION' && accessors[idx as number] && accessors[idx as number].count !== vc) errors.push(`meshes[${mi}].primitives[${pi}] ${name} count differs from POSITION`);
      }
      if (prim.indices !== undefined) {
        const idxAcc = accessors[prim.indices];
        if (!idxAcc || idxAcc.type !== 'SCALAR' || ![5121, 5123, 5125].includes(idxAcc.componentType)) { errors.push(`meshes[${mi}].primitives[${pi}] indices must be unsigned SCALAR`); continue; }
        const ind = readAccessor(prim.indices);
        if (!ind) continue;
        let outOfRange = 0;
        for (const i of ind.data) if (i >= vc) outOfRange++;
        if (outOfRange) errors.push(`meshes[${mi}].primitives[${pi}] has ${outOfRange} indices past the vertex count`);
        if (mode === 4) {
          if (ind.count % 3 !== 0) errors.push(`meshes[${mi}].primitives[${pi}] index count is not a multiple of 3`);
          stats.triangles += Math.floor(ind.count / 3);
        }
      } else if (mode === 4) {
        stats.triangles += Math.floor(vc / 3);
      }
      if (prim.material !== undefined && !(json.materials && json.materials[prim.material])) errors.push(`meshes[${mi}].primitives[${pi}] points at a missing material`);
    }
    meshLocalBounds.push(Number.isFinite(mMin[0]) ? { min: mMin, max: mMax } : null);
  });

  // Scene bounds: walk the default scene's node tree and transform each mesh's local box corners.
  const nodes: any[] = Array.isArray(json.nodes) ? json.nodes : [];
  const sceneIndex = json.scene ?? 0;
  const scene = Array.isArray(json.scenes) ? json.scenes[sceneIndex] : undefined;
  if (!scene) errors.push('No default scene');
  const bMin = [Infinity, Infinity, Infinity], bMax = [-Infinity, -Infinity, -Infinity];
  const seen = new Set<number>();
  const walk = (ni: number, parent: M4, depth: number) => {
    if (depth > 64 || seen.has(ni)) { errors.push('Node hierarchy has a cycle or is too deep'); return; }
    seen.add(ni);
    const node = nodes[ni];
    if (!node) { errors.push(`node ${ni} does not exist`); return; }
    const m = mul(parent, nodeMatrix(node));
    if (node.mesh !== undefined) {
      const lb = meshLocalBounds[node.mesh];
      if (lb) {
        for (let c = 0; c < 8; c++) {
          const p = [c & 1 ? lb.max[0] : lb.min[0], c & 2 ? lb.max[1] : lb.min[1], c & 4 ? lb.max[2] : lb.min[2]];
          const w = [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
          for (let k = 0; k < 3; k++) { bMin[k] = Math.min(bMin[k], w[k]); bMax[k] = Math.max(bMax[k], w[k]); }
        }
      }
    }
    for (const child of Array.isArray(node.children) ? node.children : []) walk(child, m, depth + 1);
  };
  for (const root of Array.isArray(scene?.nodes) ? scene.nodes : []) walk(root, ident(), 0);
  if (Number.isFinite(bMin[0])) {
    const r = (v: number) => Math.round(v * 1e4) / 1e4;
    stats.bounds = { min: [r(bMin[0]), r(bMin[1]), r(bMin[2])], max: [r(bMax[0]), r(bMax[1]), r(bMax[2])] };
    stats.sizeM = [r(bMax[0] - bMin[0]), r(bMax[1] - bMin[1]), r(bMax[2] - bMin[2])];
  } else {
    errors.push('The default scene has no geometry');
  }
  if (!stats.triangles) errors.push('GLB has no triangles');
  if (options.maxTriangles && stats.triangles > options.maxTriangles) errors.push(`GLB has ${stats.triangles} triangles, over the ${options.maxTriangles} cap`);

  return { valid: errors.length === 0, errors, warnings, stats, json };
}
