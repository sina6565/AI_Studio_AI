/**
 * SINA AI STUDIO - parametric primitives for procedural assets.
 *
 * Original SINA code. Every builder returns an indexed mesh, centred as
 * documented, with outward-facing counter-clockwise triangles and unit normals.
 */
import { MeshData, Vec3, emptyMesh, v3, vertexCount } from './mesh';

/** Axis-aligned box centred on the origin. */
export function box(width: number, height: number, depth: number): MeshData {
  const hx = width / 2, hy = height / 2, hz = depth / 2;
  const faces: Array<{ n: Vec3; u: Vec3; v: Vec3 }> = [
    { n: [1, 0, 0], u: [0, 0, -hz], v: [0, hy, 0] },
    { n: [-1, 0, 0], u: [0, 0, hz], v: [0, hy, 0] },
    { n: [0, 1, 0], u: [hx, 0, 0], v: [0, 0, -hz] },
    { n: [0, -1, 0], u: [hx, 0, 0], v: [0, 0, hz] },
    { n: [0, 0, 1], u: [hx, 0, 0], v: [0, hy, 0] },
    { n: [0, 0, -1], u: [-hx, 0, 0], v: [0, hy, 0] },
  ];
  const mesh = emptyMesh();
  for (const face of faces) {
    const extent = Math.abs(face.n[0]) * hx + Math.abs(face.n[1]) * hy + Math.abs(face.n[2]) * hz;
    const c = v3.scale(face.n, extent);
    const corners: Array<[Vec3, number, number]> = [
      [v3.sub(v3.sub(c, face.u), face.v), 0, 1],
      [v3.sub(v3.add(c, face.u), face.v), 1, 1],
      [v3.add(v3.add(c, face.u), face.v), 1, 0],
      [v3.add(v3.sub(c, face.u), face.v), 0, 0],
    ];
    const base = vertexCount(mesh);
    for (const [p, s, t] of corners) {
      mesh.positions.push(p[0], p[1], p[2]);
      mesh.normals.push(face.n[0], face.n[1], face.n[2]);
      mesh.uvs.push(s, t);
    }
    mesh.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return mesh;
}

export interface ProfilePoint { r: number; y: number }

export interface LatheOptions {
  segments: number;
  /** smooth: normals blend across profile points; segmented: hard edge at every profile point. */
  mode?: 'smooth' | 'segmented';
  caps?: boolean;
  thetaStart?: number;
  thetaLength?: number;
}

/**
 * Surface of revolution around +Y. Point (r, y) at angle t sits at
 * (r sin t, y, r cos t). Profile runs bottom to top.
 */
export function lathe(profile: ProfilePoint[], options: LatheOptions): MeshData {
  const segments = Math.max(3, Math.floor(options.segments));
  const mode = options.mode || 'segmented';
  const t0 = options.thetaStart ?? 0;
  const tl = options.thetaLength ?? Math.PI * 2;
  const mesh = emptyMesh();
  if (profile.length < 2) return mesh;

  const lengths = [0];
  for (let j = 1; j < profile.length; j++) {
    lengths.push(lengths[j - 1] + Math.hypot(profile[j].r - profile[j - 1].r, profile[j].y - profile[j - 1].y));
  }
  const total = lengths[lengths.length - 1] || 1;
  const segNormal = (a: ProfilePoint, b: ProfilePoint): [number, number] => {
    const dr = b.r - a.r, dy = b.y - a.y;
    const l = Math.hypot(dr, dy) || 1;
    return [dy / l, -dr / l];
  };

  const ring = (p: ProfilePoint, nr: number, ny: number, v: number): number => {
    const start = vertexCount(mesh);
    for (let i = 0; i <= segments; i++) {
      const t = t0 + (tl * i) / segments;
      const s = Math.sin(t), c = Math.cos(t);
      mesh.positions.push(p.r * s, p.y, p.r * c);
      const n = v3.norm([nr * s, ny, nr * c]);
      mesh.normals.push(n[0], n[1], n[2]);
      mesh.uvs.push(i / segments, 1 - v);
    }
    return start;
  };
  const band = (lo: number, hi: number, rLo: number, rHi: number) => {
    for (let i = 0; i < segments; i++) {
      const a = lo + i, b = lo + i + 1, c = hi + i + 1, d = hi + i;
      if (rLo > 1e-9) mesh.indices.push(a, b, c);
      if (rHi > 1e-9) mesh.indices.push(a, c, d);
    }
  };

  if (mode === 'smooth') {
    const starts: number[] = [];
    for (let j = 0; j < profile.length; j++) {
      const prev = profile[Math.max(0, j - 1)], next = profile[Math.min(profile.length - 1, j + 1)];
      const n = segNormal(prev, next);
      starts.push(ring(profile[j], n[0], n[1], lengths[j] / total));
    }
    for (let j = 0; j < profile.length - 1; j++) band(starts[j], starts[j + 1], profile[j].r, profile[j + 1].r);
  } else {
    for (let j = 0; j < profile.length - 1; j++) {
      const n = segNormal(profile[j], profile[j + 1]);
      const lo = ring(profile[j], n[0], n[1], lengths[j] / total);
      const hi = ring(profile[j + 1], n[0], n[1], lengths[j + 1] / total);
      band(lo, hi, profile[j].r, profile[j + 1].r);
    }
  }

  if (options.caps !== false) {
    const cap = (p: ProfilePoint, up: boolean) => {
      if (p.r <= 1e-9) return;
      const ny = up ? 1 : -1;
      const center = vertexCount(mesh);
      mesh.positions.push(0, p.y, 0);
      mesh.normals.push(0, ny, 0);
      mesh.uvs.push(0.5, 0.5);
      const start = vertexCount(mesh);
      for (let i = 0; i <= segments; i++) {
        const t = t0 + (tl * i) / segments;
        mesh.positions.push(p.r * Math.sin(t), p.y, p.r * Math.cos(t));
        mesh.normals.push(0, ny, 0);
        mesh.uvs.push(0.5 + 0.5 * Math.sin(t), 0.5 + 0.5 * Math.cos(t));
      }
      for (let i = 0; i < segments; i++) {
        if (up) mesh.indices.push(center, start + i, start + i + 1);
        else mesh.indices.push(center, start + i + 1, start + i);
      }
    };
    cap(profile[0], false);
    cap(profile[profile.length - 1], true);
  }
  return mesh;
}

/** Cylinder from y=0 to y=height. Set radiusTop to 0 for a cone. */
export function cylinder(radiusBottom: number, radiusTop: number, height: number, segments: number): MeshData {
  return lathe([{ r: radiusBottom, y: 0 }, { r: radiusTop, y: height }], { segments, mode: 'segmented' });
}

/** UV sphere centred on the origin. */
export function sphere(radius: number, segments: number, rings: number, squashY = 1): MeshData {
  const profile: ProfilePoint[] = [];
  const n = Math.max(2, Math.floor(rings));
  for (let j = 0; j <= n; j++) {
    const phi = -Math.PI / 2 + (Math.PI * j) / n;
    profile.push({ r: j === 0 || j === n ? 0 : radius * Math.cos(phi), y: radius * Math.sin(phi) * squashY });
  }
  return lathe(profile, { segments, mode: 'smooth', caps: false });
}

/** Ring torus around +Y centred on the origin. */
export function torus(majorRadius: number, minorRadius: number, radialSegments: number, tubularSegments: number): MeshData {
  const mesh = emptyMesh();
  const rs = Math.max(3, Math.floor(radialSegments)), ts = Math.max(3, Math.floor(tubularSegments));
  for (let j = 0; j <= rs; j++) {
    const v = (j / rs) * Math.PI * 2;
    for (let i = 0; i <= ts; i++) {
      const u = (i / ts) * Math.PI * 2;
      const cx = majorRadius * Math.sin(u), cz = majorRadius * Math.cos(u);
      const nx = Math.cos(v) * Math.sin(u), ny = Math.sin(v), nz = Math.cos(v) * Math.cos(u);
      mesh.positions.push(cx + minorRadius * nx, minorRadius * ny, cz + minorRadius * nz);
      mesh.normals.push(nx, ny, nz);
      mesh.uvs.push(i / ts, j / rs);
    }
  }
  for (let j = 0; j < rs; j++) {
    for (let i = 0; i < ts; i++) {
      const a = j * (ts + 1) + i, b = a + 1, c = a + ts + 2, d = a + ts + 1;
      mesh.indices.push(a, b, c, a, c, d);
    }
  }
  return orientToNormals(mesh);
}

/** Icosphere with `detail` subdivisions, centred on the origin. */
export function icosphere(radius: number, detail: number): MeshData {
  const t = (1 + Math.sqrt(5)) / 2;
  let verts: Vec3[] = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
    [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map((p) => v3.norm(p as Vec3));
  let faces: number[][] = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  for (let d = 0; d < Math.max(0, Math.floor(detail)); d++) {
    const cache = new Map<string, number>();
    const mid = (a: number, b: number): number => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      const hit = cache.get(key);
      if (hit !== undefined) return hit;
      verts.push(v3.norm(v3.scale(v3.add(verts[a], verts[b]), 0.5)));
      cache.set(key, verts.length - 1);
      return verts.length - 1;
    };
    const next: number[][] = [];
    for (const [a, b, c] of faces) {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    faces = next;
    verts = verts.slice();
  }
  const mesh = emptyMesh();
  for (const p of verts) {
    mesh.positions.push(p[0] * radius, p[1] * radius, p[2] * radius);
    mesh.normals.push(p[0], p[1], p[2]);
    mesh.uvs.push(0.5 + Math.atan2(p[0], p[2]) / (2 * Math.PI), 0.5 - Math.asin(Math.max(-1, Math.min(1, p[1]))) / Math.PI);
  }
  for (const f of faces) mesh.indices.push(f[0], f[1], f[2]);
  return orientToNormals(mesh);
}

/**
 * Safety net used by every curved builder: flips any triangle whose winding
 * disagrees with the normals stored on its vertices.
 */
export function orientToNormals(mesh: MeshData): MeshData {
  const idx = mesh.indices.slice();
  const P = (i: number): Vec3 => [mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]];
  const N = (i: number): Vec3 => [mesh.normals[i * 3], mesh.normals[i * 3 + 1], mesh.normals[i * 3 + 2]];
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const fn = v3.cross(v3.sub(P(b), P(a)), v3.sub(P(c), P(a)));
    const vn = v3.add(v3.add(N(a), N(b)), N(c));
    if (v3.dot(fn, vn) < 0) {
      idx[t + 1] = c;
      idx[t + 2] = b;
    }
  }
  return { ...mesh, indices: idx };
}

/** Moves every vertex along its normal by f(position); normals are recomputed by the caller. */
export function displace(mesh: MeshData, f: (p: Vec3) => number): MeshData {
  const positions = mesh.positions.slice();
  for (let i = 0; i < positions.length; i += 3) {
    const p: Vec3 = [positions[i], positions[i + 1], positions[i + 2]];
    const d = f(p);
    positions[i] += mesh.normals[i] * d;
    positions[i + 1] += mesh.normals[i + 1] * d;
    positions[i + 2] += mesh.normals[i + 2] * d;
  }
  return { ...mesh, positions };
}
