import fs from 'fs';
import path from 'path';
import { Router, Request, Response, NextFunction } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { Job } from '../../database/models';
import { AppError } from '../../types/errors';
import { JobType } from '../../types';
import logger from '../../utils/logger';
import { getEngineLayer } from '../../engine';
import { createZip } from '../../website/v2/zip';
import { GAME_PREVIEW_TTL_SECONDS, gamePreviewBasePath, signGamePreviewToken, verifyGamePreviewToken } from '../../game/godot/artifacts';
import { GODOT_GAME_ENGINE, GodotGameBuilder } from '../../game/godot/GodotGameBuilder';
import { SHARED_ENGINE_FILES, SHARED_RUNNER_WEB_FILES } from '../../engine/adapters/godot/webPage';
import { publicGenreList } from '../../game/godot/genres/registry';
import { assertQuotaAvailable, consumeQuota } from '../../monetization/quota';
import { requireEntitlement } from '../../monetization/plans';

/**
 * Godot game artifact routes.
 *
 * - GET /:jobId/preview-url  (auth)  short-lived tokenized URL of the playable web build
 * - GET /preview/:jobId/:token/*     serves index.html + index.pck (per game) and the shared engine files
 * - GET /:jobId/project.zip  (auth)  the Godot 4 project (open it in the Godot editor)
 * - GET /genres                      genres the one-prompt builder can make (EN + FA names, from the genre registry)
 * - GET /:jobId/versions     (auth)  version history of a game (original build + game_edit jobs) with build scores
 */

const router = Router();

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm',
  '.pck': 'application/octet-stream',
};
// Fixed file-name lookups: a request can only ever resolve to one of these constants.
const OWN_FILES: Record<string, string> = { 'index.html': 'index.html', 'index.pck': 'index.pck' };
const SHARED: Record<string, string> = Object.fromEntries(SHARED_ENGINE_FILES.map((name) => [name, name]));
const RUNNER_WEB: Record<string, string> = Object.fromEntries(SHARED_RUNNER_WEB_FILES.map((name) => [name, name]));
const own = (name: string): string | undefined => (Object.prototype.hasOwnProperty.call(OWN_FILES, name) ? OWN_FILES[name] : undefined);
const shared = (name: string): string | undefined => (Object.prototype.hasOwnProperty.call(SHARED, name) ? SHARED[name] : undefined);
const runnerWeb = (name: string): string | undefined => (Object.prototype.hasOwnProperty.call(RUNNER_WEB, name) ? RUNNER_WEB[name] : undefined);

async function loadOwnedGodotJob(jobId: string, userId: string): Promise<any> {
  const job: any = await Job.findById(jobId);
  if (!job) throw new AppError('JOB_NOT_FOUND', 'Job not found', 404);
  if (job.userId !== userId) throw new AppError('FORBIDDEN', 'You do not have access to this job', 403);
  if (job.output?.metadata?.engine !== GODOT_GAME_ENGINE || job.status !== 'completed') {
    throw new AppError('NOT_A_GODOT_GAME', 'This job is not a completed Godot game', 400);
  }
  return job;
}

/** The job's web export dir; rebuilt from stored project files when the disk was wiped. */
async function ensureExport(job: any): Promise<string> {
  const layer = getEngineLayer();
  const jobId = String(job._id || job.id);
  const ws = layer.godot.workspace({ userId: job.userId }, jobId);
  const dir = path.join(ws.exportDir, 'web');
  if (fs.existsSync(path.join(dir, 'index.html')) && fs.existsSync(path.join(dir, 'index.pck'))) return dir;
  if (!layer.godotWebReady) throw new AppError('GAME_ENGINE_UNAVAILABLE', 'This game needs the Godot engine, which is not installed on this server', 503);
  const meta = job.output.metadata;
  logger.info(`[Game API] Rebuilding web export for ${jobId} from stored project files`);
  return new GodotGameBuilder(layer).restoreExport({
    jobId, userId: job.userId, projectFiles: meta.files || {}, title: meta.title || 'SINA Game', subtitle: meta.plan?.tagline || undefined, language: meta.language, genre: meta.plan?.genre,
  });
}

