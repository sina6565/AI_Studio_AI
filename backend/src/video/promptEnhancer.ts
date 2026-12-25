/**
 * SINA AI STUDIO - video prompt enhancer (original SINA code).
 *
 * The free video engines (LTX-Video, Wan 2.2, CogVideoX) understand English best and
 * reward a concrete shot description (subject, action, setting, camera, light, style).
 * Persian or one-line prompts give vague, jittery clips. Before a render the Video Studio
 * asks POST /api/v1/video/prompt, which:
 *   1. asks the free text pool (Gemini free tier → OpenRouter :free → HF → … → keyless
 *      Pollinations as the last resort) to translate and rewrite
 *      the idea into one English shot prompt of at most ~90 words, and
 *   2. falls back to a rule-based English cue when no model answers in time.
 * The user's idea is never replaced by something else: the model is told to keep every
 * subject and detail, and its answer is checked (length, no Persian left, no refusal text).
 */
import { TextGenParams, GeneratedContent } from '../providers/interfaces/IProvider';

export interface TextGenerator { generateText(params: TextGenParams): Promise<GeneratedContent> }

export const VIDEO_STYLE_CUES: Record<string, string> = {
  cinematic: 'cinematic shot, smooth camera movement, dramatic natural lighting, shallow depth of field, film grain',
  anime: 'anime style animation, clean line art, vibrant colors, fluid motion',
  documentary: 'documentary footage, handheld camera, natural light, realistic detail',
  commercial: 'polished commercial footage, studio lighting, slow dolly shot, crisp detail',
  '3d': '3D animated scene, soft global illumination, smooth motion, high detail',
  cartoon: 'colorful cartoon animation, bouncy motion, simple shapes',
};
const DEFAULT_CUE = 'smooth natural motion, coherent subject, detailed, soft cinematic lighting, high quality';
const PERSIAN = /[\u0600-\u06FF]/;
const MAX_OUT = 700;

export function ruleBasedVideoPrompt(prompt: string, style?: string): string {
  const base = String(prompt || '').trim().replace(/[.\s]+$/, '');
  const cue = VIDEO_STYLE_CUES[String(style || '').toLowerCase()] || DEFAULT_CUE;
  if (!base) return cue;
  if (base.length > 400) return base.slice(0, MAX_OUT);
  return `${base}. ${cue}`.slice(0, MAX_OUT);
}

export function videoRewriteInstruction(style?: string): string {
  return [
    'You turn a user\'s video idea into ONE English prompt for a text-to-video model (LTX-Video / Wan 2.2).',
    'Translate it to English if needed (the idea may be Persian). Keep every subject, action and detail the user gave; invent nothing that changes the idea.',
    'Describe a single continuous shot: the main subject and its motion, the setting, camera movement, lighting and mood' + (style ? `, in a ${style} style` : '') + '.',
    'At most 90 words, present tense, no lists, no quotes, no on-screen text or logos, no brand names. Reply with the prompt only.',
  ].join(' ');
}

export function acceptRewrite(text: string): string | null {
  let out = String(text || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  out = out.replace(/^\s*(prompt|english prompt)\s*:\s*/i, '').replace(/^["'`“”]+|["'`“”]+$/g, '').replace(/\s+/g, ' ').trim();
  if (out.length < 20 || out.length > MAX_OUT * 1.5) return null;
  if (PERSIAN.test(out)) return null;
  if (/^(i can'?t|i cannot|sorry|as an ai)/i.test(out)) return null;
  return out.slice(0, MAX_OUT);
}

export async function enhanceVideoPrompt(
  prompt: string,
  opts: { style?: string; generator?: TextGenerator; timeoutMs?: number } = {},
): Promise<{ prompt: string; source: 'llm' | 'rules'; translated: boolean }> {
  const idea = String(prompt || '').trim().slice(0, 1000);
  const persian = PERSIAN.test(idea);
  if (opts.generator && idea) {
    try {
      const timeout = Math.max(2000, opts.timeoutMs ?? 15000);
      const reply = await Promise.race([
        opts.generator.generateText({ prompt: idea, systemInstruction: videoRewriteInstruction(opts.style), temperature: 0.6, maxOutputTokens: 300, taskType: 'video_prompt' }),
        new Promise<never>((_, reject) => setTimeout(() => reject(Object.assign(new Error('rewrite timed out'), { code: 'ETIMEDOUT' })), timeout).unref?.()),
      ]);
      const accepted = acceptRewrite(String((reply as GeneratedContent)?.text ?? ''));
      if (accepted) return { prompt: accepted, source: 'llm', translated: persian };
    } catch {
      // fall through to the rule-based cue
    }
  }
  return { prompt: ruleBasedVideoPrompt(idea, opts.style), source: 'rules', translated: false };
}
