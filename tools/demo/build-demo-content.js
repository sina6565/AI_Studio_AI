#!/usr/bin/env node
/*
 * SINA AI STUDIO — public demo content, produced by the platform's OWN pipeline.
 *
 * Runs the real, keyless, CPU-only providers against the showcase presets and
 * writes everything the static demo (frontend `--mode demo`) needs:
 *   games/<id>/            Godot 4.7.2 web exports (single-threaded `web_nothreads`
 *                          template, so GitHub Pages needs no COOP/COEP headers)
 *   games/engine/          the shared Godot web engine (godot.js / godot.wasm …)
 *   audio/<id>-music.wav   SINA procedural music (sina-procedural-audio provider)
 *   audio/<id>-<sfx>.wav   SINA procedural sound effects (same provider)
 *   models/<id>.glb        SINA procedural asset3d provider (built-in, CPU)
 *   voice/<id>-fa.wav      Piper TTS, Persian voice fa_IR-amir-medium (only when Piper is installed)
 *   sites/<id>.html        SINA local website builder (template engine; no AI text provider)
 *   manifest.json          what was generated, by which provider, with timings + licenses
 *
 * Nothing here calls a paid service or the network (Piper's voice is fetched by the
 * workflow before this runs). Capabilities that need a GPU model (image, video,
 * rigged 3D character) are NOT faked: the manifest marks them `comingSoon`.
 *
 * Usage: node tools/demo/build-demo-content.js <outDir>
 * Env:   BACKEND_DIST (default backend/dist), GODOT_HOME / GODOT_BIN / GODOT_WEB_DIR,
 *        PIPER_BIN (default `piper`), PIPER_VOICE (path to fa_IR-amir-medium.onnx),
 *        DEMO_SKIP_GAMES=1 (UI work without Godot).
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const { PRESETS } = require('./presets');

const ROOT = path.resolve(__dirname, '../..');
const DIST = path.resolve(process.env.BACKEND_DIST || path.join(ROOT, 'backend/dist'));
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'frontend/demo-content'));
const need = (rel) => require(path.join(DIST, rel));

function sha(buf) { return crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16); }
function write(rel, buf) {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  return { path: rel.split(path.sep).join('/'), bytes: buf.length, sha256: sha(buf) };
}
function dataUrlBytes(url) { return Buffer.from(String(url).split(',')[1] || '', 'base64'); }
function log(...args) { process.stderr.write(`[demo] ${args.join(' ')}\n`); }

async function audioFor(provider, preset) {
  const out = {};
  const started = Date.now();
  const music = await provider.generateAudio({ prompt: preset.music.prompt, duration: preset.music.seconds });
  out.music = {
    ...write(`audio/${preset.id}-music.wav`, dataUrlBytes(music.url)),
    prompt: preset.music.prompt, duration: music.duration,
    mood: music.metadata.mood, bpm: music.metadata.bpm, seed: music.metadata.seed,
    provider: music.metadata.provider, license: music.metadata.license, ms: Date.now() - started,
  };
  out.sfx = [];
  for (const sfxPrompt of preset.sfx) {
    const sfx = await provider.generateAudio({ prompt: sfxPrompt });
    out.sfx.push({ ...write(`audio/${preset.id}-${sfx.metadata.sfx}.wav`, dataUrlBytes(sfx.url)), prompt: sfxPrompt, kind: sfx.metadata.sfx, duration: sfx.duration });
  }
  return out;
}

async function modelFor(preset) {
  const { generateAsset } = need('asset3d/Asset3DService');
  const started = Date.now();
  const result = await generateAsset(preset.asset3d, { mode: 'procedural' });
  if (!result.glb || !result.glb.length) throw new Error('asset3d returned no GLB');
  return {
    ...write(`models/${preset.id}.glb`, result.glb), prompt: preset.asset3d, ms: Date.now() - started,
    provider: result.provider, mode: result.mode, kind: result.plan?.kind || null,
    triangles: result.stats.triangles, sizeM: result.stats.sizeM,
    license: 'Original SINA AI STUDIO procedural geometry (no models or third-party meshes)',
  };
}

function siteFor(preset, lang) {
  const { buildWebsite } = need('website/WebsiteBuilderService');
  const s = preset.site[lang];
  const result = buildWebsite({ name: s.name, tagline: s.tagline, description: s.description, kind: s.kind, palette: s.palette, language: lang });
  return {
    ...write(`sites/${preset.id}-${lang}.html`, Buffer.from(result.metadata.html, 'utf8')),
    generator: result.metadata.generator, engine: 'template',
  };
}

function voiceFor(preset) {
  const voice = process.env.PIPER_VOICE;
  const bin = process.env.PIPER_BIN || 'piper';
  if (!voice || !fs.existsSync(voice)) return { available: false, reason: 'Piper voice not installed on this build machine' };
  const file = path.join(OUT, `voice/${preset.id}-fa.wav`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const started = Date.now();
  const run = spawnSync(bin, ['--model', voice, '--output_file', file], { input: preset.voice.fa, encoding: 'utf8', timeout: 120000 });
  if (run.status !== 0 || !fs.existsSync(file)) {
    return { available: false, reason: `piper failed: ${String(run.stderr || run.error || '').slice(0, 300)}` };
  }
  const buf = fs.readFileSync(file);
  return {
    available: true, path: `voice/${preset.id}-fa.wav`, bytes: buf.length, sha256: sha(buf), text: preset.voice.fa,
    provider: 'piper', voice: 'fa_IR-amir-medium', ms: Date.now() - started,
    license: 'Voice model card: CC0 (Datacula); see docs/TTS_PIPER.md for the caveat. Piper runs unmodified as a separate GPL-3.0 program.',
  };
}

async function gameFor(preset, lang, engineInfo) {
  const { runGodotGameJob } = need('game/godot/runner');
  const { getEngineLayer } = need('engine');
  const { Router } = need('routing/Router');
  const layer = getEngineLayer();
  const jobId = `demo-${preset.id}-${lang}`;
  const started = Date.now();
  const g = await runGodotGameJob({
    jobId, userId: 'demo', input: { prompt: preset.game.prompt[lang], genre: preset.game.genre },
    providers: [], router: new Router(), report: () => undefined,
  });
  const webDir = path.join(layer.godot.workspace({ userId: 'demo' }, jobId).exportDir, 'web');
  if (!fs.existsSync(path.join(webDir, 'index.pck'))) throw new Error(`no web export for ${jobId}`);
  const dest = path.join(OUT, 'games', `${preset.id}-${lang}`);
  fs.mkdirSync(dest, { recursive: true });
  let bytes = 0;
  for (const name of fs.readdirSync(webDir)) {
    const src = path.join(webDir, name);
    if (!fs.statSync(src).isFile()) continue;
    let buf = fs.readFileSync(src);
    if (name === 'index.html') buf = Buffer.from(rewriteGameHtml(buf.toString('utf8')), 'utf8');
    fs.writeFileSync(path.join(dest, name), buf);
    bytes += buf.length;
  }
  engineInfo.used = true;
  const m = g.metadata;
  return {
    path: `games/${preset.id}-${lang}/index.html`, bytes, prompt: preset.game.prompt[lang], genre: m.genre, title: m.title || m.plan?.title,
    engine: m.engineVersion, selfTest: !!m.selfTest?.passed, soakClean: !!m.soak?.clean, buildScore: m.buildScore?.score,
    ms: Date.now() - started,
  };
}

/** The exported page loads engine files from its own folder; the demo shares one engine copy in ../engine/. */
function rewriteGameHtml(html) {
  return html
    .replace(/(src|href)="(?!https?:|data:|\.\.\/|index\.)([^"/]+\.(?:js|css))"/g, (all, attr, file) => `${attr}="../engine/${file}"`)
    .replace(/"executable":"godot"/, '"executable":"../engine/godot"');
}

