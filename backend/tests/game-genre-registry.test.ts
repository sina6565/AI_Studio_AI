/**
 * Genre registry self-test: every registered genre is complete (names in
 * English + Persian, vetted templates that exist and carry the headless
 * self-test, a scene builder, controls, samples) and its own sample prompts
 * are detected as that genre in English and Persian. An explicit genre (API /
 * Studio picker) always wins over detection and over the model.
 */
import fs from 'fs';
import path from 'path';
import type { EngineLayer } from '../src/engine';
import { lintGdScript } from '../src/engine/adapters/godot/scriptPolicy';
import { GodotGameBuilder } from '../src/game/godot/GodotGameBuilder';
import { GAME_GENRES, detectGenre, gamePlanSchema, gamePromptInputSchema, heuristicPlan, planSystemPrompt } from '../src/game/godot/gamePlan';
import { GENRE_BUILDERS, LEGACY_GENRES } from '../src/game/godot/genres/builders';
import { GENRE_REGISTRY, genreDefinition, publicGenreList, scoreGenres } from '../src/game/godot/genres/registry';
import { controlsHint } from '../src/game/godot/uiText';

const VETTED = path.resolve(__dirname, '../../tools/godot-engine-runner/vetted');

describe('genre registry', () => {
  it('has one complete entry per genre, in GAME_GENRES order', () => {
    expect(GENRE_REGISTRY.map((g) => g.id)).toEqual([...GAME_GENRES]);
    for (const g of GENRE_REGISTRY) {
      expect(g.label.en).toMatch(/[A-Za-z]/);
      expect(g.label.fa).toMatch(/[\u0600-\u06FF]/);
      expect(g.summary.en.length).toBeGreaterThan(10);
      expect(g.summary.fa).toMatch(/[\u0600-\u06FF]/);
      expect(g.controls.en).toMatch(/Mobile/);
      expect(g.controls.fa).toMatch(/موبایل/);
      expect(controlsHint(g.id, 'fa')).toBe(g.controls.fa);
      expect(g.titleFa('جنگل', 'دانه‌ها')).toMatch(/[\u0600-\u06FF]/);
      expect(g.passMarker).toMatch(/^SINA_AUTOTEST_PASS /);
      expect(['empty_2d', 'empty_3d']).toContain(g.projectTemplate);
      expect(g.projectTemplate).toBe(g.dimension === '3d' ? 'empty_3d' : 'empty_2d');
    }
  });

  it('every genre has a scene builder (original five in the builder class, newer ones in genres/)', () => {
    const covered = new Set<string>([...LEGACY_GENRES, ...Object.keys(GENRE_BUILDERS)]);
    for (const id of GAME_GENRES) expect(covered.has(id)).toBe(true);
    expect(covered.size).toBe(GAME_GENRES.length);
  });

  it('every genre copies only vetted templates that exist, pass the policy lint and include the HUD', () => {
    for (const g of GENRE_REGISTRY) {
      expect(g.templates).toContain('hud');
      for (const id of g.templates) {
        const file = path.join(VETTED, `${id}.gd`);
        expect(fs.existsSync(file)).toBe(true);
        expect(lintGdScript(fs.readFileSync(file, 'utf8'), `res://scripts/${id}.gd`)).toEqual([]);
      }
    }
  });

  it("every genre's templates carry its headless self-test (autotest flag + its pass marker)", () => {
    for (const g of GENRE_REGISTRY) {
      const sources = g.templates.map((id) => fs.readFileSync(path.join(VETTED, `${id}.gd`), 'utf8')).join('\n');
      expect(sources).toContain('--sina-autotest');
      if (g.id !== 'arena3d') expect(sources).toContain('SINA_AUTOTEST_FAIL');
      // passMarker is "SINA_AUTOTEST_PASS genre=<id>" (printf-formatted in GDScript) or the E1 "collected=" form.
      const head = g.passMarker.replace(/=.*$/, '=');
      expect(sources).toContain(head);
      if (g.passMarker.includes('genre=')) expect(sources).toMatch(new RegExp(`SINA_AUTOTEST_PASS genre=(${g.id}|%s)`));
    }
  });

  it.each(GENRE_REGISTRY.flatMap((g) => [[g.id, 'en', g.samples.en], [g.id, 'fa', g.samples.fa]] as Array<[string, string, string]>))(
    '%s sample (%s) is detected as its genre: %s', (id, lang, prompt) => {
      expect(detectGenre(prompt)).toBe(id);
      const plan = heuristicPlan(prompt);
      expect(plan.genre).toBe(id);
      expect(gamePlanSchema.safeParse(plan).success).toBe(true);
      if (lang === 'fa') expect(plan.title).toMatch(/[\u0600-\u06FF]/);
    },
  );

  it('scores strong keywords above weak ones and keeps registry order on ties', () => {
    const scores = scoreGenres('a platformer where you jump on enemies');
    expect(scores[0].genre).toBe('platformer2d');
    expect(scores[0].strong).toBe(true);
    expect(scoreGenres('nothing here')).toEqual([]);
  });

  it('serialises a public listing without functions or RegExps', () => {
    const list = JSON.parse(JSON.stringify(publicGenreList()));
    expect(list).toHaveLength(GAME_GENRES.length);
    expect(Object.keys(list[0]).sort()).toEqual(['controls', 'dimension', 'id', 'label', 'orientation', 'summary']);
  });
});

describe('explicit genre option', () => {
  it('is optional ("auto" by default) and only accepts registered genres', () => {
    expect(gamePromptInputSchema.parse({ prompt: 'a space game' }).genre).toBe('auto');
    for (const id of GAME_GENRES) expect(gamePromptInputSchema.parse({ prompt: 'a space game', genre: id }).genre).toBe(id);
    expect(gamePromptInputSchema.safeParse({ prompt: 'a space game', genre: 'mmorpg' }).success).toBe(false);
  });

  it('forces the keyword plan to that genre, whatever the prompt says', () => {
    for (const id of GAME_GENRES) {
      const plan = heuristicPlan('A mario style platformer in a forest', undefined, id);
      expect(plan.genre).toBe(id);
      expect(gamePlanSchema.safeParse(plan).success).toBe(true);
      expect(heuristicPlan('یک بازی در جنگل', undefined, id).title).toBe(genreDefinition(id).titleFa('جنگل', 'دانه‌ها'));
    }
  });

  it("overrides the model's genre and tells the model which genre was chosen", async () => {
    const builder = new GodotGameBuilder({} as EngineLayer);
    const prompts: string[] = [];
    const modelPlan = { ...heuristicPlan('a space game'), genre: 'arena3d' };
    const generate = { provider: 'mock', fn: async ({ system }: { system: string }) => { prompts.push(system); return JSON.stringify(modelPlan); } };
    const forced = await builder.plan({ prompt: 'a space game', engine: 'auto', language: 'auto', genre: 'runner2d' }, generate);
    expect(forced.source).toBe('model');
    expect(forced.plan.genre).toBe('runner2d');
    expect(prompts[0]).toContain('The user chose the genre "runner2d"');
    const auto = await builder.plan({ prompt: 'a space game', engine: 'auto', language: 'auto', genre: 'auto' }, generate);
    expect(auto.plan.genre).toBe('arena3d');
  });

  it("offers every registered genre in the model's plan prompt", () => {
    const prompt = planSystemPrompt();
    for (const id of GAME_GENRES) expect(prompt).toContain(`"${id}"`);
  });
});
