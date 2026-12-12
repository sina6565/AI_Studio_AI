// Runs INSIDE the Godot image (piped via `docker exec -i ... node -`), or on a CI
// runner with BACKEND_DIST=backend/dist and GODOT_HOME set.
// One prompt -> Godot project -> headless self-test -> web export, with no AI
// provider and no network, then prints timings, sizes and the cgroup memory peak.
const fs = require('fs');
const path = require('path');

const DIST = path.resolve(process.env.BACKEND_DIST || '/app/dist');
const { runGodotGameJob } = require(path.join(DIST, 'game/godot/runner'));
const { getEngineLayer } = require(path.join(DIST, 'engine'));
const { Router } = require(path.join(DIST, 'routing/Router'));

function readCgroup(file) {
  try { return fs.readFileSync(path.join('/sys/fs/cgroup', file), 'utf8').trim(); } catch { return null; }
}

(async () => {
  const layer = getEngineLayer();
  const health = await layer.godot.health();
  if (!health.ok) throw new Error('Godot not healthy in image: ' + JSON.stringify(health));
  const output = await runGodotGameJob({
    jobId: 'docker-smoke-1', userId: 'ci', input: { prompt: 'A neon cyber city where I collect 12 data chips before time runs out' },
    providers: [], router: new Router(), report: () => undefined,
  });
  const webDir = path.join(layer.godot.workspace({ userId: 'ci' }, 'docker-smoke-1').exportDir, 'web');
  // Every registered genre, from the genre registry's own sample prompts (English + Persian),
  // built one after another under the same memory limit. Adding a genre to the registry adds it here.
  const { GENRE_REGISTRY } = require(path.join(DIST, 'game/godot/genres/registry'));
  const only = (process.env.SMOKE_GENRES || '').split(',').filter(Boolean);
  const genres = [];
  for (const def of GENRE_REGISTRY) {
    if (only.length && !only.includes(def.id)) continue;
    for (const [lang, prompt] of [['en', def.samples.en], ['fa', def.samples.fa]]) {
      const jobId = `docker-smoke-${def.id.replace(/_/g, '-')}${lang === 'fa' ? '-fa' : ''}`;
      const started = Date.now();
      let entry;
      try {
        const g = await runGodotGameJob({ jobId, userId: 'ci', input: { prompt, genre: def.id }, providers: [], router: new Router(), report: () => undefined });
        const dir = path.join(layer.godot.workspace({ userId: 'ci' }, jobId).exportDir, 'web');
        const detected = require(path.join(DIST, 'game/godot/gamePlan')).detectGenre(prompt);
        entry = {
          jobId, genre: g.metadata.genre, lang, detected, ms: Date.now() - started,
          passed: g.metadata.genre === def.id && detected === def.id && g.metadata.selfTest.passed && fs.existsSync(path.join(dir, 'index.pck'))
            && g.metadata.selfTest.markers.some((m) => m.startsWith(def.passMarker)) && g.metadata.soak.clean,
          // Phase 2 soak gate (genres without a soak probe report skipped) and build score.
          soak: { clean: g.metadata.soak.clean, skipped: g.metadata.soak.skipped, frames: g.metadata.soak.frames, restarts: g.metadata.soak.restarts, maxFrameMs: g.metadata.soak.maxFrameMs, rssMb: g.metadata.soak.peakRssMb },
          buildScore: g.metadata.buildScore.score,
          selfTest: g.metadata.selfTest.markers.filter((m) => /AUTOTEST|HUD_READY/.test(m)), rssMb: g.metadata.selfTest.peakRssMb,
          exportRssMb: g.metadata.exportCheck.peakRssMb, layout: g.metadata.layout, repairs: g.metadata.repairs,
        };
      } catch (error) {
        entry = { jobId, genre: def.id, lang, passed: false, error: String(error && error.message || error).slice(0, 400), diagnostics: (error && error.diagnostics || []).slice(0, 5) };
      }
      genres.push(entry);
    }
  }
  const ok = fs.existsSync(path.join(webDir, 'index.html')) && fs.existsSync(path.join(webDir, 'index.pck')) && output.metadata.selfTest.passed
    && output.metadata.soak.clean
    && genres.every((g) => g.passed);
  const peak = readCgroup('memory.peak');
  console.log(JSON.stringify({
    ok, webDir, engine: output.metadata.engineVersion, sandbox: output.metadata.sandbox, selfTest: output.metadata.selfTest.markers,
    timings: output.metadata.timings, godotPeakRssMb: output.metadata.exportCheck.peakRssMb, genres,
    nodeRssMb: Math.round(process.memoryUsage().rss / 1048576),
    containerMemoryPeakMb: peak ? Math.round(Number(peak) / 1048576) : null,
    containerMemoryMaxMb: readCgroup('memory.max'),
  }));
  if (!ok) process.exit(1);
})().catch((error) => { console.error(error); process.exit(1); });
