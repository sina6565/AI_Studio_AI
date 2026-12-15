// Runs INSIDE the production container (piped via `docker exec -i ... node -`).
// Proves Website Builder v2's sandbox (tsc + esbuild from /app/website-template)
// works on the image's OS/arch, with no network and no AI provider.
const os = require('os');
const path = require('path');
const fs = require('fs');
const { SandboxBuilder } = require('/app/dist/website/v2/SandboxBuilder');

(async () => {
  const builder = new SandboxBuilder();
  if (!builder.isAvailable()) throw new Error('website template is not installed in the image');
  const files = {
    'src/App.tsx': [
      "import { useState } from 'react';",
      'export default function App() {',
      '  const [n, setN] = useState(0);',
      '  return <main><h1>Docker smoke</h1><button onClick={() => setN(n + 1)}>{n}</button></main>;',
      '}',
      '',
    ].join('\n'),
    'src/styles.css': 'body { margin: 0; font-family: sans-serif; }\n',
  };
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smoke-site-'));
  const result = await builder.build(files, { siteName: 'Smoke', tagline: 'CI', language: 'en' }, outDir);
  console.log(JSON.stringify({ ok: result.ok, stage: result.stage, ms: result.durationMs, bytes: result.distBytes, errors: result.errors }));
  if (!result.ok) process.exit(1);
  if (!fs.existsSync(path.join(result.distDir || outDir, 'index.html'))) throw new Error('index.html missing from build output');
})().catch((error) => { console.error(error); process.exit(1); });
