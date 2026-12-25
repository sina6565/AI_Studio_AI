import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder } from 'meshoptimizer';
import fs from 'fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'draco3d.decoder': await draco3d.createDecoderModule(), 'meshopt.decoder': MeshoptDecoder});
await MeshoptDecoder.ready;
for (const f of process.argv.slice(2)) {
  const raw = JSON.parse((() => { const b = fs.readFileSync(f); const len = b.readUInt32LE(12); return b.slice(20, 20 + len).toString(); })());
  const ext = (raw.images||[]).filter(i=>i.uri && !i.uri.startsWith('data:')).map(i=>i.uri);
  const doc = await io.read(f);
  const r = doc.getRoot();
  let tris=0; for (const m of r.listMeshes()) for (const p of m.listPrimitives()) { const i=p.getIndices(); tris += (i? i.getCount(): p.getAttribute('POSITION').getCount())/3; }
  console.log(JSON.stringify({f, kb: Math.round(fs.statSync(f).size/1024), anims: r.listAnimations().map(a=>a.getName()), skins: r.listSkins().length, tris, tex: r.listTextures().length, ext}));
}
