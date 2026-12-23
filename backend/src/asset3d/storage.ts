/**
 * SINA AI STUDIO - on-disk storage and signed download links for GLB assets.
 *
 * Files live under ASSET3D_STORAGE_DIR (default <STORAGE_PATH>/assets3d), one
 * folder per job: <root>/<jobId>/model.glb and model_lod1.glb. Procedural assets
 * are deterministic, so a wiped disk is repaired by rebuilding from the stored
 * plan (see routes). Original SINA code.
 */
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import config from '../config';

export const ASSET3D_DOWNLOAD_TTL_SECONDS = 3600;
const AUDIENCE = 'asset3d-download';
const JOB_ID = /^[A-Za-z0-9-]{1,64}$/;
const FILES = { model: 'model.glb', lod1: 'model_lod1.glb' } as const;
export type Asset3DFile = keyof typeof FILES;

export function asset3dStorageRoot(): string {
  return path.resolve(process.env.ASSET3D_STORAGE_DIR || path.join(config.storage.path || '/tmp/ai-platform-storage', 'assets3d'));
}

export function isValidAssetJobId(jobId: string): boolean {
  return JOB_ID.test(jobId);
}

function filePath(jobId: string, file: Asset3DFile): string {
  if (!isValidAssetJobId(jobId)) throw new Error('Invalid asset job id');
  const root = asset3dStorageRoot();
  const resolved = path.resolve(root, jobId, FILES[file]);
  if (!resolved.startsWith(root + path.sep)) throw new Error('Asset path escapes the storage root');
  return resolved;
}

export function saveAssetFile(jobId: string, file: Asset3DFile, glb: Buffer): string {
  const target = filePath(jobId, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, glb);
  fs.renameSync(tmp, target);
  return target;
}

export function readAssetFile(jobId: string, file: Asset3DFile): Buffer | null {
  const target = filePath(jobId, file);
  return fs.existsSync(target) ? fs.readFileSync(target) : null;
}

export function assetApiBase(): string {
  return `${config.apiPrefix}/${config.apiVersion}/assets3d`;
}

export function assetDownloadPath(jobId: string, file: Asset3DFile = 'model'): string {
  return `${assetApiBase()}/${jobId}/${FILES[file]}`;
}

export function fileNameFor(file: Asset3DFile): string {
  return FILES[file];
}

export function signAssetDownloadToken(jobId: string, userId: string, ttlSeconds = ASSET3D_DOWNLOAD_TTL_SECONDS): string {
  return jwt.sign({ jobId, sub: userId }, config.jwt.secret, { audience: AUDIENCE, expiresIn: ttlSeconds });
}

export function verifyAssetDownloadToken(token: string, jobId: string): boolean {
  try {
    const decoded = jwt.verify(token, config.jwt.secret, { audience: AUDIENCE, algorithms: ['HS256'] }) as jwt.JwtPayload;
    return decoded.jobId === jobId;
  } catch {
    return false;
  }
}
