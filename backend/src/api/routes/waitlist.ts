import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { WaitlistEntry } from '../../database/models';
import { WAITLIST_SOURCES } from '../../database/models/WaitlistEntry';
import { validateWithSchema } from '../../utils/validation';
import config from '../../config';
import logger from '../../utils/logger';

/**
 * Launch campaign early-access list (owner, 2026-12-21). Same pattern as the
 * contact forms: public, rate-limited, hashed IP, honeypot, nothing emailed.
 *
 * POST /  { email, consent: true, locale?, source?, website? } → 201 { joined: true }
 * Joining twice with the same email is not an error and keeps the first row.
 */
const router = Router();

export const waitlistSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  locale: z.enum(['en', 'fa']).optional(),
  source: z.enum(WAITLIST_SOURCES).optional(),
  /** The visitor ticked "I agree to the Privacy Policy" — required. */
  consent: z.literal(true),
  website: z.string().max(500).optional(),
}).strict();

const waitlistLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.WAITLIST_RATE_LIMIT_PER_15MIN || 5),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests. Please try again in a few minutes.' } },
});

const hashIp = (ip: string | undefined): string | undefined => (ip
  ? crypto.createHmac('sha256', process.env.CONTACT_IP_SALT || config.jwt.secret).update(ip).digest('hex')
  : undefined);

router.post('/', waitlistLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = validateWithSchema<z.infer<typeof waitlistSchema>>(req.body, waitlistSchema, 'Please check your email');
    if (body.website && body.website.trim() !== '') {
      // Honeypot filled → a bot. Same answer, nothing stored.
      res.status(201).json({ success: true, data: { joined: true } });
      return;
    }
    const email = String(body.email);
    await WaitlistEntry.updateOne(
      { email: { $eq: email } },
      {
        $setOnInsert: {
          email,
          locale: body.locale ?? 'en',
          source: body.source ?? 'other',
          consent: { accepted: true, at: new Date() },
          ipHash: hashIp(req.ip),
          userAgent: String(req.get('user-agent') || '').slice(0, 300) || undefined,
        },
      },
      { upsert: true },
    );
    logger.info('[waitlist] entry stored', { source: body.source ?? 'other' });
    res.status(201).json({ success: true, data: { joined: true } });
  } catch (e) {
    next(e);
  }
});

export default router;
