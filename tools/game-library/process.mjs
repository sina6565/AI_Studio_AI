// Process plan/jobs.json into $GAMELIB_STAGE. Usage: node process.mjs <kind,kind> [shard] [nShards]
// Jobs carry the absolute stage path plan.py was run with; set GAMELIB_STAGE (or STAGE) to write elsewhere.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, resample, quantize, meshopt, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import draco3d from 'draco3dgltf';
import sharp from 'sharp';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import os from 'os';

await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder,
  'draco3d.decoder': await draco3d.createDecoderModule(),
});
const kinds = (process.argv[2] || '').split(',');
const shard = Number(process.argv[3] || 0), nShards = Number(process.argv[4] || 1);
const PLAN_STAGE = process.env.GAMELIB_PLAN_STAGE || path.resolve('stage');
const STAGE = path.resolve(process.env.GAMELIB_STAGE || process.env.STAGE || PLAN_STAGE);
const jobs = JSON.parse(fs.readFileSync('plan/jobs.json', 'utf8')).filter((j, i) => kinds.includes(j.kind) && i % nShards === shard)
  .map((j) => ({ ...j, out: j.out.replace(PLAN_STAGE, STAGE) }))
  .filter((j) => !process.env.ONLY || j.out.includes(process.env.ONLY));
const log = fs.createWriteStream(`plan/${process.env.RESULTS || 'results'}-${kinds.join('_')}-${shard}.jsonl`, { flags: 'a' });

const HIT_BONES = ['UpperChest', 'Chest', 'Spine', 'torso', 'Torso', 'Abdomen', 'head', 'Head', 'Neck'];

function quatMul(a, b) { // a*b, [x,y,z,w]
  const [ax, ay, az, aw] = a, [bx, by, bz, bw] = b;
  return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz];
}

/** Add a short "hit" (flinch) clip: idle's first frame held for every channel idle drives, with the
 *  torso/head bones leaning back and returning. Derived from the CC0 rig; no external data. */
function addHitClip(doc, boneNames = HIT_BONES, name = 'hit') {
  const root = doc.getRoot();
  const anims = root.listAnimations();
  if (anims.some((a) => a.getName().toLowerCase() === 'hit')) return false;
  const idle = anims.find((a) => /idle/i.test(a.getName())) || anims.find((a) => a.listChannels().length > 0);
  if (!idle) return false;
  const buffer = root.listBuffers()[0];
  const hit = doc.createAnimation(name);
  const times = new Float32Array([0, 0.1, 0.22, 0.45]);
  const input = doc.createAccessor().setType('SCALAR').setArray(times).setBuffer(buffer);
    const covered = new Set();
  const addTrack = (node, pathName, frames) => {
    const size = frames[0].length;
    const out = new Float32Array(frames.length * size);
    frames.forEach((f, i) => out.set(f, i * size));
    const output = doc.createAccessor().setType(size === 4 ? 'VEC4' : size === 3 ? 'VEC3' : 'SCALAR').setArray(out).setBuffer(buffer);
    const sampler = doc.createAnimationSampler().setInput(input).setOutput(output).setInterpolation('LINEAR');
    hit.addSampler(sampler).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(pathName).setSampler(sampler));
  };
  const nodes = root.listNodes();
  const primary = ['Chest', 'torso', 'Torso', 'Spine', 'Abdomen'].map((n) => nodes.find((x) => x.getName() === n)).find(Boolean);
  const head = ['Head', 'head'].map((n) => nodes.find((x) => x.getName() === n)).find(Boolean);
  const leanFor = (node) => (node === primary ? 1 : node === head ? 0.45 : 0);
  const PEAK = [0, -0.5, -0.36, 0];
  const lean = (q, k) => PEAK.map((ang) => quatMul(q, [Math.sin(ang * k / 2), 0, 0, Math.cos(ang * k / 2)]));
  for (const ch of idle.listChannels()) {
    const node = ch.getTargetNode(); const p = ch.getTargetPath();
    if (!node || p === 'weights') continue;
    const s = ch.getSampler(); const outAcc = s.getOutput(); const sz = outAcc.getElementSize();
    const off = s.getInterpolation() === 'CUBICSPLINE' ? sz : 0;
    const first = Array.from(outAcc.getArray().slice(off, off + sz));
    const key = node.getName() + '.' + p;
    if (covered.has(key)) continue; covered.add(key);
    if (p === 'rotation' && leanFor(node)) addTrack(node, p, lean(first, leanFor(node)));
    else addTrack(node, p, [first, first, first, first]);
  }
  for (const node of [primary, head]) {
    if (!node || covered.has(node.getName() + '.rotation')) continue;
    covered.add(node.getName() + '.rotation');
    addTrack(node, 'rotation', lean(node.getRotation(), leanFor(node)));
  }
  return hit.listChannels().length > 0;
}