function previewCsp(req: Request): string {
  const origin = `${req.protocol}://${req.get('host')}`;
  // Opaque-origin sandbox: the game can never read the studio's storage or cookies.
  // 'wasm-unsafe-eval' lets the engine compile its WebAssembly; connect-src lets it
  // fetch index.pck / godot.wasm from this server (CORS: see Access-Control-Allow-Origin).
  return [
    "default-src 'none'",
    `script-src 'self' ${origin} 'wasm-unsafe-eval'`,
    `style-src 'self' ${origin} 'unsafe-inline'`,
    "img-src 'self' data: blob:",
    `connect-src 'self' ${origin}`,
    "media-src 'self' blob:",
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "form-action 'none'",
    "base-uri 'none'",
    "frame-ancestors 'self'",
    'sandbox allow-scripts allow-pointer-lock',
  ].join('; ');
}

router.get('/genres', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json({ success: true, data: { genres: publicGenreList(), default: 'auto' } });
});

router.get('/preview/:jobId/:token', (req: Request, res: Response, next: NextFunction) => {
  if (req.path.endsWith('/')) { next(); return; }
  res.redirect(301, `${req.baseUrl}/preview/${encodeURIComponent(req.params.jobId)}/${encodeURIComponent(req.params.token)}/`);
});

router.get('/preview/:jobId/:token/*', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { jobId, token } = req.params;
    if (!/^[A-Za-z0-9-]{1,64}$/.test(jobId) || !verifyGamePreviewToken(token, jobId)) {
      res.status(401).json({ success: false, error: { code: 'PREVIEW_TOKEN_INVALID', message: 'Preview link is invalid or expired' } });
      return;
    }
    const requested = String((req.params as any)[0] || 'index.html') || 'index.html';
    const layer = getEngineLayer();
    let filePath: string;
    const ownName = own(requested);
    const sharedName = shared(requested);
    const runnerName = runnerWeb(requested);
    if (ownName) {
      const job: any = await Job.findById(jobId);
      if (!job || job.output?.metadata?.engine !== GODOT_GAME_ENGINE || job.status !== 'completed') throw new AppError('JOB_NOT_FOUND', 'Game not found', 404);
      filePath = path.join(await ensureExport(job), ownName);
    } else if (sharedName && layer.config.webDir) {
      filePath = path.join(layer.config.webDir, sharedName);
    } else if (runnerName && layer.config.runnerDir) {
      filePath = path.join(layer.config.runnerDir, 'web', runnerName);
    } else {
      throw new AppError('NOT_FOUND', 'File not found', 404);
    }
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) throw new AppError('NOT_FOUND', 'File not found', 404);
    res.removeHeader('X-Frame-Options');
    res.setHeader('Content-Security-Policy', previewCsp(req));
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', ownName ? 'private, max-age=300' : 'private, max-age=86400');
    res.setHeader('Content-Type', MIME[path.extname(filePath)] || 'application/octet-stream');
    fs.createReadStream(filePath).pipe(res);
  } catch (error) { next(error); }
});

router.get('/:jobId/preview-url', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    await loadOwnedGodotJob(req.params.jobId, req.user!.userId);
    const token = signGamePreviewToken(req.params.jobId, req.user!.userId);
    res.json({ success: true, data: { url: `${gamePreviewBasePath(req.params.jobId)}/${token}/`, expiresInSeconds: GAME_PREVIEW_TTL_SECONDS } });
  } catch (error) { next(error); }
});

router.get('/:jobId/project.zip', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const job = await loadOwnedGodotJob(req.params.jobId, req.user!.userId);
    // Plus plans: one game export per project counts against the monthly quota.
    await consumeQuota(req.user!.userId, 'game_exports', 1, `export:game:${req.params.jobId}`, req.user!.role);
    const files: Record<string, string> = job.output.metadata.files || {};
    const slug = String(job.output.metadata.title || 'sina-game').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'sina-game';
    const zip = createZip(Object.entries(files).map(([res, content]) => ({ path: `${slug}/${res.replace(/^res:\/\//, '')}`, content })));
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${slug}-godot-project.zip"`);
    res.send(zip);
  } catch (error) { next(error); }
});

