/**
 * SINA AI STUDIO - procedural 3D assets: planner, geometry, GLB writer and validator.
 */
import { buildProceduralGlb } from '../src/asset3d/proceduralBuilder';
import { ASSET_KINDS, planAsset, normalizePrompt } from '../src/asset3d/planner';
import { buildRecipe } from '../src/asset3d/recipes';
import { validateGlb } from '../src/asset3d/glb/GlbValidator';
import { joinGlb, normalizeGlbPlacement, splitGlb } from '../src/asset3d/glb/GlbTransform';
import { srgbHexToLinear, writeGlb } from '../src/asset3d/glb/GlbWriter';
import { box, cylinder, icosphere, sphere, torus } from '../src/asset3d/geometry/primitives';
import { flatShade, mat4, transformMesh, MeshData } from '../src/asset3d/geometry/mesh';

// Khronos glTF-Validator (Apache-2.0, devDependency only).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const khronos = require('gltf-validator');

const PROMPTS: Record<string, string> = {
  crystal: 'a glowing blue crystal', tree: 'pine tree', rock: 'mossy rock', chest: 'treasure chest', coin: 'gold coin',
  tower: 'stone castle tower', robot: 'sci-fi robot', planet: 'ringed planet', crate: 'wooden crate', barrel: 'barrel',
  sword: 'magic sword', house: 'cottage house', mushroom: 'red mushroom', artifact: 'something mysterious',
};

function windingAgreesWithNormals(mesh: MeshData): number {
  let bad = 0;
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const [a, b, c] = [mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2]];
    const p = (i: number) => [mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]];
    const [pa, pb, pc] = [p(a), p(b), p(c)];
    const u = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], v = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
    const fn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const vn = [0, 1, 2].map((k) => mesh.normals[a * 3 + k] + mesh.normals[b * 3 + k] + mesh.normals[c * 3 + k]);
    if (fn[0] * vn[0] + fn[1] * vn[1] + fn[2] * vn[2] < 0) bad++;
  }
  return bad;
}

describe('asset planner (EN + Persian, deterministic)', () => {
  it.each(Object.entries(PROMPTS))('maps "%s" prompt to its kind', (kind, prompt) => {
    expect(planAsset(prompt).kind).toBe(kind);
  });

  it('reads Persian kinds, colours and sizes', () => {
    expect(planAsset('یک کریستال بنفش درخشان').kind).toBe('crystal');
    expect(planAsset('یک کریستال بنفش درخشان').primaryColor).toBe('#8a4fd8');
    expect(planAsset('درخت کاج بزرگ')).toMatchObject({ kind: 'tree', variant: 'pine', language: 'fa' });
    expect(planAsset('درخت کاج بزرگ').heightM).toBeCloseTo(4.5 * 1.5);
    expect(planAsset('صندوق گنج طلایی').kind).toBe('chest');
    expect(planAsset('ربات فضایی').kind).toBe('robot');
    expect(planAsset('سیاره‌ها').kind).toBe('planet');
    expect(planAsset('برج سنگی قلعه').kind).toBe('tower');
  });

  it('prefers object words over material words and the earliest object word', () => {
    expect(planAsset('stone castle tower').kind).toBe('tower');
    expect(planAsset('a crystal growing on a rock').kind).toBe('crystal');
    expect(planAsset('a rock with a small crystal').kind).toBe('rock');
    expect(planAsset('just a stone').kind).toBe('rock');
  });

  it('falls back to a seeded artifact for unknown prompts', () => {
    const plan = planAsset('xyzzy');
    expect(plan.kind).toBe('artifact');
    expect(plan.matchedKeyword).toBeNull();
  });

  it('is deterministic and honours seed and height overrides', () => {
    expect(planAsset('red mushroom')).toEqual(planAsset('red mushroom'));
    expect(planAsset('Red   MUSHROOM').seed).toBe(planAsset('red mushroom').seed);
    expect(planAsset('red mushroom', { seed: 7 }).seed).toBe(7);
    expect(planAsset('red mushroom', { heightM: 2.5 }).heightM).toBe(2.5);
    expect(planAsset('tiny red mushroom').heightM).toBeLessThan(planAsset('red mushroom').heightM);
  });

  it('normalises Arabic letter variants and Persian digits', () => {
    expect(normalizePrompt('كريستال ۱۲')).toBe('کریستال 12');
  });
});

