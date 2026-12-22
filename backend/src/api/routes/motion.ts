/**
 * SINA AI STUDIO - Motion graphics routes, mounted at /api/v1/motion.
 * Off by default: every write answers 503 MOTION_DISABLED until the owner sets
 * MOTION_GRAPHICS_ENABLED=true and the render tools are installed.
 *
 * - GET  /capabilities              (auth)  enabled? tools installed? options
 * - POST /plan                      (auth)  prompt -> scene spec only (no render)
 * - POST /                          (auth)  queue a render -> 202 { jobId }
 * - GET  /:jobId/video.mp4          (auth)  owner download
 * - GET  /:jobId/download-url       (auth)  short-lived tokenized URL for players
 * - GET  /file/:jobId/:token/video.mp4      tokenized download
 */
import fs from 'fs';
import { Router, Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { Job } from '../../database/models';
import orchestrator from '../../orchestrator/Orchestrator';
import { AppError } from '../../types/errors';
import { JobType } from '../../types';
import { MUSIC_MOODS } from '../../game/media/music';
import {
  MOTION_DOWNLOAD_TTL_SECONDS, MOTION_ENGINE, MOTION_MODE, assertMotionEnabled, isValidMotionJobId, motionApiBase,
  motionVideoPath, parseMotionInput, planFromInput, signMotionToken, textGeneratorFrom, verifyMotionToken,
} from '../../motion/jobRunner';
import { checkMotionTools, motionConfigFromEnv } from '../../motion/renderer';
import { MAX_SCENES, MOTION_ASPECTS, MOTION_MAX_SECONDS, MOTION_MUSIC_SOURCES, MOTION_SCENE_KINDS, MOTION_THEMES } from '../../motion/schema';

const router = Router();
router.use(rateLimit({ windowMs: 60_000, max: Number(process.env.MOTION_RATE_LIMIT_PER_MINUTE || 30), standardHeaders: true, legacyHeaders: false }));

async function loadMotionJob(jobId: string): Promise<any> {
  if (!isValidMotionJobId(jobId)) throw new AppError('JOB_NOT_FOUND', 'Job not found', 404);
  const job: any = await Job.findById(jobId);
  if (!job || job.output?.metadata?.engine !== MOTION_ENGINE || job.status !== 'completed') {
    throw new AppError('NOT_A_MOTION_VIDEO', 'This job is not a completed motion video', 404);
  }
  return job;
}

function sendVideo(req: Request, res: Response, jobId: string, cache: string) {
  const file = motionVideoPath(jobId);
  if (!fs.existsSync(file)) throw new AppError('MOTION_FILE_GONE', 'The video is no longer stored on this server', 410);
  const size = fs.statSync(file).size;
  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', cache);
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    if (start >= size || start > end) { res.status(416).setHeader('Content-Range', `bytes */${size}`); res.end(); return; }
    end = Math.min(end, size - 1); start = Math.max(0, start);
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    res.setHeader('Content-Length', String(end - start + 1));
    fs.createReadStream(file, { start, end }).pipe(res);
    return;
  }
  res.setHeader('Content-Length', String(size));
  fs.createReadStream(file).pipe(res);
}

router.get('/file/:jobId/:token/video.mp4', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { jobId, token } = req.params;
    if (!isValidMotionJobId(jobId) || !verifyMotionToken(token, jobId)) {
      res.status(401).json({ success: false, error: { code: 'DOWNLOAD_TOKEN_INVALID', message: 'Download link is invalid or expired' } });
      return;
    }
    await loadMotionJob(jobId);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    sendVideo(req, res, jobId, 'private, max-age=300');
  } catch (error) { next(error); }
});

router.use(authenticateToken);

router.get('/capabilities', async (_req: AuthenticatedRequest, res, next) => {
  try {
    const cfg = motionConfigFromEnv();
    const tools = cfg.enabled ? await checkMotionTools(cfg) : null;
    res.json({
      success: true,
      data: {
        enabled: cfg.enabled,
        ready: Boolean(cfg.enabled && tools?.hyperframes && tools?.ffmpeg),
        tools,
        aspects: MOTION_ASPECTS,
        themes: MOTION_THEMES,
        sceneKinds: MOTION_SCENE_KINDS,
        musicSources: MOTION_MUSIC_SOURCES,
        moods: MUSIC_MOODS,
        maxSeconds: MOTION_MAX_SECONDS,
        maxScenes: MAX_SCENES,
      },
    });
  } catch (error) { next(error); }
});

router.post('/plan', async (req: AuthenticatedRequest, res, next) => {
  try {
    assertMotionEnabled();
    const input = parseMotionInput({ ...req.body, mode: MOTION_MODE });
    const plan = await planFromInput(input, textGeneratorFrom(orchestrator.getAvailableProviders()));
    res.json({ success: true, data: plan });
  } catch (error) { next(error); }
});

router.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    assertMotionEnabled();
    const input = parseMotionInput({ ...req.body, mode: MOTION_MODE });
    const job = await orchestrator.createJob({ userId: req.user!.userId, role: req.user!.role, jobType: JobType.ANIMATION_GENERATION, input });
    res.status(202).json({ success: true, data: job });
  } catch (error) { next(error); }
});

router.get('/:jobId/download-url', async (req: AuthenticatedRequest, res, next) => {
  try {
    const job = await loadMotionJob(req.params.jobId);
    if (job.userId !== req.user!.userId) throw new AppError('FORBIDDEN', 'You do not have access to this job', 403);
    const token = signMotionToken(req.params.jobId, req.user!.userId);
    res.json({ success: true, data: { url: `${motionApiBase()}/file/${req.params.jobId}/${token}/video.mp4`, expiresInSeconds: MOTION_DOWNLOAD_TTL_SECONDS } });
  } catch (error) { next(error); }
});

router.get('/:jobId/video.mp4', async (req: AuthenticatedRequest, res, next) => {
  try {
    const job = await loadMotionJob(req.params.jobId);
    if (job.userId !== req.user!.userId) throw new AppError('FORBIDDEN', 'You do not have access to this job', 403);
    sendVideo(req, res, req.params.jobId, 'private, max-age=300');
  } catch (error) { next(error); }
});

export default router;
