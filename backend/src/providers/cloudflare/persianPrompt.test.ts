import { CloudflareWorkersAIProvider, CLOUDFLARE_TRANSLATION_MODEL, isMostlyPersian } from './CloudflareWorkersAIProvider';

const ACCOUNT = '0123456789abcdef0123456789abcdef';
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function provider(fetchImpl: jest.Mock, translatePersianPrompts = true) {
  const p = new CloudflareWorkersAIProvider({ accountId: ACCOUNT, apiToken: 'test-token-not-real', fetchImpl: fetchImpl as any, translatePersianPrompts });
  await p.initialize({ name: 'cloudflare-workers-ai', timeout: 1000 });
  return p;
}
const bodyOf = (fetchImpl: jest.Mock, i: number) => JSON.parse(String(fetchImpl.mock.calls[i][1].body));
const urlOf = (fetchImpl: jest.Mock, i: number) => String(fetchImpl.mock.calls[i][0]);

describe('Cloudflare Persian image prompt translation', () => {
  it('detects mostly-Persian prompts', () => {
    expect(isMostlyPersian('یک قلعه طلایی روی جزیره')).toBe(true);
    expect(isMostlyPersian('a golden castle')).toBe(false);
    expect(isMostlyPersian('cinematic golden castle, island, night sky ی')).toBe(false);
    expect(isMostlyPersian('')).toBe(false);
  });

  it('translates a Persian prompt with m2m100 before FLUX when enabled', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(json(200, { success: true, result: { translated_text: ' A golden castle  on a floating island. ' } }))
      .mockResolvedValueOnce(json(200, { success: true, result: { image: jpeg } }));
    const p = await provider(fetchImpl);
    const out = await p.generateImage({ prompt: 'یک قلعه طلایی روی جزیره‌ای شناور' });
    expect(urlOf(fetchImpl, 0)).toContain(`/ai/run/${CLOUDFLARE_TRANSLATION_MODEL}`);
    expect(bodyOf(fetchImpl, 0)).toEqual({ text: 'یک قلعه طلایی روی جزیره‌ای شناور', source_lang: 'fa', target_lang: 'en' });
    expect(bodyOf(fetchImpl, 1).prompt).toBe('A golden castle on a floating island.');
    expect(out.metadata).toMatchObject({ promptTranslated: true, translatedPrompt: 'A golden castle on a floating island.', translationModel: CLOUDFLARE_TRANSLATION_MODEL });
  });

  it('is off by default and never translates English prompts', async () => {
    const off = jest.fn().mockResolvedValue(json(200, { success: true, result: { image: jpeg } }));
    await (await provider(off, false)).generateImage({ prompt: 'یک قلعه طلایی' });
    expect(off).toHaveBeenCalledTimes(1);
    expect(bodyOf(off, 0).prompt).toBe('یک قلعه طلایی');

    const en = jest.fn().mockResolvedValue(json(200, { success: true, result: { image: jpeg } }));
    const out = await (await provider(en)).generateImage({ prompt: 'a golden castle' });
    expect(en).toHaveBeenCalledTimes(1);
    expect(out.metadata?.promptTranslated).toBeUndefined();
  });

  it('falls back to the original prompt when translation fails or returns nothing useful', async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(json(500, { success: false, errors: [{ code: 3000, message: 'internal' }] }))
      .mockResolvedValueOnce(json(200, { success: true, result: { image: jpeg } }))
      .mockResolvedValueOnce(json(200, { success: true, result: { translated_text: 'هنوز فارسی' } }))
      .mockResolvedValueOnce(json(200, { success: true, result: { image: jpeg } }));
    const p = await provider(fetchImpl);
    const a = await p.generateImage({ prompt: 'یک قلعه طلایی' });
    expect(bodyOf(fetchImpl, 1).prompt).toBe('یک قلعه طلایی');
    expect(a.metadata?.promptTranslated).toBeUndefined();
    await p.generateImage({ prompt: 'یک قلعه طلایی' });
    expect(bodyOf(fetchImpl, 3).prompt).toBe('یک قلعه طلایی');
  });

  it('passes a used-up daily quota through so the image pool moves on', async () => {
    const fetchImpl = jest.fn().mockResolvedValueOnce(json(429, { success: false, errors: [{ code: 3036, message: 'daily free allocation used' }] }));
    const p = await provider(fetchImpl);
    await expect(p.generateImage({ prompt: 'یک قلعه طلایی' })).rejects.toMatchObject({ quotaExhausted: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
