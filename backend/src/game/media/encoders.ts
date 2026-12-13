/**
 * Minimal file encoders for SINA procedural media (SINA-authored):
 *   - RIFF/WAVE PCM (mono, 8- or 16-bit) — Godot loads it at runtime with
 *     AudioStreamWAV.load_from_buffer (or imports it in the editor exporter).
 *   - PNG (8-bit RGBA, no interlace) with Node's zlib for the IDAT stream.
 * Both are deterministic: the same samples / pixels give the same bytes.
 */
import zlib from 'zlib';

export const SAMPLE_RATE = 22050;

/**
 * Encode float samples in [-1, 1] as a mono PCM WAV file. The data chunk is
 * kept at an even length (Godot's WAV parser expects RIFF word alignment).
 * 8-bit output uses a tiny deterministic dither so quiet passages do not buzz.
 */
export function encodeWav(samples: Float32Array, bits: 8 | 16 = 16, sampleRate = SAMPLE_RATE): Buffer {
  const bytesPerSample = bits / 8;
  let count = samples.length;
  if ((count * bytesPerSample) % 2 === 1) count += 1;
  const dataBytes = count * bytesPerSample;
  const out = Buffer.alloc(44 + dataBytes);
  out.write('RIFF', 0, 'ascii');
  out.writeUInt32LE(36 + dataBytes, 4);
  out.write('WAVE', 8, 'ascii');
  out.write('fmt ', 12, 'ascii');
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20); // PCM
  out.writeUInt16LE(1, 22); // mono
  out.writeUInt32LE(sampleRate, 24);
  out.writeUInt32LE(sampleRate * bytesPerSample, 28);
  out.writeUInt16LE(bytesPerSample, 32);
  out.writeUInt16LE(bits, 34);
  out.write('data', 36, 'ascii');
  out.writeUInt32LE(dataBytes, 40);
  let dither = 0x2545f491;
  const { imul, round } = Math;
  for (let i = 0; i < count; i += 1) {
    let v = i < samples.length ? samples[i] : 0;
    if (v > 1) v = 1;
    else if (v < -1) v = -1;
    if (bits === 16) {
      out.writeInt16LE(round(v * 32767), 44 + i * 2);
    } else {
      dither = (imul(dither, 1103515245) + 12345) >>> 0;
      const noise = ((dither >>> 16) / 65536 - 0.5) * 0.9;
      const q = round(128 + v * 127 + noise);
      out[44 + i] = q < 0 ? 0 : q > 255 ? 255 : q;
    }
  }
  return out;
}

/** Number of samples in a WAV produced by encodeWav. */
export function wavSampleCount(wav: Buffer): number {
  const bits = wav.readUInt16LE(34);
  return wav.readUInt32LE(40) / (bits / 8);
}

const CRC_TABLE = ((): Uint32Array => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/** An RGBA image: width × height pixels, 4 bytes each, row-major. */
export interface Bitmap { width: number; height: number; rgba: Uint8Array }

export function createBitmap(width: number, height: number): Bitmap {
  return { width, height, rgba: new Uint8Array(width * height * 4) };
}

export function encodePng(image: Bitmap): Buffer {
  const { width, height, rgba } = image;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0; // filter: none
    Buffer.from(rgba.buffer, rgba.byteOffset + y * width * 4, width * 4).copy(raw, y * (width * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Read width/height back from a PNG produced by encodePng (used by tests). */
export function pngSize(png: Buffer): { width: number; height: number } {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}
