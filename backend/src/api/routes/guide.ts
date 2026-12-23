import { Router, Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import providerRegistry from '../../providers/registry';
import { validateWithSchema } from '../../utils/validation';
import logger from '../../utils/logger';

/**
 * SINA guide Q&A (owner, 2026-12-19): short answers about the app's sections
 * and features only, from the free text providers already configured on the
 * server (Persian and English).
 *
 * POST /ask  (public, rate-limited) { question, language?: 'en' | 'fa' }
 *   → { configured: true, answer, provider }       a short scoped answer
 *   → { configured: false, answer: null }          no text model connected
 *                                                  (the app shows its own
 *                                                  "guide for sections only" line)
 */
const router = Router();

const askSchema = z.object({
  question: z.string().trim().min(1).max(300),
  language: z.enum(['en', 'fa']).optional(),
});

const askLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.GUIDE_RATE_LIMIT_PER_MINUTE || 8),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many questions. Please wait a minute.' } },
});

export const GUIDE_MAX_ANSWER_CHARS = 420;
const GUIDE_TIMEOUT_MS = Number(process.env.GUIDE_TIMEOUT_MS || 15000);

export function guideSystemPrompt(language: 'en' | 'fa'): string {
  const lang = language === 'fa' ? 'Persian (Farsi), natural and friendly' : 'English, natural and friendly';
  return [
    'You are SINA, the small robot guide inside the SINA AI STUDIO app.',
    'You ONLY help people use the app. Its sections: six worlds you enter from the planets on Home —',
    'GAME (one sentence → a real playable Godot game; types: 3D collect-them-all, 2D platformer, top-down shooter, 2D and 3D runners, match-3, endless flyer, quiz, top-down racing, tower defense, sliding puzzle),',
    'WEB (one sentence → a designed multi-page website with preview, edits, ZIP and share link),',
    'VIDEO (storyboard frames now; video when a video model is hosted), AUDIO (music, sound effects, voice/narration),',
    'CHARACTER (concept portrait, 3D figure, voice), 3D (a GLB model from one sentence).',
    'Also: Jobs (progress of your creations), Projects, daily free credits and the Reward hall (watch ads to earn credits), SINA Plus, sign in with email.',
    `Answer in ${lang}. At most 2 short sentences (under 45 words). No lists, no markdown, no links.`,
    'If the question is not about using SINA AI STUDIO, say in one sentence that you can only help with the app, and suggest one world to try.',
    'Never invent features, prices or dates that are not listed above.',
  ].join(' ');
}

/** Keep the reply short and plain: first two sentences, no markdown, hard cap. */
export function tidyGuideAnswer(text: string): string {
  const plain = String(text || '')
    .replace(/[*_`#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const sentences = plain.match(/[^.!?؟]+[.!?؟]+/g) || [plain];
  let out = sentences.slice(0, 2).map((s) => s.trim()).join(' ').trim() || plain;
  if (out.length > GUIDE_MAX_ANSWER_CHARS) out = `${out.slice(0, GUIDE_MAX_ANSWER_CHARS - 1).trimEnd()}…`;
  return out;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(Object.assign(new Error('Guide answer timed out'), { code: 'TIMEOUT' })), ms);
    promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

router.post('/ask', askLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { question, language } = validateWithSchema<z.infer<typeof askSchema>>(req.body, askSchema, 'Invalid guide question');
    const lang = language ?? (/[\u0600-\u06FF]/.test(question) ? 'fa' : 'en');
    const pool = providerRegistry.getGuideTextPool();
    if (!pool) {
      res.json({ success: true, data: { configured: false, answer: null } });
      return;
    }
    try {
      const out = await withTimeout(pool.generateText({
        prompt: question,
        systemInstruction: guideSystemPrompt(lang),
        temperature: 0.3,
        maxOutputTokens: 160,
        taskType: 'guide',
      }), GUIDE_TIMEOUT_MS);
      const answer = tidyGuideAnswer(out.text || '');
      const provider = (out.metadata as { providerPool?: { selectedProvider?: string } } | undefined)?.providerPool?.selectedProvider;
      res.json({ success: true, data: { configured: true, answer: answer || null, provider } });
    } catch (error) {
      logger.warn('[guide] answer failed', { message: error instanceof Error ? error.message : 'unknown' });
      res.json({ success: true, data: { configured: true, answer: null, unavailable: true } });
    }
  } catch (e) {
    next(e);
  }
});

export default router;
