/**
 * SINA AI STUDIO - minimal mesh math for the procedural 3D asset builder.
 *
 * Original SINA code. A MeshData is an indexed triangle list with one normal
 * and one UV per vertex. Triangles wind counter-clockwise when seen from the
 * side their normals point to (glTF front-face convention).
 */

export type Vec3 = [number, number, number];

export interface MeshData {
  positions: number[];
  normals: number[];
  uvs: number[];
  indices: number[];
}

export function emptyMesh(): MeshData {
  return { positions: [], normals: [], uvs: [], indices: [] };
}

export function vertexCount(mesh: MeshData): number {
  return mesh.positions.length / 3;
}

export const v3 = {
  add: (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a: Vec3): number => Math.hypot(a[0], a[1], a[2]),
  norm: (a: Vec3): Vec3 => {
    const l = Math.hypot(a[0], a[1], a[2]);
    return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
  },
};

/** Column-major 4x4 matrix, same layout glTF uses. */
export type Mat4 = number[];

export const mat4 = {
  identity: (): Mat4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  multiply(a: Mat4, b: Mat4): Mat4 {
    const out = new Array<number>(16).fill(0);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
        out[c * 4 + r] = s;
      }
    }
    return out;
  },
  translation: (t: Vec3): Mat4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, t[0], t[1], t[2], 1],
  scaling: (s: Vec3): Mat4 => [s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0, 0, 0, 0, 1],
  /** Euler rotation in radians, applied X then Y then Z. */
  rotation(r: Vec3): Mat4 {
    const [x, y, z] = r;
    const cx = Math.cos(x), sx = Math.sin(x), cy = Math.cos(y), sy = Math.sin(y), cz = Math.cos(z), sz = Math.sin(z);
    const rx: Mat4 = [1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1];
    const ry: Mat4 = [cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1];
    const rz: Mat4 = [cz, sz, 0, 0, -sz, cz, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    return mat4.multiply(rz, mat4.multiply(ry, rx));
  },
  /** translate * rotate * scale */
  compose(t: Vec3 = [0, 0, 0], r: Vec3 = [0, 0, 0], s: Vec3 = [1, 1, 1]): Mat4 {
    return mat4.multiply(mat4.translation(t), mat4.multiply(mat4.rotation(r), mat4.scaling(s)));
  },
  transformPoint(m: Mat4, p: Vec3): Vec3 {
    return [
      m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
      m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
      m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
    ];
  },
  /** Inverse-transpose of the upper 3x3, used to carry normals through non-uniform scale. */
  normalMatrix(m: Mat4): number[] {
    const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
    const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
    const D = -(b * i - c * h), E = a * i - c * g, F = -(a * h - b * g);
    const G = b * f - c * e, H = -(a * f - c * d), I = a * e - b * d;
    const det = a * A + b * B + c * C;
    const inv = Math.abs(det) > 1e-12 ? 1 / det : 0;
    // inverse = adj^T / det; its transpose is the cofactor matrix / det (row-major rows below)
    return [A * inv, B * inv, C * inv, D * inv, E * inv, F * inv, G * inv, H * inv, I * inv];
  },
  determinant3(m: Mat4): number {
    const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
    return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  },
};

/** Returns a new mesh with every vertex transformed by m (normals re-normalised, winding fixed for mirrors). */
export function transformMesh(mesh: MeshData, m: Mat4): MeshData {
  const n = mat4.normalMatrix(m);
  const out: MeshData = { positions: [], normals: [], uvs: mesh.uvs.slice(), indices: mesh.indices.slice() };
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const p = mat4.transformPoint(m, [mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]]);
    out.positions.push(p[0], p[1], p[2]);
    const nx = mesh.normals[i], ny = mesh.normals[i + 1], nz = mesh.normals[i + 2];
    // n holds the inverse-transpose row by row: n' = N * n
    const tn = v3.norm([
      n[0] * nx + n[1] * ny + n[2] * nz,
      n[3] * nx + n[4] * ny + n[5] * nz,
      n[6] * nx + n[7] * ny + n[8] * nz,
    ]);
    out.normals.push(tn[0], tn[1], tn[2]);
  }
  if (mat4.determinant3(m) < 0) {
    for (let i = 0; i < out.indices.length; i += 3) {
      const t = out.indices[i + 1];
      out.indices[i + 1] = out.indices[i + 2];
      out.indices[i + 2] = t;
    }
  }
  return out;
}

export function mergeMeshes(meshes: MeshData[]): MeshData {
  const out = emptyMesh();
  for (const mesh of meshes) {
    const base = vertexCount(out);
    out.positions.push(...mesh.positions);
    out.normals.push(...mesh.normals);
    out.uvs.push(...mesh.uvs);
    for (const index of mesh.indices) out.indices.push(index + base);
  }
  return out;
}

/** Splits every triangle into its own three vertices with the face normal (faceted, low-poly look). */
export function flatShade(mesh: MeshData): MeshData {
  const out = emptyMesh();
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const ids = [mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2]];
    const p = ids.map((id) => [mesh.positions[id * 3], mesh.positions[id * 3 + 1], mesh.positions[id * 3 + 2]] as Vec3);
    const fn = v3.cross(v3.sub(p[1], p[0]), v3.sub(p[2], p[0]));
    if (v3.len(fn) < 1e-14) continue; // drop degenerate slivers
    const nrm = v3.norm(fn);
    const base = vertexCount(out);
    for (let k = 0; k < 3; k++) {
      out.positions.push(p[k][0], p[k][1], p[k][2]);
      out.normals.push(nrm[0], nrm[1], nrm[2]);
      out.uvs.push(mesh.uvs[ids[k] * 2] ?? 0, mesh.uvs[ids[k] * 2 + 1] ?? 0);
    }
    out.indices.push(base, base + 1, base + 2);
  }
  return out;
}

/** Recomputes smooth normals by area-weighted averaging over shared indexed vertices. */
export function recomputeSmoothNormals(mesh: MeshData): MeshData {
  const acc = new Array<number>(mesh.positions.length).fill(0);
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const ids = [mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2]];
    const p = ids.map((id) => [mesh.positions[id * 3], mesh.positions[id * 3 + 1], mesh.positions[id * 3 + 2]] as Vec3);
    const fn = v3.cross(v3.sub(p[1], p[0]), v3.sub(p[2], p[0]));
    for (const id of ids) {
      acc[id * 3] += fn[0];
      acc[id * 3 + 1] += fn[1];
      acc[id * 3 + 2] += fn[2];
    }
  }
  const normals: number[] = [];
  for (let i = 0; i < acc.length; i += 3) {
    const nrm = v3.norm([acc[i], acc[i + 1], acc[i + 2]]);
    normals.push(nrm[0], nrm[1], nrm[2]);
  }
  return { ...mesh, normals };
}

export interface Bounds { min: Vec3; max: Vec3 }

export function meshBounds(mesh: MeshData): Bounds {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const value = mesh.positions[i + k];
      if (value < min[k]) min[k] = value;
      if (value > max[k]) max[k] = value;
    }
  }
  return { min, max };
}
