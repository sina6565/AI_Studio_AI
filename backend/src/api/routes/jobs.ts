import { Router } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import orchestrator from '../../orchestrator/Orchestrator';
import { validateWithSchema, schemas } from '../../utils/validation';
import { Job, Project } from '../../database/models';
import { AppError } from '../../types/errors';
import logger from '../../utils/logger';
import { JobPriority, JobStatus } from '../../types';
import { isGameJobType } from '../../game/types';
import { game3DBuildInputSchema } from '../../game3d/types';
import { isWebsiteV2Input, websiteV2InputSchema } from '../../website/v2/types';
import { gamePromptInputSchema, isGamePromptInput } from '../../game/godot/gamePlan';
import { gameEditRequestSchema } from '../../game/godot/editPlan';
import { GODOT_GAME_ENGINE } from '../../game/godot/GodotGameBuilder';
import { readAdGateToken } from '../../monetization/ads/adGate';

interface CreateJobInput {
  type: string;
  input: Record<string, any>;
  priority?: JobPriority;
  projectId?: string;
  webhookUrl?: string;
  adGateToken?: string;
}

/** Keep list responses small: v2 website source files are only served per job. */
function stripWebsiteSources<T extends Record<string, any>>(job: T): T {
  const files = job?.output?.metadata?.files;
  if (!files) return job;
  const { files: _files, ...metadata } = job.output.metadata;
  return { ...job, output: { ...job.output, metadata } };
}

const router = Router();
router.use(authenticateToken);
router.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const input = validateWithSchema<CreateJobInput>(req.body, schemas.createJob);
    if (input.type === 'game_3d_preview' || input.type === 'game_3d_build') {
      validateWithSchema(input.input, game3DBuildInputSchema, 'Invalid UE5 room build');
    } else if (input.type === 'game_build' && isGamePromptInput(input.input)) {
      // One-prompt game (Godot 4 web build when the engine is installed).
      input.input = validateWithSchema(input.input, gamePromptInputSchema, 'Invalid game prompt');
    } else if (input.type === 'game_edit') {
      // Prompt-based iteration of a completed Godot game the user owns.
      const edit = validateWithSchema<{ parentJobId: string; prompt: string }>(input.input, gameEditRequestSchema, 'Invalid game edit');
      const parent: any = await Job.findById(String(edit.parentJobId));
      if (!parent || parent.userId !== req.user!.userId) throw new AppError('JOB_NOT_FOUND', 'The game to edit was not found', 404);
      if (parent.status !== 'completed' || parent.output?.metadata?.engine !== GODOT_GAME_ENGINE) {
        throw new AppError('NOT_A_GODOT_GAME', 'Only a completed Godot game can be edited', 400);
      }
      const rootJobId = String(parent.output?.metadata?.version?.rootJobId || parent._id);
      input.input = { parentJobId: edit.parentJobId, prompt: edit.prompt, rootJobId };
      if (!input.projectId && typeof parent.metadata?.projectId === 'string') input.projectId = parent.metadata.projectId;
    } else if (isGameJobType(input.type)) {
      // Fail fast with a field-level message instead of a provider error later.
      validateWithSchema(input.input, schemas.gameSpec);
    } else if (input.type === 'website_build') {
      // v2: one natural-language prompt; legacy: the fixed template spec.
      validateWithSchema(input.input, isWebsiteV2Input(input.input) ? websiteV2InputSchema : schemas.websiteSpec);
    }
    const userId = req.user!.userId;
    if (input.projectId !== undefined && (typeof input.projectId !== 'string' || !/^[a-f0-9]{24}$/i.test(input.projectId))) {
      throw new AppError('INVALID_PROJECT_ID', 'Invalid project id', 400);
    }
    const projectId: string | undefined = input.projectId;
    if (projectId) {
      const project = await Project.findOne({ _id: { $eq: projectId }, userId: { $eq: userId } });
      if (!project) throw new AppError('PROJECT_NOT_FOUND', 'Project not found', 404);
    }
    const job = await orchestrator.createJob({
      userId,
      role: req.user!.role,
      jobType: input.type as any,
      input: input.input,
      priority: input.priority,
      projectId: input.projectId,
      webhookUrl: input.webhookUrl,
      // Video: one-time token of a verified ad view (enforced in the Orchestrator).
      adGateToken: readAdGateToken(input, req.get('x-ad-gate-token')),
    });
    if (input.projectId) {
      try {
        await Project.updateOne(
          { _id: { $eq: projectId }, userId: { $eq: userId } },
          { $addToSet: { jobs: job.jobId } },
        );
      } catch (error) {
        // The job keeps projectId in its own metadata, so project pages can
        // still recover the association if this denormalized list update fails.
        logger.warn('[Jobs API] Could not add job id to project history', error);
      }
    }
    res.status(201).json({ success: true, data: job });
  } catch (e) { next(e); }
});
router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const jobs = await Job.find({ userId: req.user!.userId }).sort({ createdAt: -1 }).limit(100).lean();
    res.json({
      success: true,
      data: jobs.map((job) => stripWebsiteSources({ ...job, id: String(job._id) })),
    });
  } catch (e) { next(e); }
});
router.get('/stats', async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.user!.userId;
    const [total, queued, processing, completed, failed] = await Promise.all([
      Job.countDocuments({ userId }),
      Job.countDocuments({ userId, status: JobStatus.QUEUED }),
      Job.countDocuments({ userId, status: JobStatus.PROCESSING }),
      Job.countDocuments({ userId, status: JobStatus.COMPLETED }),
      Job.countDocuments({ userId, status: JobStatus.FAILED }),
    ]);
    res.json({ success: true, data: { total, queued, processing, completed, failed } });
  } catch (e) { next(e); }
});
router.get('/:jobId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const job = await orchestrator.getJobStatus(req.params.jobId);
    if (job.userId !== req.user!.userId) { res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'You do not have access to this job' } }); return; }
    res.json({ success: true, data: job });
  } catch (e) { next(e); }
});
router.post('/:jobId/cancel', async (req: AuthenticatedRequest, res, next) => {
  try {
    const job = await orchestrator.getJobStatus(req.params.jobId);
    if (job.userId !== req.user!.userId) { res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'You do not have access to this job' } }); return; }
    await orchestrator.cancelJob(req.params.jobId);
    res.json({ success: true, data: { jobId: req.params.jobId, cancelled: true } });
  } catch (e) { next(e); }
});
export default router;