describe('primitives and mesh math', () => {
  it.each([
    ['box', box(1, 2, 3)],
    ['cylinder', cylinder(0.5, 0.3, 1, 12)],
    ['cone', cylinder(0.5, 0, 1, 12)],
    ['sphere', sphere(1, 16, 8)],
    ['torus', torus(1, 0.2, 8, 16)],
    ['icosphere', icosphere(1, 2)],
  ])('%s has outward winding that matches its normals', (_name, mesh) => {
    expect(windingAgreesWithNormals(mesh)).toBe(0);
    expect(windingAgreesWithNormals(flatShade(mesh))).toBe(0);
  });

  it('keeps normals correct and winding outward under rotation, non-uniform scale and mirroring', () => {
    const m = mat4.compose([1, 2, 3], [0.3, 0.7, 0.2], [2, 0.5, 1]);
    expect(windingAgreesWithNormals(transformMesh(sphere(1, 12, 6), m))).toBe(0);
    const mirrored = transformMesh(box(1, 1, 1), mat4.scaling([-1, 1, 1]));
    expect(windingAgreesWithNormals(mirrored)).toBe(0);
    for (let i = 0; i < mirrored.normals.length; i += 3) {
      expect(Math.hypot(mirrored.normals[i], mirrored.normals[i + 1], mirrored.normals[i + 2])).toBeCloseTo(1, 5);
    }
  });

  it.each(ASSET_KINDS.map((k) => [k]))('every %s recipe part is outward-wound', (kind) => {
    const plan = planAsset(PROMPTS[kind]);
    for (const detail of ['high', 'low'] as const) {
      for (const part of buildRecipe(plan, detail).parts) expect(windingAgreesWithNormals(part.mesh)).toBe(0);
    }
  });
});

