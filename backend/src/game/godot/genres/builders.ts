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
import { quizBuilder } from './quiz';
import { slidePuzzleBuilder } from './slidePuzzle';
import { memoryPairsBuilder } from './memoryPairs';
import { mazeBuilder } from './maze';
import { racingBuilder } from './racing2d';
import { towerDefenseBuilder } from './towerDefense';
import { eduLearnBuilder } from './eduLearn';

export const LEGACY_GENRES = ['arena3d', 'platformer2d', 'topdown_shooter2d', 'runner2d', 'runner3d'] as const;
export type LegacyGenre = (typeof LEGACY_GENRES)[number];

export const GENRE_BUILDERS: Record<Exclude<GameGenre, LegacyGenre>, GenreBuilder> = {
  match3: match3Builder,
  flyer2d: flyerBuilder,
  quiz: quizBuilder,
  racing2d: racingBuilder,
  tower_defense2d: towerDefenseBuilder,
  slide_puzzle: slidePuzzleBuilder,
  memory_pairs: memoryPairsBuilder,
  maze: mazeBuilder,
  edu_learn: eduLearnBuilder,
};
