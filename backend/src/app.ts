import fs from 'fs';
import path from 'path';
import express, { Express, Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { AppError } from './types/errors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import config from './config';
import logger from './utils/logger';
import authRoutes from './api/routes/auth';
import jobRoutes from './api/routes/jobs';
import userRoutes from './api/routes/users';
import projectRoutes from './api/routes/projects';
import generateRoutes from './api/routes/generate';
import healthRoutes from './api/routes/health';
import mcpRoutes from './mcp/router';
import studioMcpRoutes from './mcp/server/routes';
import cloudModelRoutes from './api/routes/cloudModels';
import game3DRoutes from './api/routes/game3d';
import websiteRoutes from './api/routes/website';
import ttsRoutes from './api/routes/tts';
import gameRoutes from './api/routes/game';
import assets3dRoutes from './api/routes/assets3d';
import motionRoutes from './api/routes/motion';
import creditsRoutes from './api/routes/credits';
import plansRoutes from './api/routes/plans';
import guideRoutes from './api/routes/guide';
import contactRoutes from './api/routes/contact';
import aiToolsRoutes from './api/routes/aiTools';
import waitlistRoutes from './api/routes/waitlist';
import videoRouterRoutes from './api/routes/video';
import telegramRoutes from './api/routes/telegram';
import gameLibraryRoutes from './api/routes/gameLibrary';

/**
 * Locate the built web frontend for single-container deployments.
 *
 * The production Docker image copies the Vite build next to the compiled
 * backend (`/app/public`). When no build is present (local API-only
 * development, automated tests) this returns null and the server behaves
 * exactly as an API-only service, including the JSON probe at `/`.
 */
function resolveFrontendDist(): string | null {
  if (config.nodeEnv === 'test') return null;
  const candidates = [
    process.env.FRONTEND_DIST_DIR,
    path.join(__dirname, '..', 'public'),
    path.join(__dirname, '..', '..', 'frontend', 'dist'),
    path.join(process.cwd(), 'frontend', 'dist'),
  ].filter((dir): dir is string => Boolean(dir));
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) return dir;
  }
  return null;
}

export function createApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  const allowedOrigins = config.cors.origin;
  const allowAllOrigins = allowedOrigins.includes('*');
  app.use(cors({ origin: (origin, callback) => {
    if (!origin || allowAllOrigins || allowedOrigins.includes(origin)) return callback(null, true);
    // A clean 403 (not a 500) for browsers on other sites; no CORS headers are sent.
    return callback(new AppError('CORS_ORIGIN_DENIED', 'Origin not allowed', 403));
  }, credentials: allowAllOrigins ? false : config.cors.credentials, methods: ['GET','POST','PUT','DELETE','PATCH','OPTIONS'], allowedHeaders: ['Content-Type','Authorization','X-Device-Id'] }));
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ limit: '10mb', extended: true }));
  app.use(compression());
  if (config.nodeEnv !== 'test') app.use(morgan('combined', { stream: { write: (msg) => logger.info(msg.trim()) } }));
  app.use('/api/', rateLimit({ windowMs: config.rateLimit.windowMs, max: config.rateLimit.maxRequests, standardHeaders: true, legacyHeaders: false }));
  // Root-level probes (liveness + readiness) plus the versioned API health.
  app.use('/health', healthRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/health`, healthRoutes);
  // Built web frontend shipped in the production image, if any. Health
  // probes above are unaffected; liveness should target `/health`
  // (see docs/OPERATIONS.md).
  const frontendDist = resolveFrontendDist();
  // Root endpoint. Many deployment platforms (including SnapDeploy) probe `/`
  // by default; returning a cheap 200 here avoids a failed health check even
  // though the API itself lives under /api/v1 and /health. When the built
  // frontend is present, `/` serves the homepage (still a 200).
  app.get('/', (_req, res) => {
    if (frontendDist) {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(frontendDist, 'index.html'));
      return;
    }
    res.json({
      status: 'ok',
      service: 'ai-platform-backend',
      version: '1.0.0',
      health: '/health',
    });
  });
  // Authentication endpoints get a stricter limit than the general API limiter
  // so credential stuffing is throttled without affecting normal API usage.
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      success: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many authentication attempts. Please try again later.',
      },
    },
  });
  app.use(`${config.apiPrefix}/${config.apiVersion}/auth`, authLimiter, authRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/jobs`, jobRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/users`, userRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/projects`, projectRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/generate`, generateRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/mcp`, mcpRoutes);
  // SINA as an MCP server for external agents (off unless SINA_MCP_SERVER_ENABLED=true; docs/MCP.md).
  app.use(`${config.apiPrefix}/${config.apiVersion}/studio-mcp`, studioMcpRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/models`, cloudModelRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/game3d`, game3DRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/website`, websiteRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/tts`, ttsRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/game`, gameRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/assets3d`, assets3dRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/motion`, motionRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/credits`, creditsRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/plans`, plansRoutes);
  // Telegram channel discount for Plus (off unless TELEGRAM_BOT_TOKEN + TELEGRAM_CHANNEL_ID): docs/TELEGRAM_DISCOUNT.md
  app.use(`${config.apiPrefix}/${config.apiVersion}/telegram`, telegramRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/guide`, guideRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/contact`, contactRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/ai-tools`, aiToolsRoutes);
  app.use(`${config.apiPrefix}/${config.apiVersion}/waitlist`, waitlistRoutes);
  // SINA Video Router (VIDEO_ROUTER_ENABLED, off by default): free hosted video engines, docs/VIDEO_ROUTER.md
  app.use(`${config.apiPrefix}/${config.apiVersion}/video`, videoRouterRoutes);
  // SINA Game Library (GAME_LIBRARY_ENABLED, default true): read-only CC0 asset catalog, docs/GAME_LIBRARY.md
  app.use(`${config.apiPrefix}/${config.apiVersion}/game-library`, gameLibraryRoutes);
  // Static frontend assets + SPA fallback. Registered after every API and
  // probe route, and never swallows `/api` or `/health` paths, so API 404s
  // keep returning JSON exactly as before.
  if (frontendDist) {
    app.use(
      express.static(frontendDist, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
        },
      }),
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/health')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
    logger.info(`Serving built frontend from ${frontendDist}`);
  }
  app.use((_req, res) => res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Route not found' } }));
  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const statusCode = err.statusCode || err.status || 500;
    // Foreign-origin probes are routine: one short line, no stack trace.
    if (err.code === 'CORS_ORIGIN_DENIED') logger.warn('CORS origin denied');
    else logger.error('Unhandled error', err);
    res.status(statusCode).json({ success: false, error: { code: err.code || 'INTERNAL_SERVER_ERROR', message: config.nodeEnv === 'production' && statusCode === 500 ? 'Internal Server Error' : (err.message || 'Internal Server Error'), ...(err.publicDetails && err.details ? { details: err.details } : {}) } });
  });
  return app;
}

export default createApp();
