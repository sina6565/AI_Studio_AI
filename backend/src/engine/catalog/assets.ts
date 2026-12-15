/**
 * Vetted binary assets that SINA copies into game projects (engine.asset_from_library).
 *
 * Agents can never write binary files themselves; these files ship with the
 * runner (tools/godot-engine-runner/assets/), are pinned by SHA-256 and carry
 * their licence into every project that uses them. Only OFL / MIT / Apache /
 * CC0 assets belong here.
 */
import { LibraryAssetId } from '../types';

export interface LibraryAssetFile {
  /** Path under tools/godot-engine-runner/assets/. */
  source: string;
  /** Where it lands in the project. */
  res: string;
  sha256: string;
  binary: boolean;
}

export interface LibraryAsset {
  id: LibraryAssetId;
  title: string;
  license: string;
  origin: string;
  files: LibraryAssetFile[];
}

export const LIBRARY_ASSETS: Record<LibraryAssetId, LibraryAsset> = {
  font_vazirmatn: {
    id: 'font_vazirmatn',
    title: 'Vazirmatn Bold (Persian/Arabic + Latin font) v33.003',
    license: 'OFL-1.1',
    origin: 'https://github.com/rastikerdar/vazirmatn/releases/tag/v33.003',
    files: [
      { source: 'fonts/Vazirmatn-Bold.ttf', res: 'res://fonts/Vazirmatn-Bold.ttf', sha256: 'f635fdbea28f265de395ba83b4b1570dcf2f58d13c65469e61903b1c2d2ae723', binary: true },
      { source: 'fonts/Vazirmatn-OFL.txt', res: 'res://fonts/Vazirmatn-OFL.txt', sha256: '17e355067c8284f47743a1ee3b1ef7ff684ff0601eda357f9353b10b3016ab31', binary: false },
    ],
  },
};

/** SHA-256 of every vetted binary asset; the low-memory web packer only packs binaries listed here. */
export const LIBRARY_BINARY_SHA256: ReadonlySet<string> = new Set(
  Object.values(LIBRARY_ASSETS).flatMap((asset) => asset.files.filter((f) => f.binary).map((f) => f.sha256)),
);

/** Manifest written into each project so a stored game can be restored (res://sina_assets.json). */
export const ASSET_MANIFEST_RES = 'res://sina_assets.json';
