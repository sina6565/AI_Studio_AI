import { designDirections, rankedThemes } from '../src/website/v2/directions';
import { WEBSITE_THEMES, SITE_TYPES } from '../src/website/v2/themes';

describe('website design directions', () => {
  it('returns three distinct themes per batch', () => {
    for (const type of SITE_TYPES) {
      const b = designDirections(type, 0);
      expect(b.directions).toHaveLength(3);
      expect(new Set(b.directions.map((d) => d.theme)).size).toBe(3);
    }
  });
  it('batches cover every theme before repeating, and wrap', () => {
    const total = designDirections('business').totalBatches;
    const seen = new Set<string>();
    for (let i = 0; i < total; i += 1) designDirections('business', i).directions.forEach((d) => seen.add(d.theme));
    expect(seen.size).toBe(Object.keys(WEBSITE_THEMES).length);
    expect(designDirections('business', total).batch).toBe(0);
    expect(designDirections('business', -1).batch).toBe(total - 1);
  });
  it('is deterministic and falls back for unknown types', () => {
    expect(designDirections('business', 1)).toEqual(designDirections('business', 1));
    expect(designDirections('nonsense', 0).directions).toHaveLength(3);
    expect(rankedThemes('restaurant')[0]).toBe('sunset');
  });
});
