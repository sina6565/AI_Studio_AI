/**
 * SINA Game Library API (read-only, public; GAME_LIBRARY_ENABLED, default true). docs/GAME_LIBRARY.md
 *
 *   GET /                ?q=&tag=&category=&kind=&pack=&actions=&maxBytes=&limit=&offset=  -> search
 *   GET /facets          counts and bytes per category, top tags
 *   GET /packs           every source pack with licence, source URL and author
 *   GET /fighters        rigged characters with ?actions= (default idle,walk,punch,kick,hit)
 *   GET /items/:id       one item
 *
 * Items carry absolute Hugging Face URLs, licence, licence URL, source and author.
 */
import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { AppError } from '../../types';
import {
  CHARACTER_ACTIONS, CharacterAction, GAME_LIBRARY_CATEGORIES, fighterRoster, gameLibraryFacets,
  getGameLibrary, getGameLibraryItem, isGameLibraryEnabled, searchGameLibrary,
} from '../../gameLibrary/catalog';

const router = Router();

function requireEnabled(_req: Request, _res: Response, next: NextFunction): void {
  if (!isGameLibraryEnabled()) {
    next(new AppError('GAME_LIBRARY_DISABLED', 'The game library is not enabled', 404));
    return;
  }
  next();
}
router.use(requireEnabled);
router.use((_req, res, next) => { res.setHeader('Cache-Control', 'public, max-age=300'); next(); });

const word = z.string().trim().max(200);
const actionList = z.string().trim().max(200).optional().transform((v, ctx) => {
  if (!v) return undefined;
  const list = v.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  for (const a of list) {
    if (!(CHARACTER_ACTIONS as readonly string[]).includes(a)) {
      ctx.addIssue({ code: 'custom', message: `unknown action ${a}` });
      return z.NEVER;
    }
  }
  return list as CharacterAction[];
});
const searchSchema = z.object({
  q: word.optional(),
  tag: word.optional(),
  category: z.enum(GAME_LIBRARY_CATEGORIES).optional(),
  kind: z.enum(['model', 'texture', 'hdri', 'image', 'atlas', 'audio', 'font']).optional(),
  pack: word.optional(),
  actions: actionList,
  maxBytes: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

function badRequest(message: string): AppError {
  const err = new AppError('VALIDATION_ERROR', message, 400);
  (err as { publicDetails?: boolean }).publicDetails = true;
  return err;
}

const first = (v: unknown): unknown => (Array.isArray(v) ? v[0] : v);
function flatQuery(q: Request['query']): Record<string, unknown> {
  return Object.fromEntries(Object.entries(q).map(([k, v]) => [k, first(v)]));
}

router.get('/', (req, res, next) => {
  const parsed = searchSchema.safeParse(flatQuery(req.query));
  if (!parsed.success) { next(badRequest(parsed.error.issues.map((i) => `${i.path.join('.') || 'query'}: ${i.message}`).join('; '))); return; }
  const lib = getGameLibrary();
  const result = searchGameLibrary(parsed.data, lib);
  res.json({ success: true, data: { version: lib.version, baseUrl: lib.baseUrl, ...result } });
});

router.get('/facets', (_req, res) => {
  const lib = getGameLibrary();
  res.json({ success: true, data: { version: lib.version, hfRepo: lib.hfRepo, licencePolicy: lib.licencePolicy, budget: lib.budget, ...gameLibraryFacets(lib) } });
});

router.get('/packs', (_req, res) => {
  const lib = getGameLibrary();
  res.json({ success: true, data: { packs: Object.values(lib.packs) } });
});

router.get('/fighters', (req, res, next) => {
  const parsed = z.object({ actions: actionList }).safeParse(flatQuery(req.query));
  if (!parsed.success) { next(badRequest(parsed.error.issues.map((i) => i.message).join('; '))); return; }
  const items = fighterRoster(parsed.data.actions);
  res.json({ success: true, data: { total: items.length, items } });
});

router.get('/items/:id', (req, res, next) => {
  const id = String(req.params.id || '');
  if (!/^[a-z0-9][a-z0-9-]{0,160}$/.test(id)) { next(badRequest('invalid id')); return; }
  const item = getGameLibraryItem(id);
  if (!item) { next(new AppError('NOT_FOUND', 'No such game library item', 404)); return; }
  res.json({ success: true, data: item });
});

export default router;
