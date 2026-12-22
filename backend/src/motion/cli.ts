/**
 * SINA AI STUDIO - motion graphics CLI (internal: the site's own promo loops).
 *
 *   node dist/motion/cli.js --spec ../docs/promo/motion/launch-en.json --out out/launch-en.mp4 \
 *        [--brand-mark ../frontend/public/brand/sina-mark-512.webp] [--quality looks] [--html-only DIR]
 *   node dist/motion/cli.js --prompt "Launch teaser for SINA AI STUDIO" --out out/teaser.mp4 [--aspect 9:16] [--music none]
 *
 * Needs the `hyperframes` CLI (pinned 0.10.62, Apache-2.0) and ffmpeg; a
 * --prompt run plans with the deterministic planner (no provider keys here).
 * This tool ignores MOTION_GRAPHICS_ENABLED: it is for the owner, not users.
 */
import fs from 'fs';
import path from 'path';
import { composeMotionHtml, FONT_FILE } from './composer';
import { fallbackSpec } from './planner';
import { checkMotionTools, motionConfigFromEnv, renderMotion } from './renderer';
import { buildSoundtrack } from './soundtrack';
import { MOTION_ASPECTS, MotionAspect, parseMotionSpec } from './schema';

function args(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const key = argv[i];
    if (!key.startsWith('--')) continue;
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key.slice(2)] = 'true';
    else { out[key.slice(2)] = next; i += 1; }
  }
  return out;
}

async function main(): Promise<void> {
  const a = args(process.argv.slice(2));
  if (!a.spec && !a.prompt) throw new Error('Pass --spec <file.json> or --prompt "<text>"');
  let spec;
  if (a.spec) {
    const parsed = parseMotionSpec(JSON.parse(fs.readFileSync(a.spec, 'utf8')));
    if (!parsed.ok) throw new Error(`Invalid spec ${a.spec}: ${parsed.errors.join('; ')}`);
    spec = parsed.spec;
  } else {
    const aspect = (MOTION_ASPECTS as readonly string[]).includes(a.aspect) ? (a.aspect as MotionAspect) : undefined;
    spec = fallbackSpec(a.prompt, { aspect, durationSec: a.duration ? Number(a.duration) : undefined, musicSource: (a.music as any) || undefined });
  }
  if (a.music && ['procedural', 'acestep', 'none'].includes(a.music)) spec = { ...spec, music: { ...spec.music, source: a.music as any } };

  const brandName = a['brand-mark'] ? `brand-mark${path.extname(a['brand-mark']).toLowerCase() || '.png'}` : undefined;
  const composition = composeMotionHtml(spec, { brandMarkFile: brandName, seed: a.seed || path.basename(a.out || a.spec || 'sina') });
  const extraFiles = brandName ? [{ name: brandName, data: fs.readFileSync(a['brand-mark']) }] : [];
  const cfg = motionConfigFromEnv();
  if (a.quality && ['draft', 'looks', 'delivery'].includes(a.quality)) cfg.quality = a.quality as any;

  if (a['html-only']) {
    const dir = path.resolve(a['html-only']);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), composition.html);
    if (cfg.fontPath) fs.copyFileSync(cfg.fontPath, path.join(dir, FONT_FILE));
    for (const f of extraFiles) fs.writeFileSync(path.join(dir, f.name), f.data);
    console.log(JSON.stringify({ wrote: dir, durationSec: composition.durationSec, width: composition.width, height: composition.height }));
    return;
  }
  if (!a.out) throw new Error('Pass --out <file.mp4>');
  const tools = await checkMotionTools(cfg);
  if (!tools.hyperframes || !tools.ffmpeg) throw new Error(`Render tools missing: ${JSON.stringify(tools)}`);
  if (!tools.font) console.warn('warning: Vazirmatn font not found (set MOTION_FONT_PATH); Persian text may fall back to a system font');
  const soundtrack = await buildSoundtrack(spec, { seed: a.seed || path.basename(a.out) });
  const result = await renderMotion({ composition, soundtrack: soundtrack ? { data: soundtrack.data, ext: soundtrack.ext } : null, extraFiles, outFile: path.resolve(a.out), cfg });
  fs.writeFileSync(`${path.resolve(a.out)}.spec.json`, JSON.stringify(spec, null, 2));
  console.log(JSON.stringify({ ...result, durationSec: composition.durationSec, width: composition.width, height: composition.height, music: soundtrack ? soundtrack.source : 'none', tools }));
}

main().catch((error) => {
  console.error(`motion cli: ${(error as Error).message}`);
  process.exit(1);
});
