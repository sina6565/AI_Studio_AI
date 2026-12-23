import fs from 'fs';
import path from 'path';
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';
import orchestrator from '../../orchestrator/Orchestrator';
import { Job } from '../../database/models';
import { AppError } from '../../types/errors';
import { JobType } from '../../types';
import { validateWithSchema } from '../../utils/validation';
import logger from '../../utils/logger';
import {
  confinedArtifactPath, jobDistDir, previewBasePath, previewCspFor, signPreviewToken, sourceZipFilename, verifyPreviewToken, writeSourceZip,
} from '../../website/v2/artifacts';
import { SandboxBuilder } from '../../website/v2/SandboxBuilder';
import { WEBSITE_V2_ENGINE, textEditSchema } from '../../website/v2/types';
import { SECTION_KINDS, SITE_TYPES, WEBSITE_THEMES } from '../../website/v2/themes';
import { designDirections } from '../../website/v2/directions';
import { consumeQuota } from '../../monetization/quota';

/**
 * Website Builder v2 artifact routes.
 *
 * - GET  /:jobId/preview-url  (auth)  short-lived tokenized preview URL
 * - GET  /preview/:jobId/:token/*     serves the built static site (token in path so iframes work)
 * - GET  /:jobId/source.zip   (auth)  exportable Vite + React + TS project
 * - POST /:jobId/edit         (auth)  queue an iterative edit as a new job
 */

const router = Router();

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

async function loadOwnedV2Job(jobId: string, userId: string): Promise<any> {
  const job: any = await Job.findById(jobId);
  if (!job) throw new AppError('JOB_NOT_FOUND', 'Job not found', 404);
  if (job.userId !== userId) throw new AppError('FORBIDDEN', 'You do not have access to this job', 403);
  if (job.output?.metadata?.engine !== WEBSITE_V2_ENGINE || job.status !== 'completed') {
    throw new AppError('NOT_A_V2_WEBSITE', 'This job is not a completed AI-generated website', 400);
  }
  return job;
}

/** Rebuild dist from stored source when local disk was wiped (no LLM call). */
async function ensureDist(job: any): Promise<string> {
  const distDir = jobDistDir(String(job._id || job.id));
  if (fs.existsSync(path.join(distDir, 'index.html'))) return distDir;
  const { plan, files } = job.output.metadata;
  const result = await new SandboxBuilder().build(files, plan, distDir);
  if (!result.ok) throw new AppError('PREVIEW_REBUILD_FAILED', 'Stored website source could not be rebuilt: ' + result.errors.slice(0, 2).join(' | '), 500);
  return distDir;
}

function previewCsp(req: Request): string {
  return previewCspFor(`${req.protocol}://${req.get('host')}`);
}

/** Builder options for the step-by-step UI (themes with swatches, section kinds, site types). Public, static. */
router.get('/options', (_req: Request, res: Response) => {
  res.json({
    success: true,
    data: {
      themes: Object.values(WEBSITE_THEMES).map((theme) => ({
        id: theme.id, palette: theme.palette, alt: theme.alt, fontStyle: theme.fontStyle, cardStyle: theme.cardStyle, heroVariant: theme.heroVariant,
      })),
      sections: SECTION_KINDS,
      siteTypes: SITE_TYPES,
    },
  });
});

/** Three design-direction cards for a site type; ?batch=N rotates to another batch. Public, static, free. */
router.get('/directions', (req: Request, res: Response) => {
  const siteType = String(req.query.siteType || 'other').slice(0, 30);
  const batch = Number.parseInt(String(req.query.batch ?? '0'), 10);
  res.json({ success: true, data: designDirections(siteType, Number.isFinite(batch) ? batch : 0) });
});

router.get('/preview/:jobId/:token', (req: Request, res: Response, next: NextFunction) => {
  // Relative asset URLs need the trailing slash (Express also routes "/x/" here).
  if (req.path.endsWith('/')) { next(); return; }
  res.redirect(301, `${req.baseUrl}/preview/${encodeURIComponent(req.params.jobId)}/${encodeURIComponent(req.params.token)}/`);
});

