/**
 * SINA AI STUDIO - parametric recipes: AssetPlan -> parts + PBR materials.
 *
 * Original SINA code. Each recipe composes primitives in an arbitrary unit
 * space; the builder later recentres the result (origin at the bottom centre)
 * and scales it to plan.heightM metres.
 */
import { MeshData, Vec3, flatShade, mat4, recomputeSmoothNormals, transformMesh } from './geometry/mesh';
import { box, cylinder, displace, icosphere, lathe, orientToNormals, sphere, torus } from './geometry/primitives';
import { createRng, fbm } from './geometry/noise';
import { AssetPlan } from './planner';

export interface PbrMaterial {
  name: string;
  /** sRGB hex; converted to linear factors when written. */
  baseColor: string;
  metallic: number;
  roughness: number;
  emissive?: string;
  emissiveStrength?: number;
}

export interface AssetPart {
  name: string;
  mesh: MeshData;
  material: string;
}

export interface AssetRecipe {
  parts: AssetPart[];
  materials: Record<string, PbrMaterial>;
}

export type Detail = 'high' | 'low';

/** Mixes two sRGB hex colours. */
export function mixHex(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `#${pa.map((v, k) => Math.round(v + (pb[k] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

const M = (t: Vec3 = [0, 0, 0], r: Vec3 = [0, 0, 0], s: Vec3 = [1, 1, 1]) => mat4.compose(t, r, s);
const place = (mesh: MeshData, t: Vec3 = [0, 0, 0], r: Vec3 = [0, 0, 0], s: Vec3 = [1, 1, 1]) => transformMesh(mesh, M(t, r, s));

export function buildRecipe(plan: AssetPlan, detail: Detail = 'high'): AssetRecipe {
  const rng = createRng(plan.seed);
  const seg = (n: number) => Math.max(3, Math.round(detail === 'high' ? n : n / 2));
  const facet = (mesh: MeshData) => (plan.lowPoly ? flatShade(mesh) : mesh);
  const c = plan.primaryColor;
  const parts: AssetPart[] = [];
  const materials: Record<string, PbrMaterial> = {};
  const mat = (key: string, m: Omit<PbrMaterial, 'name'>) => { materials[key] = { name: key, ...m }; return key; };
  const add = (name: string, mesh: MeshData, material: string) => parts.push({ name, mesh, material });

  switch (plan.kind) {
  case 'crystal': {
    const gem = mat('crystal', { baseColor: c, metallic: 0.1, roughness: 0.15, emissive: c, emissiveStrength: plan.glow ? 0.6 : 0.15 });
    const stone = mat('base_rock', { baseColor: '#5b5853', metallic: 0, roughness: 0.92 });
    const shard = (h: number, r: number) => flatShade(lathe(
      [{ r: 0, y: 0 }, { r, y: h * 0.12 }, { r: r * 0.92, y: h * 0.78 }, { r: 0, y: h }],
      { segments: 6, mode: 'segmented' },
    ));
    add('crystal_main', place(shard(1, 0.17), [0, 0.12, 0]), gem);
    const count = detail === 'high' ? 5 : 3;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rng() * 0.6;
      const h = 0.45 + rng() * 0.3;
      const tilt = 0.35 + rng() * 0.35;
      add(`crystal_side_${i}`, place(shard(h, 0.09 + rng() * 0.05), [Math.sin(a) * 0.12, 0.1, Math.cos(a) * 0.12], [Math.cos(a) * tilt, 0, -Math.sin(a) * tilt]), gem);
    }
    const base = flatShade(recomputeSmoothNormals(displace(icosphere(0.32, detail === 'high' ? 2 : 1), (p) => 0.05 * fbm(plan.seed, [p[0] * 6, p[1] * 6, p[2] * 6]))));
    add('crystal_base', place(base, [0, 0.08, 0], [0, 0, 0], [1, 0.38, 1]), stone);
    break;
  }
  case 'tree': {
    const bark = mat('bark', { baseColor: '#6b4a2e', metallic: 0, roughness: 0.9 });
    const leaves = mat('leaves', { baseColor: c, metallic: 0, roughness: 0.8, ...(plan.glow ? { emissive: c, emissiveStrength: 0.3 } : {}) });
    const pine = plan.variant === 'pine';
    add('trunk', facet(cylinder(0.12, 0.08, pine ? 0.5 : 0.75, seg(10))), bark);
    if (pine) {
      const tiers = detail === 'high' ? 4 : 3;
      for (let i = 0; i < tiers; i++) {
        const r = 0.55 - i * 0.11;
        add(`foliage_${i}`, facet(place(cylinder(r, 0, 0.5, seg(12)), [0, 0.35 + i * 0.27, 0], [0, rng() * Math.PI, 0])), leaves);
      }
    } else {
      const blobs = detail === 'high' ? 5 : 3;
      for (let i = 0; i < blobs; i++) {
        const a = (i / blobs) * Math.PI * 2;
        const off: Vec3 = i === 0 ? [0, 1.05, 0] : [Math.sin(a) * 0.28, 0.85 + rng() * 0.2, Math.cos(a) * 0.28];
        const r = i === 0 ? 0.42 : 0.3 + rng() * 0.08;
        const blob = flatShade(recomputeSmoothNormals(displace(icosphere(r, detail === 'high' ? 2 : 1), (p) => r * 0.12 * fbm(plan.seed + i, [p[0] * 5, p[1] * 5, p[2] * 5]))));
        add(`foliage_${i}`, place(blob, off), leaves);
      }
    }
    break;
  }
  case 'rock': {
    const stone = mat('stone', { baseColor: plan.colorFromPrompt ? c : '#8a857c', metallic: 0, roughness: 0.95 });
    const moss = mat('moss', { baseColor: '#4f7a3a', metallic: 0, roughness: 0.9 });
    const rock = recomputeSmoothNormals(displace(icosphere(0.5, detail === 'high' ? 3 : 2), (p) => 0.14 * fbm(plan.seed, [p[0] * 3 + 7, p[1] * 3, p[2] * 3], 4)));
    add('rock_main', flatShade(place(rock, [0, 0, 0], [0, rng() * Math.PI, 0], [1.15, 0.72, 0.95])), stone);
    const small = recomputeSmoothNormals(displace(icosphere(0.22, detail === 'high' ? 2 : 1), (p) => 0.06 * fbm(plan.seed + 9, [p[0] * 5, p[1] * 5, p[2] * 5])));
    add('rock_small', flatShade(place(small, [0.5, -0.22, 0.25], [0, 0, 0], [1, 0.75, 1])), stone);
    if (!plan.colorFromPrompt) add('moss_cap', flatShade(place(sphere(0.32, seg(10), seg(5), 0.25), [-0.05, 0.33, 0.02])), moss);
    break;
  }
  case 'chest': {
    const wood = mat('wood', { baseColor: c, metallic: 0, roughness: 0.75 });
    const metal = mat('metal_trim', { baseColor: '#d9b04a', metallic: 1, roughness: 0.35 });
    add('body', box(1, 0.55, 0.62), wood);
    const lid = place(lathe([{ r: 0.31, y: -0.5 }, { r: 0.31, y: 0.5 }], { segments: seg(10), mode: 'segmented', thetaStart: 0, thetaLength: Math.PI }), [0, 0.275, 0], [0, 0, Math.PI / 2]);
    add('lid', lid, wood);
    for (const x of [-0.38, 0.38]) {
      add(`band_${x > 0 ? 'r' : 'l'}`, place(box(0.07, 0.57, 0.64), [x, 0, 0]), metal);
      add(`band_lid_${x > 0 ? 'r' : 'l'}`, place(lathe([{ r: 0.325, y: -0.035 }, { r: 0.325, y: 0.035 }], { segments: seg(10), mode: 'segmented', thetaStart: 0, thetaLength: Math.PI }), [x, 0.275, 0], [0, 0, Math.PI / 2]), metal);
    }
    add('lock', place(box(0.12, 0.16, 0.05), [0, 0.2, 0.33]), metal);
    // shift so the bottom sits at y=0 is handled by the builder
    break;
  }
  case 'coin': {
    const gold = mat('coin_metal', { baseColor: c, metallic: 1, roughness: 0.28, ...(plan.glow ? { emissive: c, emissiveStrength: 0.25 } : {}) });
    const r = 0.5;
    const face = lathe([{ r: 0, y: 0.06 }, { r: r * 0.78, y: 0.06 }, { r: r * 0.84, y: 0.08 }, { r, y: 0.08 }, { r, y: -0.08 }, { r: r * 0.84, y: -0.08 }, { r: r * 0.78, y: -0.06 }, { r: 0, y: -0.06 }].reverse(), { segments: seg(32), mode: 'segmented', caps: false });
    add('coin_body', place(face, [0, r, 0], [Math.PI / 2, 0, 0]), gold);
    const star = flatShade(lathe([{ r: 0, y: 0 }, { r: r * 0.42, y: 0.0 }, { r: 0, y: 0.05 }], { segments: 5, mode: 'segmented', caps: true }));
    add('emblem_front', place(star, [0, r, 0.058], [Math.PI / 2, 0, 0]), gold);
    add('emblem_back', place(star, [0, r, -0.058], [-Math.PI / 2, 0, 0]), gold);
    break;
  }
  case 'tower': {
    const stone = mat('tower_stone', { baseColor: plan.colorFromPrompt ? mixHex(c, '#9a948a', 0.5) : '#9a948a', metallic: 0, roughness: 0.9 });
    const roof = mat('roof', { baseColor: plan.colorFromPrompt ? c : '#8a3a32', metallic: 0, roughness: 0.7 });
    const wood = mat('door_wood', { baseColor: '#5a3c22', metallic: 0, roughness: 0.8 });
    add('tower_base', facet(cylinder(0.62, 0.55, 0.35, seg(16))), stone);
    add('tower_shaft', facet(place(cylinder(0.5, 0.44, 2.2, seg(16)), [0, 0.35, 0])), stone);
    add('tower_ledge', facet(place(cylinder(0.6, 0.6, 0.18, seg(16)), [0, 2.55, 0])), stone);
    const merlons = detail === 'high' ? 10 : 6;
    for (let i = 0; i < merlons; i++) {
      const a = (i / merlons) * Math.PI * 2;
      add(`merlon_${i}`, place(box(0.16, 0.2, 0.12), [Math.sin(a) * 0.53, 2.83, Math.cos(a) * 0.53], [0, a, 0]), stone);
    }
    add('tower_roof', facet(place(cylinder(0.5, 0, 0.9, seg(16)), [0, 2.73, 0])), roof);
    add('door', place(box(0.26, 0.42, 0.06), [0, 0.42, 0.52]), wood);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      add(`window_${i}`, place(box(0.1, 0.22, 0.06), [Math.sin(a) * 0.47, 1.4 + i * 0.3, Math.cos(a) * 0.47], [0, a, 0]), wood);
    }
    break;
  }
  case 'robot': {
    const shell = mat('robot_shell', { baseColor: c, metallic: 0.8, roughness: 0.35 });
    const joint = mat('robot_joint', { baseColor: '#3a3d44', metallic: 0.9, roughness: 0.45 });
    const glow = mat('robot_glow', { baseColor: '#7ff3ff', metallic: 0, roughness: 0.2, emissive: plan.glow || plan.sciFi ? '#3fdcff' : '#7ff3ff', emissiveStrength: 1 });
    add('torso', place(box(0.46, 0.5, 0.28), [0, 1.0, 0]), shell);
    add('pelvis', place(box(0.36, 0.14, 0.24), [0, 0.69, 0]), joint);
    add('chest_light', place(box(0.14, 0.08, 0.02), [0, 1.08, 0.145]), glow);
    add('neck', place(cylinder(0.05, 0.05, 0.08, seg(10)), [0, 1.25, 0]), joint);
    add('head', place(box(0.3, 0.24, 0.26), [0, 1.45, 0]), shell);
    for (const x of [-0.07, 0.07]) add(`eye_${x > 0 ? 'r' : 'l'}`, place(sphere(0.035, seg(12), seg(6)), [x, 1.47, 0.13]), glow);
    add('antenna', place(cylinder(0.012, 0.012, 0.14, seg(6)), [0, 1.57, 0]), joint);
    add('antenna_tip', place(sphere(0.03, seg(10), seg(5)), [0, 1.73, 0]), glow);
    for (const s of [-1, 1]) {
      add(`shoulder_${s}`, place(sphere(0.07, seg(12), seg(6)), [s * 0.3, 1.2, 0]), joint);
      add(`arm_${s}`, place(cylinder(0.05, 0.045, 0.42, seg(10)), [s * 0.31, 0.78, 0]), shell);
      add(`hand_${s}`, place(box(0.09, 0.09, 0.09), [s * 0.31, 0.72, 0]), joint);
      add(`leg_${s}`, place(cylinder(0.07, 0.06, 0.58, seg(10)), [s * 0.11, 0.06, 0]), shell);
      add(`foot_${s}`, place(box(0.14, 0.06, 0.22), [s * 0.11, 0.03, 0.03]), joint);
    }
    break;
  }
  case 'planet': {
    const surface = mat('planet_surface', { baseColor: c, metallic: 0, roughness: 0.85 });
    const ringMat = mat('planet_ring', { baseColor: mixHex(c, '#ecebe6', 0.55), metallic: 0.1, roughness: 0.6 });
    const moonMat = mat('moon', { baseColor: '#b9b6ae', metallic: 0, roughness: 0.95 });
    const body = recomputeSmoothNormals(displace(icosphere(0.5, detail === 'high' ? 4 : 2), (p) => 0.018 * fbm(plan.seed, [p[0] * 4, p[1] * 4, p[2] * 4], 4)));
    add('planet_body', place(plan.lowPoly ? flatShade(body) : body, [0, 0.62, 0]), surface);
    const ringProfile = [{ r: 0.64, y: -0.012 }, { r: 0.98, y: -0.012 }, { r: 0.98, y: 0.012 }, { r: 0.64, y: 0.012 }, { r: 0.64, y: -0.012 }];
    add('planet_ring', place(lathe(ringProfile, { segments: seg(64), mode: 'segmented', caps: false }), [0, 0.62, 0], [0.42, 0, 0.18]), ringMat);
    add('moon', flatShade(place(icosphere(0.09, detail === 'high' ? 2 : 1), [0.95, 1.05, 0.2])), moonMat);
    break;
  }
  case 'crate': {
    const plank = mat('crate_plank', { baseColor: c, metallic: 0, roughness: 0.82 });
    const frame = mat('crate_frame', { baseColor: mixHex(c, '#3a2614', 0.45), metallic: 0, roughness: 0.85 });
    add('crate_core', box(0.92, 0.92, 0.92), plank);
    const e = 1, t = 0.1;
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) {
        add(`edge_y_${a}_${b}`, place(box(t, e, t), [a * (e - t) / 2, 0, b * (e - t) / 2]), frame);
        add(`edge_x_${a}_${b}`, place(box(e, t, t), [0, a * (e - t) / 2, b * (e - t) / 2]), frame);
        add(`edge_z_${a}_${b}`, place(box(t, t, e), [a * (e - t) / 2, b * (e - t) / 2, 0]), frame);
      }
    }
    add('brace_front', place(box(0.08, 1.2, 0.04), [0, 0, 0.47], [0, 0, Math.PI / 4]), frame);
    add('brace_back', place(box(0.08, 1.2, 0.04), [0, 0, -0.47], [0, 0, -Math.PI / 4]), frame);
    break;
  }
  case 'barrel': {
    const wood = mat('barrel_wood', { baseColor: c, metallic: 0, roughness: 0.78 });
    const hoop = mat('barrel_hoop', { baseColor: '#4a4d52', metallic: 1, roughness: 0.4 });
    const prof = [] as Array<{ r: number; y: number }>;
    const steps = seg(8);
    for (let i = 0; i <= steps; i++) {
      const y = i / steps;
      prof.push({ r: 0.32 + 0.07 * Math.sin(Math.PI * y), y: y * 1.0 });
    }
    add('barrel_body', facet(lathe(prof, { segments: seg(16), mode: 'smooth' })), wood);
    for (const y of [0.12, 0.88]) add(`hoop_${y}`, place(torus(0.32 + 0.07 * Math.sin(Math.PI * y), 0.018, seg(6), seg(24)), [0, y, 0]), hoop);
    break;
  }
  case 'sword': {
    const steel = mat('blade_steel', { baseColor: plan.colorFromPrompt ? c : '#c9ced6', metallic: 1, roughness: 0.22, ...(plan.glow ? { emissive: plan.colorFromPrompt ? c : '#7fd3ff', emissiveStrength: 0.5 } : {}) });
    const guardM = mat('guard', { baseColor: '#d9b04a', metallic: 1, roughness: 0.35 });
    const grip = mat('grip', { baseColor: '#3a2414', metallic: 0, roughness: 0.7 });
    const blade = flatShade(lathe([{ r: 0.045, y: 0 }, { r: 0.04, y: 0.62 }, { r: 0, y: 0.72 }], { segments: 4, mode: 'segmented', thetaStart: Math.PI / 4 }));
    add('blade', place(blade, [0, 0.27, 0], [0, 0, 0], [1, 1, 0.22]), steel);
    add('guard', place(box(0.26, 0.04, 0.05), [0, 0.25, 0]), guardM);
    add('grip', place(cylinder(0.022, 0.022, 0.19, seg(10)), [0, 0.06, 0]), grip);
    add('pommel', place(sphere(0.035, seg(12), seg(6)), [0, 0.05, 0]), guardM);
    break;
  }
  case 'house': {
    const wall = mat('house_wall', { baseColor: plan.colorFromPrompt ? mixHex(c, '#ecebe6', 0.35) : '#e2d3b8', metallic: 0, roughness: 0.9 });
    const roofM = mat('house_roof', { baseColor: plan.colorFromPrompt ? c : '#8a3a32', metallic: 0, roughness: 0.7 });
    const wood = mat('house_wood', { baseColor: '#5a3c22', metallic: 0, roughness: 0.8 });
    const glass = mat('window_glass', { baseColor: '#9fd0ff', metallic: 0.2, roughness: 0.1, emissive: '#ffd27a', emissiveStrength: plan.glow ? 0.8 : 0.2 });
    add('walls', place(box(1.6, 1, 1.2), [0, 0.5, 0]), wall);
    const roofPrism = flatShade(lathe([{ r: 1.05, y: 0 }, { r: 0, y: 0.65 }], { segments: 4, mode: 'segmented', thetaStart: Math.PI / 4 }));
    add('roof', place(roofPrism, [0, 1, 0], [0, 0, 0], [1.25, 1, 0.95]), roofM);
    add('door', place(box(0.3, 0.55, 0.05), [0, 0.275, 0.61]), wood);
    for (const x of [-0.5, 0.5]) add(`window_${x}`, place(box(0.28, 0.26, 0.04), [x, 0.6, 0.61]), glass);
    add('chimney', place(box(0.18, 0.5, 0.18), [0.45, 1.35, -0.2]), wall);
    break;
  }
  case 'mushroom': {
    const stem = mat('mushroom_stem', { baseColor: '#efe6d2', metallic: 0, roughness: 0.85 });
    const cap = mat('mushroom_cap', { baseColor: c, metallic: 0, roughness: 0.6, ...(plan.glow ? { emissive: c, emissiveStrength: 0.4 } : {}) });
    const spot = mat('mushroom_spots', { baseColor: '#f6f3ea', metallic: 0, roughness: 0.7 });
    add('stem', lathe([{ r: 0.12, y: 0 }, { r: 0.1, y: 0.25 }, { r: 0.08, y: 0.5 }], { segments: seg(14), mode: 'smooth' }), stem);
    const capProfile = [{ r: 0.12, y: 0.45 }, { r: 0.38, y: 0.5 }, { r: 0.4, y: 0.56 }, { r: 0.33, y: 0.7 }, { r: 0.18, y: 0.8 }, { r: 0, y: 0.83 }];
    add('cap', facet(lathe(capProfile, { segments: seg(18), mode: 'smooth', caps: false })), cap);
    const spots = detail === 'high' ? 7 : 4;
    for (let i = 0; i < spots; i++) {
      const a = (i / spots) * Math.PI * 2 + rng();
      add(`spot_${i}`, place(sphere(0.045, seg(8), seg(4), 0.4), [Math.sin(a) * 0.26, 0.715, Math.cos(a) * 0.26], [Math.cos(a) * 0.7, 0, -Math.sin(a) * 0.7]), spot);
    }
    break;
  }
  default: {
    // artifact: a floating gem on a stepped pedestal, coloured by the prompt
    const stone = mat('pedestal', { baseColor: '#7a756c', metallic: 0, roughness: 0.9 });
    const gem = mat('artifact_core', { baseColor: c, metallic: 0.3, roughness: 0.2, emissive: c, emissiveStrength: 0.5 });
    const trim = mat('artifact_trim', { baseColor: '#d9b04a', metallic: 1, roughness: 0.3 });
    add('pedestal_base', facet(cylinder(0.42, 0.38, 0.15, seg(8))), stone);
    add('pedestal_column', facet(place(cylinder(0.22, 0.2, 0.55, seg(8)), [0, 0.15, 0])), stone);
    add('pedestal_top', facet(place(cylinder(0.3, 0.32, 0.1, seg(8)), [0, 0.7, 0])), stone);
    add('core', flatShade(place(icosphere(0.2, detail === 'high' ? 1 : 0), [0, 1.08, 0], [rng(), rng(), 0])), gem);
    add('halo', place(torus(0.3, 0.018, seg(6), seg(32)), [0, 1.08, 0], [Math.PI / 2.4, 0, 0]), trim);
    break;
  }
  }
  return { parts: parts.map((p) => ({ ...p, mesh: orientToNormals(p.mesh) })), materials };
}
