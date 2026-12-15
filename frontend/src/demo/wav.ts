/** Minimal PCM WAV reader for the demo's waveform bars (8-bit unsigned or 16-bit signed, any channel count). */
export function wavPeaks(buffer: ArrayBuffer, bars = 64): number[] {
  const view = new DataView(buffer);
  if (buffer.byteLength < 44 || view.getUint32(0, false) !== 0x52494646 || view.getUint32(8, false) !== 0x57415645) return [];
  let offset = 12;
  let bits = 16;
  let channels = 1;
  let dataStart = -1;
  let dataLength = 0;
  while (offset + 8 <= buffer.byteLength) {
    const id = view.getUint32(offset, false);
    const size = view.getUint32(offset + 4, true);
    if (id === 0x666d7420) { // "fmt "
      channels = view.getUint16(offset + 10, true) || 1;
      bits = view.getUint16(offset + 22, true);
    } else if (id === 0x64617461) { // "data"
      dataStart = offset + 8;
      dataLength = Math.min(size, buffer.byteLength - dataStart);
      break;
    }
    offset += 8 + size + (size % 2);
  }
  if (dataStart < 0 || (bits !== 8 && bits !== 16)) return [];
  const bytesPerFrame = (bits / 8) * channels;
  const frames = Math.floor(dataLength / bytesPerFrame);
  if (frames === 0) return [];
  const per = Math.max(1, Math.floor(frames / bars));
  const peaks: number[] = [];
  for (let b = 0; b < bars; b += 1) {
    let peak = 0;
    const start = b * per;
    const end = Math.min(frames, start + per);
    // Sample at most ~400 frames per bar: plenty for a visual, cheap on phones.
    const step = Math.max(1, Math.floor((end - start) / 400));
    for (let f = start; f < end; f += step) {
      const at = dataStart + f * bytesPerFrame;
      const v = bits === 8 ? (view.getUint8(at) - 128) / 128 : view.getInt16(at, true) / 32768;
      const a = Math.abs(v);
      if (a > peak) peak = a;
    }
    peaks.push(Math.min(1, peak));
  }
  const max = Math.max(...peaks, 0.0001);
  return peaks.map((p) => Math.round((p / max) * 1000) / 1000);
}
