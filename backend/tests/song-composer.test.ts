/**
 * SINA Studio Composer: arranged, mixed songs on the keyless audio route (no network).
 */
import { COMPOSER_GENRES, GENRE_STYLES, arrange, composeSong, detectGenre, encodeWav16, pickOutputFormat } from '../src/providers/sinaAudio/songComposer';

const T = 30000;

function pcm(wav: Buffer): { channels: number; rate: number; bits: number; samples: Int16Array } {
  const channels = wav.readUInt16LE(22);
  const rate = wav.readUInt32LE(24);
  const bits = wav.readUInt16LE(34);
  const bytes = wav.readUInt32LE(40);
  const samples = new Int16Array(wav.buffer.slice(wav.byteOffset + 44, wav.byteOffset + 44 + bytes));
  return { channels, rate, bits, samples };
}

describe('SINA Studio Composer', () => {
  it('picks a genre from English and Persian prompts', () => {
    expect(detectGenre('chill lofi beat for studying')).toBe('lofi');
    expect(detectGenre('epic cinematic trailer')).toBe('cinematic');
    expect(detectGenre('retro synthwave night drive')).toBe('synthwave');
    expect(detectGenre('موسیقی سنتی ایرانی با سنتور')).toBe('persian');
    expect(detectGenre('موسیقی آرام برای خواب')).toBe('ambient');
    expect(detectGenre('آهنگ شاد برای تبلیغ')).toBe('pop');
    expect(detectGenre('something nice')).toBe('lofi');
  });

  it('arranges a song form fitted to the length (not one loop)', () => {
    for (const bars of [4, 8, 12, 20, 40, 64]) {
      const s = arrange(bars);
      expect(s.reduce((a, x) => a + x.bars, 0)).toBe(bars);
      expect(s[s.length - 1].type).toBe('outro');
    }
    const long = arrange(40).map((s) => s.type);
    expect(long).toEqual(expect.arrayContaining(['intro', 'verse', 'chorus', 'outro']));
  });

  it('chooses compact 16-bit output tiers', () => {
    expect(pickOutputFormat(30)).toEqual({ sampleRate: 32000, channels: 2 });
    expect(pickOutputFormat(60)).toEqual({ sampleRate: 32000, channels: 1 });
    expect(pickOutputFormat(120)).toEqual({ sampleRate: 22050, channels: 1 });
    const wav = encodeWav16(new Float32Array([0, 1, -1]), new Float32Array([0, 0.5, -0.5]), 32000);
    expect(pcm(wav)).toMatchObject({ channels: 2, rate: 32000, bits: 16 });
  });

  it('uses real quarter tones for Persian modes', () => {
    expect(GENRE_STYLES.persian.scales.some((scale) => scale.some((step) => step % 1 !== 0))).toBe(true);
    expect(GENRE_STYLES.persian.stepsPerBar).toBe(12);
  });

  it.each(COMPOSER_GENRES.map((g) => [g]))('renders a clean, non-silent %s song', (genre) => {
    const song = composeSong({ prompt: `${genre} test`, seconds: 12, seed: 's1', genre: genre as any });
    const { channels, rate, bits, samples } = pcm(song.wav);
    expect([channels, rate, bits]).toEqual([2, 32000, 16]);
    expect(song.info.genre).toBe(genre);
    let peak = 0;
    let sum = 0;
    for (const v of samples) { const a = Math.abs(v); if (a > peak) peak = a; sum += v * v; }
    const rms = Math.sqrt(sum / samples.length) / 32768;
    expect(peak).toBeLessThan(32767); // soft-limited, no hard clipping
    expect(peak).toBeGreaterThan(20000); // normalised close to full scale
    expect(rms).toBeGreaterThan(0.03);
    expect(song.seconds).toBeCloseTo(12, 0);
  }, T);

  it('is deterministic per prompt + seed, different across seeds, and not a tiled loop', () => {
    const a = composeSong({ prompt: 'happy pop', seconds: 24, seed: 'x' });
    const b = composeSong({ prompt: 'happy pop', seconds: 24, seed: 'x' });
    const c = composeSong({ prompt: 'happy pop', seconds: 24, seed: 'y' });
    expect(a.wav.equals(b.wav)).toBe(true);
    expect(a.wav.equals(c.wav)).toBe(false);
    // The second half is a different section, not a byte copy of the first.
    const { samples } = pcm(a.wav);
    const half = Math.floor(samples.length / 2);
    expect(Buffer.from(samples.buffer, 0, half * 2).equals(Buffer.from(samples.buffer, half * 2, half * 2))).toBe(false);
    expect(a.info.sections.length).toBeGreaterThanOrEqual(3);
  }, T);
});
