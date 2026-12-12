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
  // Phase 1 genres (one Persian), built one after another under the same memory limit.
  const genres = [];
  for (const [jobId, prompt] of [
    ['docker-smoke-platformer-fa', 'یک بازی پلتفرمر در جنگل با ۸ دانه'],
    ['docker-smoke-shooter', 'A top-down space shooter with alien waves'],
    ['docker-smoke-runner', 'An endless runner in the desert'],
  ]) {
    const g = await runGodotGameJob({ jobId, userId: 'ci', input: { prompt }, providers: [], router: new Router(), report: () => undefined });
    const dir = path.join(layer.godot.workspace({ userId: 'ci' }, jobId).exportDir, 'web');
    genres.push({
      jobId, genre: g.metadata.genre, passed: g.metadata.selfTest.passed && g.metadata.soak.clean && fs.existsSync(path.join(dir, 'index.pck')),
      soak: { clean: g.metadata.soak.clean, frames: g.metadata.soak.frames, restarts: g.metadata.soak.restarts, maxFrameMs: g.metadata.soak.maxFrameMs, rssMb: g.metadata.soak.peakRssMb },
      buildScore: g.metadata.buildScore.score,
      selfTest: g.metadata.selfTest.markers.filter((m) => /AUTOTEST|HUD_READY/.test(m)), timings: g.metadata.timings, rssMb: g.metadata.selfTest.peakRssMb,
    });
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
