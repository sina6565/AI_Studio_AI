/**
 * Video prompt enhancer + shared HF token fallback (no network).
 */
import { acceptRewrite, enhanceVideoPrompt, ruleBasedVideoPrompt, videoRewriteInstruction } from '../src/video/promptEnhancer';
import { listEngines, serverTokenFor } from '../src/video/registry';

const gen = (text: string | Error) => ({
  generateText: jest.fn(async () => {
    if (text instanceof Error) throw text;
    return { id: '1', url: '', format: 'text/plain', size: text.length, text };
  }),
});

describe('video prompt enhancer', () => {
  it('rewrites a Persian idea into one English shot prompt through the free chat route', async () => {
    const g = gen('A red fox runs through fresh snow in a pine forest at sunrise, low tracking shot, warm golden light, cinematic.');
    const out = await enhanceVideoPrompt('روباه قرمز در برف می‌دود', { style: 'cinematic', generator: g });
    expect(out).toMatchObject({ source: 'llm', translated: true });
    expect(out.prompt).toMatch(/fox/i);
    const call = (g.generateText as jest.Mock).mock.calls[0][0];
    expect(call.prompt).toBe('روباه قرمز در برف می‌دود');
    expect(call.systemInstruction).toBe(videoRewriteInstruction('cinematic'));
    expect(call.taskType).toBe('video_prompt');
  });

  it('falls back to rules when the model fails, refuses or leaves Persian in the answer', async () => {
    for (const g of [gen(new Error('quota')), gen('Sorry, I cannot help'), gen('روباه در برف و یک جمله فارسی طولانی')]) {
      const out = await enhanceVideoPrompt('a fox in the snow', { generator: g });
      expect(out.source).toBe('rules');
      expect(out.prompt.startsWith('a fox in the snow. ')).toBe(true);
    }
    expect((await enhanceVideoPrompt('a fox')).source).toBe('rules');
  });

  it('times out slow models', async () => {
    const slow = { generateText: () => new Promise<never>(() => undefined) };
    const out = await enhanceVideoPrompt('city at night', { generator: slow as any, timeoutMs: 2000 });
    expect(out.source).toBe('rules');
  }, 10000);

  it('cleans model output', () => {
    expect(acceptRewrite('Prompt: "A boat drifts on a calm lake at dawn, mist rising, slow pan."')).toBe('A boat drifts on a calm lake at dawn, mist rising, slow pan.');
    expect(acceptRewrite('<think>hmm</think>A boat drifts on a calm lake at dawn, slow pan.')).toBe('A boat drifts on a calm lake at dawn, slow pan.');
    expect(acceptRewrite('short')).toBeNull();
    expect(ruleBasedVideoPrompt('a cat', 'anime')).toContain('anime style');
  });
});

describe('video engine token', () => {
  it('uses HF_VIDEO_TOKEN, then the host HF_TOKEN, never a browser value', () => {
    const engine = listEngines({} as any)[0];
    expect(serverTokenFor(engine, { HF_TOKEN: 'hf_shared' } as any)).toBe('hf_shared');
    expect(serverTokenFor(engine, { HF_TOKEN: 'hf_shared', HF_VIDEO_TOKEN: 'hf_video' } as any)).toBe('hf_video');
    expect(serverTokenFor(engine, {} as any)).toBeUndefined();
  });
});