function copyAnimation(target, srcDoc, anim, rename) {
  const byName = new Map(target.getRoot().listNodes().map((n) => [n.getName(), n]));
  const buffer = target.getRoot().listBuffers()[0];
  const a = target.createAnimation(rename || anim.getName());
  const accCache = new Map();
  const cloneAcc = (acc) => {
    if (accCache.has(acc)) return accCache.get(acc);
    const c = target.createAccessor().setType(acc.getType()).setArray(acc.getArray().slice()).setNormalized(acc.getNormalized()).setBuffer(buffer);
    accCache.set(acc, c); return c;
  };
  let n = 0;
  for (const ch of anim.listChannels()) {
    const node = byName.get(ch.getTargetNode()?.getName());
    if (!node) continue;
    const s = ch.getSampler();
    const ns = target.createAnimationSampler().setInput(cloneAcc(s.getInput())).setOutput(cloneAcc(s.getOutput())).setInterpolation(s.getInterpolation());
    a.addSampler(ns).addChannel(target.createAnimationChannel().setTargetNode(node).setTargetPath(ch.getTargetPath()).setSampler(ns));
    n++;
  }
  return n;
}

async function optimize(doc, { animated, maxTex = 1024, webp = false }) {
  const t = [dedup(), prune({ keepAttributes: false })];
  if (animated) t.push(resample());
  if (!animated) t.push(weld());
  if (webp) t.push(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [maxTex, maxTex], quality: 85 }));
  else t.push(textureCompress({ encoder: sharp, resize: [maxTex, maxTex] }));
  await doc.transform(...t);
}

/** Writes the plain GLB (no geometry compression: loads in Godot 4, three.js, Blender, Unity) and a
 *  meshopt-compressed sibling `<name>.meshopt.glb` for web runtimes (three.js + MeshoptDecoder). */
async function writeVariants(doc, out, res) {
  await io.write(out, doc);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const mo = out.replace(/\.glb$/, '.meshopt.glb');
  await io.write(mo, doc);
  // Keep the web sibling only when it saves at least 25 % (what the published dataset holds).
  if (fs.statSync(mo).size > 0.75 * fs.statSync(out).size) { fs.unlinkSync(mo); return; }
  res.meshoptBytes = fs.statSync(mo).size;
}

function animNames(doc) { return doc.getRoot().listAnimations().map((a) => a.getName()); }

async function run(j) {
  fs.mkdirSync(path.dirname(j.out), { recursive: true });
  const res = { out: j.out, kind: j.kind };
  if (j.kind === 'glb') {
    const doc = await io.read(j.in);
    if (j.animated) res.hitAdded = addHitClip(doc, j.hitBones ? j.hitBones : HIT_BONES, /^[A-Z]/.test(animNames(doc)[1] || '') ? 'Hit' : 'hit');
    const isPH = j.in.includes('/ph/models/');
    await optimize(doc, { animated: j.animated, maxTex: j.maxTex || 1024, webp: isPH });
    res.animations = animNames(doc);
    await writeVariants(doc, j.out, res);
  } else if (j.kind === 'combine') {
    const doc = await io.read(j.model);
    for (const f of j.anims) {
      const src = await io.read(f);
      for (const a of src.getRoot().listAnimations()) {
        if (/targeting pose/i.test(a.getName())) continue;
        copyAnimation(doc, src, a);
      }
    }
    // embed the skin texture
    const png = fs.readFileSync(j.skin);
    const tex = doc.createTexture(path.basename(j.skin, '.png')).setImage(png).setMimeType('image/png');
    for (const m of doc.getRoot().listMaterials()) m.setBaseColorTexture(tex).setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(0.9);
    if (j.hit) res.hitAdded = addHitClip(doc, HIT_BONES, 'Hit');
    await optimize(doc, { animated: true, maxTex: 512 });
    res.animations = animNames(doc);
    await writeVariants(doc, j.out, res);
  } else if (j.kind === 'preview') {
    await sharp(j.in).resize(256, 256, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toFile(j.out);
  } else if (j.kind === 'copy') {
    fs.copyFileSync(j.in, j.out);
  } else if (j.kind === 'fetch') {
    const r = await fetch(j.url, { headers: { 'User-Agent': 'sina-game-library/1.0' } });
    if (!r.ok) throw new Error('fetch ' + r.status + ' ' + j.url);
    fs.writeFileSync(j.out, Buffer.from(await r.arrayBuffer()));
  } else if (j.kind === 'audio') {
    const r = await fetch(j.url, { headers: { 'User-Agent': 'Mozilla/5.0 sina-game-library' } });
    if (!r.ok) throw new Error('fetch ' + r.status + ' ' + j.url);
    const buf = Buffer.from(await r.arrayBuffer());
    const ext = path.extname(decodeURIComponent(j.url)).toLowerCase();
    if (ext === '.ogg' && buf.length <= 5 * 1024 * 1024) fs.writeFileSync(j.out, buf);
    else {
      const tmp = path.join(os.tmpdir(), `gamelib-aud-${process.pid}${ext}`); fs.writeFileSync(tmp, buf);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-vn', '-c:a', 'libvorbis', '-q:a', '3', '-ac', '2', j.out]);
      fs.unlinkSync(tmp);
    }
  }
  res.bytes = fs.statSync(j.out).size;
  return res;
}

let done = 0, fail = 0;
for (const j of jobs) {
  if (fs.existsSync(j.out) && fs.statSync(j.out).size > 0) { done++; continue; }
  try { log.write(JSON.stringify(await run(j)) + '\n'); done++; }
  catch (e) { fail++; log.write(JSON.stringify({ out: j.out, kind: j.kind, error: String(e.message || e).slice(0, 300) }) + '\n'); }
}
log.end();
console.log(`shard ${shard}/${nShards} kinds=${kinds} done=${done} fail=${fail}`);
fs.writeFileSync(`plan/done-${kinds.join('_')}-${shard}.flag`, `${done} ${fail}\n`);
