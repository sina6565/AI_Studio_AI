import { Router } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import orchestrator from '../../orchestrator/Orchestrator';
import { readAdGateToken } from '../../monetization/ads/adGate';
const router = Router();
router.use(authenticateToken);
const map: Record<string, string> = { image: 'image_generation', video: 'video_generation', audio: 'audio_generation', speech: 'text_to_speech', asset3d: 'asset_3d_generation' };
router.post('/:kind', async (req: AuthenticatedRequest, res, next) => {
  try {
    const kind = map[req.params.kind];
    if (!kind) { res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Unsupported generation type' } }); return; }
    // The ad-gate token (video) is not part of the job input.
    const { adGateToken: _token, ...input } = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const job = await orchestrator.createJob({ userId: req.user!.userId, role: req.user!.role, jobType: kind as any, input, adGateToken: readAdGateToken(req.body, req.get('x-ad-gate-token')) });
    res.status(202).json({ success: true, data: job });
  } catch (e) { next(e); }
});
export default router;
