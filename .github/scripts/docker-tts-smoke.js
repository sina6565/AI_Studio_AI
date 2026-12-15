// Runs INSIDE the production container (piped via `docker exec -i ... node -`).
// Proves Piper Persian TTS works end to end in the image: the preloaded voice
// is present, GET /api/v1/tts/voices lists it, and POST /api/v1/tts/synthesize
// returns real WAV and MP3 audio for a Persian sentence. Never prints secrets.
const fs = require('fs');
const jwt = require('/app/node_modules/jsonwebtoken');

const base = `http://127.0.0.1:${process.env.PORT || 3000}/api/v1/tts`;
const text = 'سلام! به استودیوی هوش مصنوعی سینا خوش آمدید.';

(async () => {
  const voiceFile = '/app/piper-voices/fa_IR-amir-medium.onnx';
  if (!fs.existsSync(voiceFile)) throw new Error('preloaded Persian voice is missing from the image');

  const voices = await (await fetch(`${base}/voices`)).json();
  if (!voices.data?.piperAvailable) throw new Error('Piper is not available in the image');
  const amir = voices.data.voices.find((v) => v.id === 'fa_IR-amir-medium');
  if (!amir?.enabled || !amir.downloaded) throw new Error(`amir voice not enabled/cached: ${JSON.stringify(amir)}`);

  const token = jwt.sign({ userId: 'ci-tts', email: 'ci@example.com', role: 'user' }, process.env.JWT_SECRET, { expiresIn: '5m' });
  for (const format of ['wav', 'mp3']) {
    const started = Date.now();
    const res = await fetch(`${base}/synthesize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text, format }),
    });
    const audio = Buffer.from(await res.arrayBuffer());
    if (res.status !== 200) throw new Error(`synthesize ${format} -> HTTP ${res.status}: ${audio.toString('utf8').slice(0, 300)}`);
    const magic = format === 'wav' ? audio.toString('ascii', 0, 4) === 'RIFF' : (audio.toString('ascii', 0, 3) === 'ID3' || audio[0] === 0xff);
    if (!magic || audio.length < 2000) throw new Error(`synthesize ${format} returned ${audio.length} bytes without a valid header`);
    console.log(`[docker-tts] ${format}: ${audio.length} bytes, provider=${res.headers.get('x-tts-provider')}, voice=${res.headers.get('x-tts-voice')}, piper=${res.headers.get('x-tts-latency-ms')}ms, request=${Date.now() - started}ms`);
  }
  console.log('[docker-tts] OK');
})().catch((error) => {
  console.error('[docker-tts] FAILED:', error.message);
  process.exit(1);
});