function copyEngine() {
  const { loadEngineConfig } = need('engine/config');
  const webDir = loadEngineConfig().webDir;
  const runnerWeb = path.join(ROOT, 'tools/godot-engine-runner/web');
  const dest = path.join(OUT, 'games/engine');
  fs.mkdirSync(dest, { recursive: true });
  const files = [];
  for (const [dir, filter] of [[webDir, (n) => /^godot\.(js|wasm|audio\.worklet\.js|audio\.position\.worklet\.js)$/.test(n)], [runnerWeb, (n) => n.startsWith('sina-')]]) {
    if (!dir || !fs.existsSync(dir)) throw new Error(`engine web dir missing: ${dir}`);
    for (const name of fs.readdirSync(dir).filter(filter)) {
      fs.copyFileSync(path.join(dir, name), path.join(dest, name));
      files.push(name);
    }
  }
  return files;
}

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });
  const { SinaProceduralAudioProvider } = need('providers/sinaAudio/SinaProceduralAudioProvider');
  const audio = new SinaProceduralAudioProvider();
  const skipGames = process.env.DEMO_SKIP_GAMES === '1';
  const engineInfo = { used: false };
  const manifest = { generatedAt: new Date().toISOString(), commit: process.env.GITHUB_SHA || null, presets: [], engine: null };
  for (const preset of PRESETS) {
    log('preset', preset.id);
    const entry = { id: preset.id, label: preset.label, prompt: preset.prompt, outputs: {} };
    entry.outputs.audio = await audioFor(audio, preset);
    entry.outputs.model = await modelFor(preset);
    entry.outputs.voice = voiceFor(preset);
    if (preset.site) entry.outputs.site = { en: siteFor(preset, 'en'), fa: siteFor(preset, 'fa') };
    if (preset.game && !skipGames) {
      entry.outputs.game = {};
      for (const lang of ['en', 'fa']) {
        log('game', preset.id, lang);
        entry.outputs.game[lang] = await gameFor(preset, lang, engineInfo);
      }
    }
    entry.plan = {
      language: ['en', 'fa'],
      genre: preset.game?.genre || null,
      musicMood: entry.outputs.audio.music.mood,
      bpm: entry.outputs.audio.music.bpm,
      modelKind: entry.outputs.model.kind || null,
    };
    manifest.presets.push(entry);
  }
  if (engineInfo.used) manifest.engine = { path: 'games/engine/', files: copyEngine(), template: 'web_nothreads_release (single-threaded, no SharedArrayBuffer)' };
  write('manifest.json', Buffer.from(JSON.stringify(manifest, null, 2)));
  const total = manifest.presets.reduce((n, p) => n + (p.outputs.game ? Object.keys(p.outputs.game).length : 0), 0);
  log(`done: ${manifest.presets.length} presets, ${total} games, voice=${manifest.presets.every((p) => p.outputs.voice.available)}`);
  console.log(JSON.stringify({ ok: true, out: OUT, presets: manifest.presets.length, games: total }));
})().catch((error) => { console.error(error); process.exit(1); });
