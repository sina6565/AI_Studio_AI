import { describe, expect, it } from 'vitest';
import { wavPeaks } from './wav';

function wav(samples: number[], bits: 8 | 16): ArrayBuffer {
  const bytes = samples.length * (bits / 8);
  const buf = new ArrayBuffer(44 + bytes);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 22050, true);
  v.setUint32(28, 22050 * (bits / 8), true); v.setUint16(32, bits / 8, true); v.setUint16(34, bits, true);
  str(36, 'data'); v.setUint32(40, bytes, true);
  samples.forEach((s, i) => (bits === 8 ? v.setUint8(44 + i, Math.round(128 + s * 127)) : v.setInt16(44 + i * 2, Math.round(s * 32767), true)));
  return buf;
}

describe('wavPeaks', () => {
  it('reads 16-bit PCM and normalises to the loudest bar', () => {
    const peaks = wavPeaks(wav([0.1, -0.1, 0.5, -0.5, 1, -1, 0.25, 0], 16), 4);
    expect(peaks).toHaveLength(4);
    expect(Math.max(...peaks)).toBe(1);
    expect(peaks[0]).toBeCloseTo(0.1, 1);
  });

  it('reads 8-bit unsigned PCM', () => {
    const peaks = wavPeaks(wav([0, 0, 0.9, -0.9], 8), 2);
    expect(peaks[0]).toBeLessThan(0.05);
    expect(peaks[1]).toBe(1);
  });

  it('returns nothing for non-WAV data', () => {
    expect(wavPeaks(new ArrayBuffer(10))).toEqual([]);
    expect(wavPeaks(new TextEncoder().encode('x'.repeat(64)).buffer as ArrayBuffer)).toEqual([]);
  });
});
