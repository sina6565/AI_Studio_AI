/**
 * SINA AI STUDIO - glTF 2.0 binary (GLB) writer.
 *
 * Original SINA code, written from the Khronos glTF 2.0 specification. Writes
 * one mesh with one primitive per material: POSITION (with min/max), NORMAL,
 * TEXCOORD_0 and indices, metallic-roughness PBR materials, Y-up, metres.
 */
import { Bounds, MeshData } from '../geometry/mesh';
import { PbrMaterial } from '../recipes';

export const GLB_MAGIC = 0x46546c67; // "glTF"
export const CHUNK_JSON = 0x4e4f534a; // "JSON"
export const CHUNK_BIN = 0x004e4942; // "BIN\0"

export interface GlbPrimitiveInput {
  mesh: MeshData;
  material: PbrMaterial;
}

export interface GlbDocumentInput {
  name: string;
  primitives: GlbPrimitiveInput[];
  generator?: string;
  copyright?: string;
  extras?: Record<string, unknown>;
}

/** sRGB [0,255] hex -> linear float, as glTF colour factors are linear. */
export function srgbHexToLinear(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    const lin = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    return Math.round(lin * 1e5) / 1e5;
  }) as [number, number, number];
}

const align4 = (n: number) => (n + 3) & ~3;

export function writeGlb(doc: GlbDocumentInput): Buffer {
  const chunks: Buffer[] = [];
  let offset = 0;
  const bufferViews: any[] = [];
  const accessors: any[] = [];

  const pushView = (data: Buffer, target: number): number => {
    const pad = align4(offset) - offset;
    if (pad) { chunks.push(Buffer.alloc(pad)); offset += pad; }
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.length, target });
    chunks.push(data);
    offset += data.length;
    return bufferViews.length - 1;
  };
  const floatAccessor = (values: number[], type: 'VEC3' | 'VEC2', withBounds: boolean): number => {
    const size = type === 'VEC3' ? 3 : 2;
    const f32 = new Float32Array(values);
    const view = pushView(Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength), 34962);
    const accessor: any = { bufferView: view, componentType: 5126, count: values.length / size, type };
    if (withBounds) {
      const min = new Array(size).fill(Infinity), max = new Array(size).fill(-Infinity);
      for (let i = 0; i < f32.length; i += size) {
        for (let k = 0; k < size; k++) {
          if (f32[i + k] < min[k]) min[k] = f32[i + k];
          if (f32[i + k] > max[k]) max[k] = f32[i + k];
        }
      }
      accessor.min = min;
      accessor.max = max;
    }
    accessors.push(accessor);
    return accessors.length - 1;
  };
  const indexAccessor = (indices: number[], vertexTotal: number): number => {
    const wide = vertexTotal > 65535;
    const typed = wide ? new Uint32Array(indices) : new Uint16Array(indices);
    const view = pushView(Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength), 34963);
    let lo = Infinity, hi = -Infinity;
    for (const i of indices) { if (i < lo) lo = i; if (i > hi) hi = i; }
    accessors.push({ bufferView: view, componentType: wide ? 5125 : 5123, count: indices.length, type: 'SCALAR', min: [lo], max: [hi] });
    return accessors.length - 1;
  };

  const materials: any[] = [];
  const materialIndex = new Map<string, number>();
  const primitives: any[] = [];
  for (const prim of doc.primitives) {
    if (!prim.mesh.indices.length) continue;
    let mi = materialIndex.get(prim.material.name);
    if (mi === undefined) {
      const m = prim.material;
      const out: any = {
        name: m.name,
        pbrMetallicRoughness: {
          baseColorFactor: [...srgbHexToLinear(m.baseColor), 1],
          metallicFactor: Math.min(1, Math.max(0, m.metallic)),
          roughnessFactor: Math.min(1, Math.max(0, m.roughness)),
        },
        doubleSided: false,
      };
      if (m.emissive && (m.emissiveStrength ?? 0) > 0) {
        const strength = Math.min(1, m.emissiveStrength ?? 0);
        out.emissiveFactor = srgbHexToLinear(m.emissive).map((v) => Math.round(v * strength * 1e5) / 1e5);
      }
      materials.push(out);
      mi = materials.length - 1;
      materialIndex.set(m.name, mi);
    }
    const vc = prim.mesh.positions.length / 3;
    primitives.push({
      attributes: {
        POSITION: floatAccessor(prim.mesh.positions, 'VEC3', true),
        NORMAL: floatAccessor(prim.mesh.normals, 'VEC3', false),
        TEXCOORD_0: floatAccessor(prim.mesh.uvs, 'VEC2', false),
      },
      indices: indexAccessor(prim.mesh.indices, vc),
      material: mi,
      mode: 4,
    });
  }
  if (!primitives.length) throw new Error('GLB writer: no geometry to write');

  const tail = align4(offset) - offset;
  if (tail) { chunks.push(Buffer.alloc(tail)); offset += tail; }
  const bin = Buffer.concat(chunks, offset);

  const json: any = {
    asset: { version: '2.0', generator: doc.generator || 'SINA AI STUDIO asset3d', ...(doc.copyright ? { copyright: doc.copyright } : {}) },
    scene: 0,
    scenes: [{ name: doc.name, nodes: [0] }],
    nodes: [{ name: doc.name, mesh: 0 }],
    meshes: [{ name: doc.name, primitives }],
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: bin.length }],
    ...(doc.extras ? { extras: doc.extras } : {}),
  };
  let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonPad = align4(jsonBuf.length) - jsonBuf.length;
  if (jsonPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);

  const total = 12 + 8 + jsonBuf.length + 8 + bin.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(total, 8);
  const jsonHead = Buffer.alloc(8);
  jsonHead.writeUInt32LE(jsonBuf.length, 0);
  jsonHead.writeUInt32LE(CHUNK_JSON, 4);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(bin.length, 0);
  binHead.writeUInt32LE(CHUNK_BIN, 4);
  return Buffer.concat([header, jsonHead, jsonBuf, binHead, bin], total);
}

export type { Bounds };