describe('GLB writer + validator', () => {
  it.each(ASSET_KINDS.map((k) => [k]))('%s GLB is valid glTF 2.0, scaled in metres, origin at bottom centre', async (kind) => {
    const built = buildProceduralGlb(PROMPTS[kind], { lod: true });
    expect(built.plan.kind).toBe(kind);
    const glb = built.glb;
    expect(glb.readUInt32LE(0)).toBe(0x46546c67);
    expect(glb.readUInt32LE(4)).toBe(2);
    expect(glb.readUInt32LE(8)).toBe(glb.length);
    expect(glb.length % 4).toBe(0);

    const ours = validateGlb(glb);
    expect(ours.errors).toEqual([]);
    expect(ours.valid).toBe(true);
    const { bounds, sizeM, triangles } = ours.stats;
    expect(triangles).toBeGreaterThan(10);
    expect(bounds!.min[1]).toBeCloseTo(0, 3);
    expect(sizeM![1]).toBeCloseTo(built.plan.heightM, 3);
    expect(Math.abs(bounds!.min[0] + bounds!.max[0])).toBeLessThan(1e-3);
    expect(Math.abs(bounds!.min[2] + bounds!.max[2])).toBeLessThan(1e-3);

    const json = splitGlb(glb).json;
    expect(json.asset.version).toBe('2.0');
    expect(json.extras.sina).toMatchObject({ kind, units: 'meters', upAxis: 'Y' });
    for (const m of json.materials) {
      expect(m.pbrMetallicRoughness.baseColorFactor).toHaveLength(4);
      expect(m.pbrMetallicRoughness.metallicFactor).toBeGreaterThanOrEqual(0);
      expect(m.pbrMetallicRoughness.roughnessFactor).toBeLessThanOrEqual(1);
    }

    const report = await khronos.validateBytes(new Uint8Array(glb));
    expect(report.issues.numErrors).toBe(0);
    expect(report.issues.numWarnings).toBe(0);

    expect(built.lod).toBeDefined();
    expect(built.lod!.validation.valid).toBe(true);
    expect(built.lod!.validation.stats.triangles).toBeLessThanOrEqual(triangles);
  });

  it('is byte-for-byte deterministic for the same prompt and changes with the seed', () => {
    const a = buildProceduralGlb('a glowing blue crystal').glb;
    expect(buildProceduralGlb('a glowing blue crystal').glb.equals(a)).toBe(true);
    expect(buildProceduralGlb('a glowing blue crystal', { seed: 99 }).glb.equals(a)).toBe(false);
  });

  it('writes linear colour factors and 32-bit indices for large meshes', async () => {
    expect(srgbHexToLinear('#ffffff')).toEqual([1, 1, 1]);
    expect(srgbHexToLinear('#808080')[0]).toBeCloseTo(0.2159, 3);
    const big = icosphere(1, 6); // 40962 vertices, flat shading pushes it past 65535
    const glb = writeGlb({ name: 'big', primitives: [{ mesh: flatShade(big), material: { name: 'm', baseColor: '#808080', metallic: 0, roughness: 1 } }] });
    const json = splitGlb(glb).json;
    expect(json.accessors[json.meshes[0].primitives[0].indices].componentType).toBe(5125);
    expect(validateGlb(glb).valid).toBe(true);
    expect((await khronos.validateBytes(new Uint8Array(glb))).issues.numErrors).toBe(0);
  });

  describe('rejects broken or unsafe GLBs', () => {
    const good = () => Buffer.from(buildProceduralGlb('wooden crate').glb);
    const rewrite = (mutate: (json: any) => void) => {
      const { json, bin } = splitGlb(good());
      mutate(json);
      return joinGlb(json, bin);
    };

    it('bad magic, wrong version, wrong length, truncation', () => {
      const g1 = good(); g1.writeUInt32LE(0x12345678, 0);
      expect(validateGlb(g1).valid).toBe(false);
      const g2 = good(); g2.writeUInt32LE(1, 4);
      expect(validateGlb(g2).valid).toBe(false);
      const g3 = good(); g3.writeUInt32LE(g3.length + 4, 8);
      expect(validateGlb(g3).valid).toBe(false);
      expect(validateGlb(good().subarray(0, 40)).valid).toBe(false);
      expect(validateGlb(Buffer.from('<html>not a model</html>')).valid).toBe(false);
    });

    it('size cap and triangle cap', () => {
      expect(validateGlb(good(), { maxBytes: 100 }).errors.join()).toMatch(/cap/);
      expect(validateGlb(good(), { maxTriangles: 5 }).errors.join()).toMatch(/triangles/);
    });

    it('external buffer / image URIs and unknown required extensions', () => {
      expect(validateGlb(rewrite((j) => { j.buffers[0].uri = 'https://evil.example/x.bin'; })).valid).toBe(false);
      expect(validateGlb(rewrite((j) => { j.images = [{ uri: 'file:///etc/passwd' }]; })).valid).toBe(false);
      expect(validateGlb(rewrite((j) => { j.extensionsRequired = ['KHR_draco_mesh_compression']; })).valid).toBe(false);
    });

    it('POSITION bounds that lie about the data, accessors past their view, missing scene', () => {
      expect(validateGlb(rewrite((j) => { j.accessors[0].max = [99, 99, 99]; })).errors.join()).toMatch(/min\/max/);
      expect(validateGlb(rewrite((j) => { j.accessors[0].count += 1000; })).valid).toBe(false);
      expect(validateGlb(rewrite((j) => { delete j.accessors[0].min; })).valid).toBe(false);
      expect(validateGlb(rewrite((j) => { j.scenes = []; })).valid).toBe(false);
      expect(validateGlb(rewrite((j) => { j.asset.version = '1.0'; })).valid).toBe(false);
    });

    it('indices past the vertex count and non-unit normals', () => {
      const mesh = box(1, 1, 1);
      const material = { name: 'm', baseColor: '#808080', metallic: 0, roughness: 1 };
      const badIdx = writeGlb({ name: 'x', primitives: [{ mesh: { ...mesh, indices: [...mesh.indices.slice(0, 33), 500, 501, 502] }, material }] });
      expect(validateGlb(badIdx).errors.join()).toMatch(/indices past/);
      const badN = writeGlb({ name: 'x', primitives: [{ mesh: { ...mesh, normals: mesh.normals.map((v) => v * 3) }, material }] });
      expect(validateGlb(badN).errors.join()).toMatch(/non-unit normals/);
    });
  });

  it('re-roots any GLB to bottom-centre at a chosen height, passing both validators', async () => {
    const big = writeGlb({ name: 'raw', primitives: [{ mesh: transformMesh(sphere(1, 16, 8), mat4.translation([5, 7, -3])), material: { name: 'm', baseColor: '#808080', metallic: 0, roughness: 1 } }] });
    const first = validateGlb(big);
    const placed = normalizeGlbPlacement(big, first.stats, 1.8, 'SINA_test');
    const second = validateGlb(placed);
    expect(second.valid).toBe(true);
    expect(second.stats.bounds!.min[1]).toBeCloseTo(0, 3);
    expect(second.stats.sizeM![1]).toBeCloseTo(1.8, 3);
    expect(Math.abs(second.stats.bounds!.min[0] + second.stats.bounds!.max[0])).toBeLessThan(1e-3);
    expect((await khronos.validateBytes(new Uint8Array(placed))).issues.numErrors).toBe(0);
  });
});
