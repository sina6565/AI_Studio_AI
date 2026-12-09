import fs from 'fs';
import os from 'os';
import path from 'path';
import { PiperTTSProvider, wavDurationSec } from '../src/providers/piper/PiperTTSProvider';

/**
 * Real Piper end-to-end test: downloads the default Persian voice (pinned
 * revision + SHA-256) and synthesizes with the real `piper` executable.
 * Runs only when PIPER_REAL_TEST=1 (the CI "Piper TTS" job sets it).
 * PIPER_SAMPLE_DIR, when set, receives the generated WAV/MP3 samples.
 */
const run = process.env.PIPER_REAL_TEST === '1' ? describe : describe.skip;

run('Piper real binary (Persian)', () => {
  jest.setTimeout(600000);
  const provider = new PiperTTSProvider({
    voicesDir: process.env.PIPER_VOICES_DIR || path.join(os.tmpdir(), 'sina-piper-voices'),
  });
  const sampleDir = process.env.PIPER_SAMPLE_DIR;
  const sentence = 'سلام! به استودیوی هوش مصنوعی سینا خوش آمدید. از یک ایده‌ی ساده تا یک جهان کامل.';

  it('synthesizes a non-empty Persian WAV', async () => {
    await provider.initialize();
    const result = await provider.synthesize({ text: sentence, format: 'wav' });
    expect(result.audio.toString('ascii', 0, 4)).toBe('RIFF');
    expect(result.audio.length).toBeGreaterThan(20000);
    expect(wavDurationSec(result.audio)).toBeGreaterThan(1.5);
    console.log(`[piper-real] voice=${result.voice} wav=${result.audio.length}B duration=${result.durationSec.toFixed(2)}s latency=${result.latencyMs}ms`);
    if (sampleDir) {
      fs.mkdirSync(sampleDir, { recursive: true });
      fs.writeFileSync(path.join(sampleDir, `${result.voice}.wav`), result.audio);
    }
  });

  it('encodes MP3 when lame is installed', async () => {
    if (process.env.PIPER_TEST_MP3 !== '1') return;
    const result = await provider.synthesize({ text: sentence, format: 'mp3' });
    expect(result.mimeType).toBe('audio/mpeg');
    expect(result.audio.length).toBeGreaterThan(2000);
    console.log(`[piper-real] mp3=${result.audio.length}B latency=${result.latencyMs}ms`);
    if (sampleDir) fs.writeFileSync(path.join(sampleDir, `${result.voice}.mp3`), result.audio);
  });
});
