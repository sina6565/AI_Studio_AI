import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { ContactMessage } from '../../database/models';
import { CONTACT_TOPICS } from '../../database/models/ContactMessage';
import { validateWithSchema } from '../../utils/validation';
import config from '../../config';
import logger from '../../utils/logger';

/**
 * Public contact forms (owner, 2026-12-19): Contact, Support, Investment,
 * Developers (API / integration) and Partners pages all post here.
 *
 * POST /  (public, rate-limited)
 *   { topic, name, email, message, organization?, subject?, language?, website? }
 *   → 201 { received: true, id }
 *
 * The message is stored in MongoDB (collection contactmessages) for the team to
 * read; nothing is emailed and no personal address is published. `website` is a
 * honeypot field hidden from people: when a bot fills it we answer as if it
 * worked and store nothing.
 */
const router = Router();

export const contactSchema = z.object({
  topic: z.enum(CONTACT_TOPICS),
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  message: z.string().trim().min(10).max(4000),
  organization: z.string().trim().max(160).optional(),
  subject: z.string().trim().max(200).optional(),
  language: z.enum(['en', 'fa']).optional(),
  website: z.string().max(500).optional(),
}).strict();

const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.CONTACT_RATE_LIMIT_PER_15MIN || 5),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many messages. Please try again in a few minutes.' } },
});

const hashIp = (ip: string | undefined): string | undefined => (ip
  ? crypto.createHmac('sha256', process.env.CONTACT_IP_SALT || config.jwt.secret).update(ip).digest('hex')
  : undefined);

router.post('/', contactLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = validateWithSchema<z.infer<typeof contactSchema>>(req.body, contactSchema, 'Please check the form');
    if (body.website && body.website.trim() !== '') {
      // Honeypot filled → a bot. Same answer, nothing stored.
      res.status(201).json({ success: true, data: { received: true } });
      return;
    }
    const doc = await ContactMessage.create({
      topic: body.topic,
      name: body.name,
      email: body.email,
      message: body.message,
      ...(body.organization ? { organization: body.organization } : {}),
      ...(body.subject ? { subject: body.subject } : {}),
      language: body.language ?? (/[\u0600-\u06FF]/.test(body.message) ? 'fa' : 'en'),
      ipHash: hashIp(req.ip),
      userAgent: String(req.get('user-agent') || '').slice(0, 300) || undefined,
    });
    logger.info('[contact] message stored', { topic: body.topic, id: String(doc._id) });
    res.status(201).json({ success: true, data: { received: true, id: String(doc._id) } });
  } catch (e) {
    next(e);
  }
});

export default router;
