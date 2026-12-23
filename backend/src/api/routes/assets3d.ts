/**
 * SINA AI STUDIO - 3D asset (GLB) routes, mounted at /api/v1/assets3d.
 *
 * - GET  /capabilities                 (auth)  which providers are on
 * - POST /                             (auth)  queue an asset_3d_generation job -> 202 { jobId }
 * - POST /instant                      (auth)  built-in procedural GLB, returned directly
 * - GET  /:jobId/model.glb             (auth)  download (model_lod1.glb for LOD1)
 * - GET  /:jobId/download-url          (auth)  short-lived tokenized URLs for viewers / game engines
 * - GET  /file/:jobId/:token/:file              tokenized download
 */
import { Router, Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { Job } from '../../database/models';
import orchestrator from '../../orchestrator/Orchestrator';
import { AppError } from '../../types/errors';
import { JobType } from '../../types';
import logger from '../../utils/logger';
import { getAsset3DService } from '../../asset3d/Asset3DService';
import { buildProceduralGlb } from '../../asset3d/proceduralBuilder';
import { ASSET3D_ENGINE, parseAsset3DInput } from '../../asset3d/jobRunner';
import { randomUUID } from 'crypto';
import { beforeJobCreate, refundJob } from '../../monetization/jobBilling';
import {
  ASSET3D_DOWNLOAD_TTL_SECONDS, Asset3DFile, assetApiBase, fileNameFor, isValidAssetJobId,
  readAssetFile, saveAssetFile, signAssetDownloadToken, verifyAssetDownloadToken,
} from '../../asset3d/storage';

const router = Router();

// Route-level limit on top of the global /api limiter: GLB building and file reads are CPU/disk work.
const assetLimiter = rateLimit({ windowMs: 60_000, max: Number(process.env.ASSET3D_RATE_LIMIT_PER_MINUTE || 60), standardHeaders: true, legacyHeaders: false });
router.use(assetLimiter);

const FILE_BY_NAME: Record<string, Asset3DFile> = { 'model.glb': 'model', 'model_lod1.glb': 'lod1' };
const fileFromName = (name: string): Asset3DFile | undefined => (Object.prototype.hasOwnProperty.call(FILE_BY_NAME, name) ? FILE_BY_NAME[name] : undefined);

async function loadAssetJob(jobId: string): Promise<any> {
  if (!isValidAssetJobId(jobId)) throw new AppError('JOB_NOT_FOUND', 'Job not found', 404);
  const job: any = await Job.findById(jobId);
  if (!job || job.output?.metadata?.engine !== ASSET3D_ENGINE || job.status !== 'completed') {
    throw new AppError('NOT_A_3D_ASSET', 'This job is not a completed 3D asset', 404);
  }
  return job;
}

/** Reads the stored GLB; rebuilds deterministic procedural assets when the disk was wiped. */
function loadGlb(job: any, file: Asset3DFile): Buffer {
  const jobId = String(job._id || job.id);
  const stored = readAssetFile(jobId, file);
  if (stored) return stored;
  const meta = job.output.metadata;
  if (meta.regenerable && meta.request?.prompt) {
    logger.info(`[Assets3D] Rebuilding procedural GLB for ${jobId} from its stored plan`);
    const built = buildProceduralGlb(meta.request.prompt, { seed: meta.request.seed, heightM: meta.request.heightM, lod: true });
    saveAssetFile(jobId, 'model', built.glb);
    if (built.lod) saveAssetFile(jobId, 'lod1', built.lod.glb);
    const again = file === 'model' ? built.glb : built.lod?.glb;
    if (again) return again;
  }
  throw new AppError('ASSET_FILE_GONE', 'The GLB file is no longer stored on this server', 410);
}

function sendGlb(res: Response, glb: Buffer, file: Asset3DFile, kind: string, cache: string) {
  res.setHeader('Content-Type', 'model/gltf-binary');
  res.setHeader('Content-Length', String(glb.length));
  res.setHeader('Content-Disposition', `attachment; filename="sina-${kind.replace(/[^a-z0-9-]/g, '') || 'asset'}${file === 'lod1' ? '-lod1' : ''}.glb"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', cache);
  res.end(glb);
}

router.get('/file/:jobId/:token/:file', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { jobId, token } = req.params;
    const file = fileFromName(req.params.file);
    if (!file || !isValidAssetJobId(jobId) || !verifyAssetDownloadToken(token, jobId)) {
      res.status(401).json({ success: false, error: { code: 'DOWNLOAD_TOKEN_INVALID', message: 'Download link is invalid or expired' } });
      return;
    }
    const job = await loadAssetJob(jobId);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    sendGlb(res, loadGlb(job, file), file, String(job.output.metadata.plan?.kind || 'asset'), 'private, max-age=300');
  } catch (error) { next(error); }
});

router.use(authenticateToken);

router.get('/capabilities', async (_req: AuthenticatedRequest, res, next) => {
  try { res.json({ success: true, data: await getAsset3DService().capabilities() }); } catch (error) { next(error); }
});

router.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const input = parseAsset3DInput(req.body);
    const job = await orchestrator.createJob({ userId: req.user!.userId, role: req.user!.role, jobType: JobType.ASSET_3D_GENERATION, input });
    res.status(202).json({ success: true, data: job });
  } catch (error) { next(error); }
});

// 3D assets are free with credits (owner rule 2026-12-23, monetization/policy.ts): Plus uses its
// monthly quota, free users pay credits when CREDITS_ENFORCEMENT_ENABLED=true.
router.post('/instant', async (req: AuthenticatedRequest, res, next) => {
  try {
    const input = parseAsset3DInput({ ...req.body, mode: 'procedural' });
    if (input.referenceImage) throw new AppError('INVALID_INPUT', 'The instant route is procedural only; queue a job for image -> 3D', 400);
    const billingId = `asset3d-instant-${randomUUID()}`;
    const billing = await beforeJobCreate({ userId: req.user!.userId, role: req.user!.role, jobType: JobType.ASSET_3D_GENERATION, jobId: billingId, input: { ...input } });
    let built;
    try {
      built = buildProceduralGlb(input.prompt, { seed: input.seed, heightM: input.heightM });
    } catch (error) {
      if (billing.charged) await refundJob(billingId, 'instant_build_failed');
      throw error;
    }
    res.setHeader('X-SINA-Asset-Kind', built.plan.kind);
    res.setHeader('X-SINA-Asset-Triangles', String(built.validation.stats.triangles));
    sendGlb(res, built.glb, 'model', built.plan.kind, 'no-store');
  } catch (error) { next(error); }
});

router.get('/:jobId/download-url', async (req: AuthenticatedRequest, res, next) => {
  try {
    const job = await loadAssetJob(req.params.jobId);
    if (job.userId !== req.user!.userId) throw new AppError('FORBIDDEN', 'You do not have access to this job', 403);
    const token = signAssetDownloadToken(req.params.jobId, req.user!.userId);
    const base = `${assetApiBase()}/file/${req.params.jobId}/${token}`;
    res.json({
      success: true,
      data: {
        url: `${base}/${fileNameFor('model')}`,
        ...(job.output.metadata.lod ? { lodUrl: `${base}/${fileNameFor('lod1')}` } : {}),
        expiresInSeconds: ASSET3D_DOWNLOAD_TTL_SECONDS,
      },
    });
  } catch (error) { next(error); }
});

router.get('/:jobId/:file', async (req: AuthenticatedRequest, res, next) => {
  try {
    const file = fileFromName(req.params.file);
    if (!file) throw new AppError('NOT_FOUND', 'File not found', 404);
    const job = await loadAssetJob(req.params.jobId);
    if (job.userId !== req.user!.userId) throw new AppError('FORBIDDEN', 'You do not have access to this job', 403);
    sendGlb(res, loadGlb(job, file), file, String(job.output.metadata.plan?.kind || 'asset'), 'private, max-age=300');
  } catch (error) { next(error); }
});

export default router;
