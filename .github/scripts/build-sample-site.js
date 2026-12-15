// Builds a fixed sample site with Website Builder v2's sandbox (tsc + esbuild
// from backend/website-template) and prints the dist folder path. No network,
// no AI provider. Used by the non-blocking release-exposure audit in CI.
// Usage: node .github/scripts/build-sample-site.js <outDir>
const path = require('path');
const fs = require('fs');
const { SandboxBuilder } = require(path.resolve(__dirname, '../../backend/dist/website/v2/SandboxBuilder'));

(async () => {
  const outDir = path.resolve(process.argv[2] || 'sample-site');
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const builder = new SandboxBuilder();
  if (!builder.isAvailable()) throw new Error('website template is not installed (npm ci --prefix backend/website-template)');
  const files = {
    'src/App.tsx': [
      "import { useState } from 'react';",
      'export default function App() {',
      '  const [count, setCount] = useState(0);',
      '  return (',
      '    <main>',
      '      <h1>SINA sample site</h1>',
      '      <p>Release-exposure audit fixture.</p>',
      '      <button onClick={() => setCount(count + 1)}>Clicked {count} times</button>',
      '    </main>',
      '  );',
      '}',
      '',
    ].join('\n'),
    'src/styles.css': 'body { margin: 0; font-family: system-ui, sans-serif; }\nmain { padding: 2rem; }\n',
  };
  const result = await builder.build(files, { siteName: 'Sample', tagline: 'CI fixture', language: 'en' }, outDir);
  if (!result.ok) {
    console.error(JSON.stringify({ ok: result.ok, stage: result.stage, errors: result.errors }));
    process.exit(1);
  }
  const distDir = result.distDir || outDir;
  if (!fs.existsSync(path.join(distDir, 'index.html'))) throw new Error('index.html missing from build output');
  console.log(distDir);
})().catch((error) => { console.error(error); process.exit(1); });
