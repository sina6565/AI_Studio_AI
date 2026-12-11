/**
 * Scene builders of the genres added after the registry (one file per genre).
 * The Record type makes a registered genre without a builder a compile error.
 * The five original genres (arena3d, platformer2d, topdown_shooter2d,
 * runner2d, runner3d) keep their scene code inside GodotGameBuilder.
 */
import type { GameGenre } from './registry';
import type { GenreBuilder } from './types';
import { flyerBuilder } from './flyer2d';
import { match3Builder } from './match3';

export const LEGACY_GENRES = ['arena3d', 'platformer2d', 'topdown_shooter2d', 'runner2d', 'runner3d'] as const;
export type LegacyGenre = (typeof LEGACY_GENRES)[number];

export const GENRE_BUILDERS: Record<Exclude<GameGenre, LegacyGenre>, GenreBuilder> = {
  match3: match3Builder,
  flyer2d: flyerBuilder,
};
