import { Router, Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import providerRegistry from '../../providers/registry';
import { PIPER_VOICES } from '../../providers/piper/voices';
import { detectSpeechLanguage } from '../../providers/piper/language';
import { validateWithSchema } from '../../utils/validation';
import { AppError } from '../../types';
import { randomUUID } from 'crypto';
import { consumeQuota, releaseQuota, unitsForJob } from '../../monetization/quota';

/**
 * Text-to-speech API.
 *
 * - GET  /voices       (public) voices, language, license class, enabled/cached state
 * - POST /synthesize   (auth)   { text, voice?, language?, speed?, format: wav|mp3 }
 *                               → audio bytes (or JSON with a data URL when
 *                               the client sends Accept: application/json or ?response=json)
 *
 * Persian goes to self-hosted Piper; en/es go to Cloudflare Deepgram Aura
 * only when CLOUDFLARE_AI_TTS_ENABLED=true.
 */

const router = Router();

const synthesizeSchema = z.object({
  text: z.string().trim().min(1).max(5000),
  voice: z.string().trim().max(80).optional(),
  language: z.string().trim().max(20).optional(),
  speed: z.number().min(0.5).max(2).optional(),
  format: z.enum(['wav', 'mp3']).optional(),
});

// Piper takes a few seconds of CPU per sentence on Render free; keep it fair.
const synthLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.TTS_RATE_LIMIT_PER_MINUTE || 10),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many speech requests. Please wait a minute.' } },
});

router.get('/voices', (_req: Request, res: Response) => {
  const piper = providerRegistry.getPiper();
  const piperVoices = piper
    ? piper.listVoices()
    : PIPER_VOICES.map((voice) => ({
      id: voice.id, name: voice.name, provider: 'piper', language: voice.language, locale: voice.locale,
      quality: voice.quality, enabled: false, default: false, downloaded: false, sizeBytes: voice.onnxBytes,
      license: { dataset: voice.datasetLicense, class: voice.licenseClass, note: voice.licenseNote, datasetUrl: voice.datasetUrl },
    }));
  const cloudflare = providerRegistry.getProvider('cloudflare-workers-ai');
  const auraEnabled = Boolean(cloudflare?.capabilities.includes('text_to_speech'));
  res.json({
    success: true,
    data: {
      piperAvailable: Boolean(piper),
      voices: [
        ...piperVoices,
        {
          id: 'deepgram-aura', name: 'Deepgram Aura (Cloudflare Workers AI)', provider: 'cloudflare-workers-ai',
          language: 'en', enabled: auraEnabled, default: false, optIn: 'CLOUDFLARE_AI_TTS_ENABLED=true',
        },
      ],
    },
  });
});

router.post('/synthesize', synthLimiter, authenticateToken, async (req: Request, res: Response, next: NextFunction) => {
  let quotaRef = '';
  try {
    const body = validateWithSchema<z.infer<typeof synthesizeSchema>>(req.body, synthesizeSchema, 'Invalid speech request');
    const language = detectSpeechLanguage(body.text, body.language);
    const format = body.format || 'wav';
    const piper = providerRegistry.getPiper();
    const user = (req as AuthenticatedRequest).user!;
    const ref = `tts:${randomUUID()}`;
    // Plus plans: minutes count against the monthly TTS quota (given back if synthesis fails).
    if (await consumeQuota(user.userId, 'tts_minutes', unitsForJob('tts_minutes', { text: body.text }), ref, user.role)) quotaRef = ref;

    let audio: Buffer;
    let mimeType: string;
    let provider: string;
    let voice = '';
    let latencyMs = 0;
    if (language === 'fa' && piper) {
      const result = await piper.synthesize({ ...body, language, format });
      ({ audio, mimeType, voice, latencyMs } = result);
      provider = 'piper';
    } else {
      const pool = providerRegistry.getSpeechPool();
      if (!pool) throw new AppError('TTS_UNAVAILABLE', 'No text-to-speech provider is enabled', 503);
      const started = Date.now();
      const output = await pool.synthesizeSpeech({ ...body, language, format } as any);
      latencyMs = Date.now() - started;
      const match = /^data:([^;]+);base64,(.*)$/s.exec(output.url || '');
      if (!match) throw new AppError('TTS_BAD_OUTPUT', 'Speech provider returned no audio', 502);
      mimeType = match[1];
      audio = Buffer.from(match[2], 'base64');
      provider = String(output.metadata?.provider || pool.name);
      voice = String(output.metadata?.voice || output.metadata?.model || '');
    }

    res.setHeader('X-TTS-Provider', provider);
    res.setHeader('X-TTS-Language', language);
    if (voice) res.setHeader('X-TTS-Voice', voice);
    res.setHeader('X-TTS-Latency-Ms', String(latencyMs));
    const accept = String(req.get('accept') || '');
    if (req.query.response === 'json' || (/application\/json/i.test(accept) && !/audio\//i.test(accept))) {
      res.json({
        success: true,
        data: { provider, voice, language, format: mimeType, size: audio.length, latencyMs, url: `data:${mimeType};base64,${audio.toString('base64')}` },
      });
      return;
    }
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Length', String(audio.length));
    res.setHeader('Content-Disposition', `inline; filename="speech.${mimeType === 'audio/wav' ? 'wav' : 'mp3'}"`);
    res.end(audio);
  } catch (error) {
    if (quotaRef) await releaseQuota(quotaRef).catch(() => undefined);
    next(error);
  }
});

export default router;
