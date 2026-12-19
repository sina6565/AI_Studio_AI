/**
 * SINA's vetted CC0 3D asset library (models, sky panoramas, PBR textures, sound effects).
 *
 * The files ship with the runner in tools/godot-engine-runner/assets/library3d/ (manifest.json
 * records source page, author, licence, original archive SHA-256 and each file's SHA-256). Only
 * CC0-1.0 assets are allowed. A game references assets by catalog id only: the model / planner can
 * pick an id from this list, never a URL or a path. engine.asset3d_place copies a catalog asset into
 * a fixed SLOT of the project (res://assets3d/<slot>...), which the vetted pro_* templates read with
 * literal paths, and records the choice in res://assets3d/sina_assets3d.json for restores.
 */
import { LIBRARY3D, LIBRARY3D_IDS, Library3dEntry, Library3dId, Library3dKind } from './library3d.generated';

export { LIBRARY3D, LIBRARY3D_IDS };
export type { Library3dEntry, Library3dId, Library3dKind };

export const LIBRARY3D_DIR = 'library3d';
export const LIBRARY3D_MANIFEST_RES = 'res://assets3d/sina_assets3d.json';

/** Project slots and the catalog kind each one accepts. */
export const ASSET3D_SLOTS = {
  sky: 'sky',
  ground: 'texture',
  wall: 'texture',
  hero: 'character',
  pickup: 'pickup',
  obstacle_a: 'obstacle',
  obstacle_b: 'obstacle',
  obstacle_c: 'obstacle',
  prop_a: 'prop',
  prop_b: 'prop',
  prop_c: 'prop',
  prop_d: 'prop',
  block: 'block',
  sfx_pickup: 'sfx',
  sfx_jump: 'sfx',
  sfx_hit: 'sfx',
  sfx_land: 'sfx',
  sfx_win: 'sfx',
  sfx_lose: 'sfx',
} as const satisfies Record<string, Library3dKind>;
export type Asset3dSlot = keyof typeof ASSET3D_SLOTS;
export const ASSET3D_SLOT_NAMES = Object.keys(ASSET3D_SLOTS) as Asset3dSlot[];

/** Every shipped library file's SHA-256: the low-memory web packer packs res://assets3d/ binaries only when listed here. */
export const LIBRARY3D_SHA256: ReadonlySet<string> = new Set(Object.values(LIBRARY3D).flatMap((a) => a.files.map((f) => f.sha256)));

export function idsOfKind(kind: Library3dKind): Library3dId[] {
  return LIBRARY3D_IDS.filter((id) => LIBRARY3D[id].kind === kind);
}

export function isLibrary3dId(value: unknown): value is Library3dId {
  return typeof value === 'string' && (LIBRARY3D_IDS as readonly string[]).includes(value);
}

/** Where each file of `asset` lands when placed in `slot` (fixed names the vetted templates read). */
export function slotFiles(asset: Library3dEntry, slot: Asset3dSlot): Array<{ source: string; res: string; sha256: string; bytes: number }> {
  return asset.files.map((f) => {
    let res: string;
    if (asset.kind === 'texture') {
      const role = f.path.match(/_(albedo|normal|rough)\.jpg$/)?.[1];
      if (!role) throw new Error(`texture file without a role: ${f.path}`);
      res = `res://assets3d/${slot}_${role}.jpg`;
    } else if (asset.kind === 'sky') {
      res = 'res://assets3d/sky.jpg';
    } else if (asset.kind === 'sfx') {
      res = `res://assets3d/${slot}.ogg`;
    } else {
      res = `res://assets3d/${slot}.glb`;
    }
    return { source: `${LIBRARY3D_DIR}/${f.path}`, res, sha256: f.sha256, bytes: f.bytes };
  });
}
