// Build the showcase sites with Website Builder v2 (real sandbox: tsc + esbuild,
// mock text provider, no network). Usage:
//   node tools/website-showcase/build.js <outRoot> [backendDist]
// Writes <outRoot>/<name>/ (static site) and prints a JSON summary.
'use strict';
const fs = require('fs');
const path = require('path');
const { createShowcaseGenerate } = require('./showcase');

const SITES = [
  { name: 'en-startup', lang: 'en', theme: 'startup', heroVariant: 'split' },
  { name: 'en-luxury', lang: 'en', theme: 'luxury', heroVariant: 'image' },
  { name: 'fa-persian-minimal', lang: 'fa', theme: 'persian-minimal', heroVariant: 'split', location: { label: 'شیراز، خیابان زند', lat: 29.6107, lon: 52.5425 } },
];

(async () => {
  const outRoot = path.resolve(process.argv[2] || 'showcase-out');
  const dist = path.resolve(process.argv[3] || path.join(__dirname, '../../backend/dist'));
  const { WebsiteV2Service } = require(path.join(dist, 'website/v2/WebsiteV2Service'));
  const { SandboxBuilder } = require(path.join(dist, 'website/v2/SandboxBuilder'));
  const builder = new SandboxBuilder();
  if (!builder.isAvailable()) throw new Error('website template is not installed (npm ci --prefix backend/website-template)');
  const only = process.env.SHOWCASE_ONLY ? process.env.SHOWCASE_ONLY.split(',') : null;
  const summary = [];
  for (const site of SITES) {
    if (only && !only.includes(site.name)) continue;
    const { generate, calls } = createShowcaseGenerate(site.lang, { heroVariant: site.heroVariant });
    const service = new WebsiteV2Service(generate, builder, { providerRetryDelayMs: 0, maxRepairs: 0 });
    const outDir = path.join(outRoot, site.name);
    const prompt = site.lang === 'fa' ? 'یک وب‌سایت برای کافه نور، کافه‌ای روی بام در شیراز' : 'A website for Lumen Roasters, a Portland coffee roastery';
    const brief = { theme: site.theme, ...(site.location ? { location: site.location } : {}) };
    const started = Date.now();
    const result = await service.create(prompt, site.lang, outDir, async () => undefined, brief);
    fs.writeFileSync(path.join(outRoot, site.name + '.plan.json'), JSON.stringify(result.plan, null, 2));
    summary.push({ name: site.name, ok: result.build.ok, ms: Date.now() - started, distBytes: result.build.distBytes, calls, files: Object.keys(result.files).length });
  }
  console.log(JSON.stringify(summary, null, 2));
})().catch((error) => { console.error(error && error.details ? JSON.stringify(error.details).slice(0, 3000) : error); process.exit(1); });
