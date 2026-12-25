import { timingSafeEqual } from 'crypto';
import { Router, Request, Response } from 'express';
import { getDatabaseStatus } from '../../database/connection';
import registry from '../../providers/registry';
import jobQueueProcessor from '../../jobs/JobQueueProcessor';
import { getEngineLayer } from '../../engine';

const router = Router();

/**
 * Liveness probe: the process is running and able to serve HTTP.
 * Must never depend on external services, so a platform health check can
 * pass even while MongoDB/Redis are still starting or unavailable.
 */
const liveness = (_req: Request, res: Response): void => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), version: '1.0.0' });
};

/**
 * Readiness probe: critical dependencies are usable.
 * MongoDB is required for persistence, so readiness fails (503) while it is
 * down instead of falsely reporting the whole application as healthy.
 */
const readiness = (_req: Request, res: Response): void => {
  const db = getDatabaseStatus();
  const ready = db.connected;
  res.status(ready ? 200 : 503).json({
    status: ready ? 'ready' : 'not_ready',
    timestamp: new Date().toISOString(),
    database: { connected: db.connected, state: db.details?.state },
  });
};

router.get('/', liveness);
router.get('/live', liveness);
router.get('/ready', readiness);
/**
 * Production exposure (2026-12-25 lockdown): the full report names the MongoDB
 * host, database and collection count and every AI provider that has a key.
 * In production it is only returned with `x-health-token: $HEALTH_DETAILED_TOKEN`;
 * everyone else gets the redacted report (status, database connected/state,
 * queue mode and the engine status the deploy smoke tests read).
 */
function canSeeFullHealth(req: Request): boolean {
  if ((process.env.NODE_ENV || 'development') !== 'production') return true;
  const want = String(process.env.HEALTH_DETAILED_TOKEN || '');
  const got = String(req.get('x-health-token') || '');
  if (want.length < 16 || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

router.get('/detailed', async (req: Request, res: Response) => {
  const db = getDatabaseStatus();
  const [providers, queue] = await Promise.all([
    registry.getStatus(),
    Promise.resolve(jobQueueProcessor.getConnectionStatus()),
  ]);
  // Engine status never affects health; it only says whether one-prompt games
  // get a Godot web build here or the scene-viewer fallback.
  let engines: Record<string, unknown> = {};
  try {
    const layer = getEngineLayer();
    engines = {
      godot4: {
        installed: !!layer.config.godotBin,
        webExportReady: layer.godotWebReady,
        exportMode: layer.config.exportMode,
        modelScripts: layer.config.allowModelScripts,
        ...(layer.godotWebReady ? await layer.godot.health() : {}),
      },
    };
  } catch {
    engines = { godot4: { installed: false } };
  }
  // Persian TTS: local `piper`, the remote engine container, or off.
  const piper = registry.getPiper();
  engines.piper = piper ? { available: true, mode: piper.getMode() } : { available: false, mode: 'off' };
  const healthy = db.connected;
  if (!canSeeFullHealth(req)) {
    res.status(healthy ? 200 : 503).json({
      status: healthy ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      database: { connected: db.connected, state: db.details?.state },
      queue: { mode: (queue as { mode?: string }).mode, connected: (queue as { connected?: boolean }).connected },
      engines,
      redacted: true,
    });
    return;
  }
  res.status(healthy ? 200 : 503).json({
    status: healthy ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    database: db,
    providers,
    queue,
    engines,
  });
});

export default router;
