/** The model's menu of 3D look ids (catalog ids only), shown in the plan prompt. */
import { idsOfKind } from '../../engine/catalog/library3d';

export function lookMenu(): string {
  const list = (kind: Parameters<typeof idsOfKind>[0]): string => idsOfKind(kind).join('|');
  return `"look" (optional, ONLY for "arena3d"/"runner3d"; omit it to let SINA choose from the theme): {"sky": ${list('sky')}, "ground": ${list('texture')}, "wall": ${list('texture')}, `
    + `"hero": ${list('character')}, "pickup": ${list('pickup')}, "obstacles": up to 3 of ${list('obstacle')}, "props": up to 4 of ${list('prop')}}`;
}
