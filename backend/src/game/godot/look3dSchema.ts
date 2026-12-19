/** Plan schema of the optional "pro" 3D look (catalog ids only); see look3d.ts. */
import { z } from 'zod';
import { Library3dId, idsOfKind } from '../../engine/catalog/library3d';

const ofKind = (kind: Parameters<typeof idsOfKind>[0]) => {
  const ids = idsOfKind(kind);
  return z.enum(ids as [Library3dId, ...Library3dId[]]);
};

export const lookSchema = z.object({
  style: z.enum(['pro', 'classic']).default('pro'),
  sky: ofKind('sky').optional(),
  ground: ofKind('texture').optional(),
  wall: ofKind('texture').optional(),
  hero: ofKind('character').optional(),
  pickup: ofKind('pickup').optional(),
  obstacles: z.array(ofKind('obstacle')).min(1).max(3).optional(),
  props: z.array(ofKind('prop')).min(1).max(4).optional(),
}).strict();
export type GameLook = z.infer<typeof lookSchema>;

