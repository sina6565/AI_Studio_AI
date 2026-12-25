import { Router } from 'express';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import { User } from '../../database/models';
import { validateWithSchema, schemas } from '../../utils/validation';
import { AppError } from '../../types/errors';

/** Admin/moderator only; the role is read from the database, not trusted from the token. */
async function requireReviewer(req: AuthenticatedRequest): Promise<void> {
  const me: any = await User.findById(req.user!.userId).select('role').lean();
  if (!me || !['admin', 'moderator'].includes(me.role)) throw new AppError('FORBIDDEN', 'Admins only', 403);
}

const router = Router();
router.get('/me', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = await User.findById(req.user!.userId).select('-passwordHash -apiKey -deviceHashes -abuseFlags -abuseReviewStatus -emailCanonical');
    res.json({ success: true, data: user });
  } catch (e) { next(e); }
});
router.patch('/me/preferences', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const preferences = validateWithSchema<Record<string, unknown>>(req.body, schemas.userPreferences, 'Invalid preferences');
    // Merge into existing preferences so a partial update does not wipe
    // unrelated settings; only whitelisted keys are accepted.
    const update: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(preferences)) {
      update[`preferences.${key}`] = value;
    }
    const user = await User.findByIdAndUpdate(
      req.user!.userId,
      Object.keys(update).length ? { $set: update } : {},
      { new: true, runValidators: true },
    ).select('-passwordHash -apiKey -deviceHashes -abuseFlags -abuseReviewStatus -emailCanonical');
    res.json({ success: true, data: user });
  } catch (e) { next(e); }
});
/**
 * Anti-abuse review queue (docs/ANTI_ABUSE.md): accounts flagged for sharing a
 * device. Review only; nothing is deleted automatically. Device hashes are not shown.
 */
router.get('/admin/abuse-flags', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    await requireReviewer(req);
    const status = (['pending', 'cleared', 'confirmed'] as const).find((s) => s === req.query.status) ?? 'pending';
    const rows = await User.find({ abuseReviewStatus: status })
      .select('email username phone isPhoneVerified abuseFlags abuseReviewStatus createdAt lastLoginAt')
      .sort({ updatedAt: -1 }).limit(100).lean();
    res.json({ success: true, data: rows });
  } catch (e) { next(e); }
});

router.patch('/admin/abuse-flags/:userId', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    await requireReviewer(req);
    const status = String((req.body ?? {}).status || '');
    if (!['cleared', 'confirmed', 'pending'].includes(status)) throw new AppError('INVALID_INPUT', 'status must be cleared, confirmed or pending', 400);
    if (!/^[a-f0-9]{24}$/i.test(req.params.userId)) throw new AppError('INVALID_INPUT', 'Invalid user id', 400);
    const updated = await User.findByIdAndUpdate(req.params.userId, { $set: { abuseReviewStatus: status } }, { new: true })
      .select('email username abuseReviewStatus').lean();
    if (!updated) throw new AppError('NOT_FOUND', 'User not found', 404);
    res.json({ success: true, data: updated });
  } catch (e) { next(e); }
});
export default router;