/**
 * Android (APK) export: Plus-only. The gate and the monthly quota are enforced
 * here already; the build itself needs Godot's Android export templates and a
 * signing keystore on the build server, so it answers 501 until those exist.
 */
router.post('/:jobId/export/android', authenticateToken, requireEntitlement('apk_export'), async (req: AuthenticatedRequest, _res, next) => {
  try {
    await loadOwnedGodotJob(req.params.jobId, req.user!.userId);
    await assertQuotaAvailable(req.user!.userId, 'apk_exports', req.user!.role);
    const messages = {
      fa: 'خروجی اندروید (APK) به‌زودی فعال می‌شود؛ سرور ساخت هنوز قالب خروجی اندروید و کلید امضا ندارد.',
      en: 'Android (APK) export is coming soon: the build server does not have the Android export templates and signing key yet.',
    };
    throw new AppError('APK_EXPORT_UNAVAILABLE', messages.en, 501, { messages });
  } catch (error) { next(error); }
});

/** Summary of one version for the studio (no plan internals or project files). */
function versionSummary(job: any, rootJobId: string): Record<string, unknown> {
  const meta = job.output?.metadata || {};
  const id = String(job._id);
  return {
    jobId: id,
    type: job.type,
    status: job.status,
    number: typeof meta.version?.number === 'number' ? meta.version.number : id === rootJobId ? 1 : null,
    parentJobId: meta.version?.parentJobId || job.input?.parentJobId || null,
    prompt: job.type === 'game_edit' ? String(job.input?.prompt || '') : String(job.input?.prompt || meta.prompt || ''),
    title: meta.title || null,
    genre: meta.genre || null,
    edits: meta.version?.edits || job.error?.details?.edits || null,
    buildScore: meta.buildScore || job.error?.details?.buildScore || null,
    soak: meta.soak ? { clean: meta.soak.clean, reason: meta.soak.reason, frames: meta.soak.frames, restarts: meta.soak.restarts } : job.error?.details?.soak ? { clean: false, reason: job.error.details.soak.reason } : null,
    error: job.error ? { code: job.error.code, message: job.error.message } : null,
    createdAt: job.createdAt,
  };
}

router.get('/:jobId/versions', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const jobId = String(req.params.jobId);
    if (!/^[A-Za-z0-9-]{1,64}$/.test(jobId)) throw new AppError('JOB_NOT_FOUND', 'Job not found', 404);
    const userId = String(req.user!.userId);
    const job: any = await Job.findById(jobId);
    if (!job) throw new AppError('JOB_NOT_FOUND', 'Job not found', 404);
    if (job.userId !== userId) throw new AppError('FORBIDDEN', 'You do not have access to this job', 403);
    if (job.type !== 'game_build' && job.type !== 'game_edit') throw new AppError('NOT_A_GODOT_GAME', 'This job is not a game', 400);
    const rootCandidate = (job.type === 'game_edit' ? job.input?.rootJobId : undefined) || job.output?.metadata?.version?.rootJobId || (job.type === 'game_edit' ? job.input?.parentJobId : job._id);
    const rootJobId = String(rootCandidate || job._id);
    if (!/^[A-Za-z0-9-]{1,64}$/.test(rootJobId)) throw new AppError('JOB_NOT_FOUND', 'Job not found', 404);
    // Only validated plain strings reach the query, each behind $eq (no operator injection).
    const jobs: any[] = await Job.find({
      userId: { $eq: userId },
      $or: [{ _id: { $eq: rootJobId } }, { type: { $eq: JobType.GAME_EDIT }, 'input.rootJobId': { $eq: rootJobId } }],
    })
      .sort({ createdAt: 1 }).limit(100).lean();
    res.json({ success: true, data: { rootJobId, versions: jobs.map((j) => versionSummary(j, rootJobId)) } });
  } catch (error) { next(error); }
});

export default router;
