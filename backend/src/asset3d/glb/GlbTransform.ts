/**
 * SINA AI STUDIO - re-root a GLB so it is game-ready: origin at the bottom
 * centre, Y up, a chosen height in metres. Only the JSON chunk changes; the
 * BIN chunk is copied untouched. Original SINA code.
 */
import { CHUNK_BIN, CHUNK_JSON, GLB_MAGIC } from './GlbWriter';
import { GlbStats } from './GlbValidator';

export function splitGlb(glb: Buffer): { json: any; bin: Buffer | null } {
  const jsonLen = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen;
  const bin = binStart + 8 <= glb.length ? glb.subarray(binStart + 8, binStart + 8 + glb.readUInt32LE(binStart)) : null;
  return { json, bin };
}

export function joinGlb(json: any, bin: Buffer | null): Buffer {
  let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  const pad = (4 - (jsonBuf.length % 4)) % 4;
  if (pad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(pad, 0x20)]);
  const parts: Buffer[] = [];
  const header = Buffer.alloc(12);
  const jsonHead = Buffer.alloc(8);
  jsonHead.writeUInt32LE(jsonBuf.length, 0);
  jsonHead.writeUInt32LE(CHUNK_JSON, 4);
  parts.push(header, jsonHead, jsonBuf);
  if (bin) {
    const binPad = (4 - (bin.length % 4)) % 4;
    const body = binPad ? Buffer.concat([bin, Buffer.alloc(binPad)]) : bin;
    const binHead = Buffer.alloc(8);
    binHead.writeUInt32LE(body.length, 0);
    binHead.writeUInt32LE(CHUNK_BIN, 4);
    parts.push(binHead, body);
  }
  const out = Buffer.concat(parts);
  out.writeUInt32LE(GLB_MAGIC, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(out.length, 8);
  return out;
}

/**
 * Wraps the default scene's roots in one new root node that scales the asset
 * to heightM and moves its bottom centre to the origin.
 */
export function normalizeGlbPlacement(glb: Buffer, stats: GlbStats, heightM: number, name = 'SINA_asset', extras?: Record<string, unknown>): Buffer {
  if (!stats.bounds) return glb;
  const { json, bin } = splitGlb(glb);
  const { min, max } = stats.bounds;
  const h = max[1] - min[1];
  const s = h > 1e-9 ? heightM / h : 1;
  const sceneIndex = json.scene ?? 0;
  const scene = json.scenes[sceneIndex];
  json.nodes = Array.isArray(json.nodes) ? json.nodes : [];
  const rootIndex = json.nodes.length;
  json.nodes.push({
    name,
    children: Array.isArray(scene.nodes) ? scene.nodes.slice() : [],
    scale: [s, s, s],
    translation: [-((min[0] + max[0]) / 2) * s, -min[1] * s, -((min[2] + max[2]) / 2) * s],
  });
  scene.nodes = [rootIndex];
  json.scene = sceneIndex;
  if (extras) json.extras = { ...(json.extras || {}), ...extras };
  json.asset = { ...(json.asset || {}), version: '2.0' };
  return joinGlb(json, bin);
}