router.get('/preview/:jobId/:token/*', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { jobId, token } = req.params;
    if (!/^[A-Za-z0-9-]{1,64}$/.test(jobId) || !verifyPreviewToken(token, jobId)) {
      res.status(401).json({ success: false, error: { code: 'PREVIEW_TOKEN_INVALID', message: 'Preview link is invalid or expired' } });
      return;
    }
    const job: any = await Job.findById(jobId);
    if (!job || job.output?.metadata?.engine !== WEBSITE_V2_ENGINE) throw new AppError('JOB_NOT_FOUND', 'Website not found', 404);
    const distDir = await ensureDist(job);
    const requested = String((req.params as any)[0] || 'index.html');
    if (requested.includes('\0') || requested.split('/').some((segment) => segment === '..')) {
      throw new AppError('NOT_FOUND', 'File not found', 404);
    }
    const root = path.resolve(distDir);
    const filePath = path.resolve(root, requested);
    if (!filePath.startsWith(root + path.sep) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      throw new AppError('NOT_FOUND', 'File not found', 404);
    }
    res.removeHeader('X-Frame-Options');
    res.setHeader('Content-Security-Policy', previewCsp(req));
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Content-Type', MIME[path.extname(filePath)] || 'application/octet-stream');
    // The CSP sandbox gives the page an opaque ("null") origin, and fonts are
    // fetched in CORS mode, so self-hosted fonts need this to load.
    if (path.extname(filePath) === '.woff2') res.setHeader('Access-Control-Allow-Origin', '*');
    fs.createReadStream(filePath).pipe(res);
  } catch (error) { next(error); }
});

router.get('/:jobId/preview-url', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    await loadOwnedV2Job(req.params.jobId, req.user!.userId);
    const token = signPreviewToken(req.params.jobId, req.user!.userId);
    res.json({ success: true, data: { url: `${previewBasePath(req.params.jobId)}/${token}/`, expiresInSeconds: 3600 } });
  } catch (error) { next(error); }
});

router.get('/:jobId/source.zip', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const job = await loadOwnedV2Job(req.params.jobId, req.user!.userId);
    // Plus plans: one website export per project counts against the monthly quota.
    await consumeQuota(req.user!.userId, 'website_exports', 1, `export:website:${req.params.jobId}`, req.user!.role);
    const { plan, files } = job.output.metadata;
    let zipPath = confinedArtifactPath(req.params.jobId, 'source.zip');
    if (!fs.existsSync(zipPath)) zipPath = writeSourceZip(req.params.jobId, plan, files).zipPath;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${sourceZipFilename(plan)}"`);
    fs.createReadStream(zipPath).pipe(res);
  } catch (error) { next(error); }
});

const slugField = z.string().trim().regex(/^[a-z][a-z0-9-]{0,29}$/);
const editSchema = z.object({
  instruction: z.string().trim().min(3).max(2000).optional(),
  focus: z.object({ pageId: slugField, sectionId: slugField.optional() }).strict().optional(),
  textEdits: z.array(textEditSchema).min(1).max(30).optional(),
}).strict().refine((value) => Boolean(value.instruction || value.textEdits), { message: 'An edit needs an instruction or text edits', path: ['instruction'] });

type EditBody = z.infer<typeof editSchema>;

/** Share links stay valid this long; the site is rebuilt from stored source if the host's disk was wiped. */
const SHARE_TTL_SECONDS = Number(process.env.WEBSITE_SHARE_TTL_DAYS || 30) * 24 * 3600;

router.post('/:jobId/share', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    await loadOwnedV2Job(req.params.jobId, req.user!.userId);
    const ttl = Math.max(3600, Math.min(SHARE_TTL_SECONDS, 90 * 24 * 3600));
    const token = signPreviewToken(req.params.jobId, req.user!.userId, ttl);
    res.json({
      success: true,
      data: {
        url: `${previewBasePath(req.params.jobId)}/${token}/`,
        expiresInSeconds: ttl,
        expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
      },
    });
  } catch (error) { next(error); }
});

router.post('/:jobId/edit', authenticateToken, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { instruction, focus, textEdits } = validateWithSchema<EditBody>(req.body, editSchema, 'Invalid edit');
    const parent = await loadOwnedV2Job(req.params.jobId, req.user!.userId);
    if (focus && !parent.output.metadata.plan?.pages?.some((page: any) => page.id === focus.pageId)) {
      throw new AppError('VALIDATION_ERROR', 'Unknown page in focus', 400);
    }
    const created = await orchestrator.createJob({
      userId: req.user!.userId,
      role: req.user!.role,
      jobType: JobType.WEBSITE_BUILD,
      input: {
        prompt: String(parent.output.metadata.prompt || parent.input?.prompt || instruction || 'Edit website text').slice(0, 4000),
        language: parent.output.metadata.language,
        editOf: req.params.jobId,
        ...(instruction ? { instruction } : {}),
        ...(focus ? { focus } : {}),
        ...(textEdits ? { textEdits } : {}),
      },
      projectId: parent.metadata?.projectId,
    });
    logger.info(`[Website API] Edit job ${created.jobId} queued for ${req.params.jobId}`);
    res.status(201).json({ success: true, data: created });
  } catch (error) { next(error); }
});

export default router;
