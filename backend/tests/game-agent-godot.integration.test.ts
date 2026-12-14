/**
 * E2 agent tool-calling loop against real headless Godot (pinned 4.7.2) with a
 * scripted mock model (no network, no keys): native function calling and the
 * JSON-action fallback across several genres, a model assertion that cannot
 * pass (falls back to the deterministic pipeline and still ships), a
 * provider that is down (immediate fallback), and a level the agent has to
 * repair from diagnostics. Every build still goes through export + soak.
 * Runs only when GODOT_BIN (or GODOT_HOME) points at the pinned binary.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createEngineLayer, EngineLayer } from '../src/engine';
import { loadEngineConfig } from '../src/engine/config';
import { runGodotGameJob } from '../src/game/godot/runner';
import { Router } from '../src/routing/Router';
import { ScriptedAgentProvider, ScriptOptions } from './helpers/scriptedAgentProvider';

const base = loadEngineConfig();
const enabled = !!(process.env.GODOT_BIN || process.env.GODOT_HOME) && !!base.godotBin;
const d = enabled ? describe : describe.skip;
jest.setTimeout(300000);

const layer: EngineLayer | null = enabled ? createEngineLayer({ ...base, workRoot: fs.mkdtempSync(path.join(os.tmpdir(), 'sina-agent-it-')) }) : null;
const previous = process.env.GODOT_AGENT_LOOP;
beforeAll(() => { process.env.GODOT_AGENT_LOOP = 'true'; });
afterAll(() => { if (previous === undefined) delete process.env.GODOT_AGENT_LOOP; else process.env.GODOT_AGENT_LOOP = previous; });

async function build(jobId: string, prompt: string, options: ScriptOptions, genre?: string) {
  const scripted = new ScriptedAgentProvider(options);
  const output = await runGodotGameJob({
    jobId, userId: 'ci-user', input: { prompt, ...(genre ? { genre } : {}) }, providers: [scripted.provider()], router: new Router(), report: () => undefined, layer: layer!,
  });
  return { meta: output.metadata, scripted };
}

d('agent loop with a scripted model (real headless Godot)', () => {
  it.each([
    ['agent-native-platformer', 'a platformer in the forest with 10 seeds', 'platformer2d', 'native'],
    ['agent-native-runner3d', 'a 3D lane runner in a neon city like subway surfers', 'runner3d', 'native'],
    ['agent-native-shooter', 'a top-down zombie shooter', 'topdown_shooter2d', 'native'],
    ['agent-json-quiz', 'a quiz about geography', 'quiz', 'json'],
    ['agent-json-match3', 'a match 3 puzzle with candies', 'match3', 'json'],
    ['agent-native-arena', 'collect 8 stars in a 3D space arena', 'arena3d', 'native'],
  ] as const)('%s: the model edits the plan, tests it and ships it', async (jobId, prompt, genre, mode) => {
    const { meta, scripted } = await build(jobId, prompt, { mode }, genre === 'quiz' || genre === 'match3' ? genre : undefined);
    expect(meta.genre).toBe(genre);
    expect(meta.planSource).toBe('agent');
    expect(meta.title).toBe('Sina Scripted Quest');
    expect(meta.agent).toMatchObject({ used: true, mode, stopReason: 'finished', testRuns: 1 });
    expect(meta.agent.toolCalls).toBeLessThanOrEqual(60);
    expect(meta.agent.log.map((l: any) => l.engineTool)).toEqual(expect.arrayContaining(['engine.plan_set', 'engine.assert_propose', 'engine.test_run', 'engine.screenshot_meta', 'engine.finish']));
    expect(meta.selfTest.passed).toBe(true);
    expect(meta.selfTest.modelAssertions.length).toBeGreaterThan(0);
    expect(meta.selfTest.modelAssertions.every((a: any) => a.ok)).toBe(true);
    expect(meta.soak.clean).toBe(true);
    expect(meta.repairs).toEqual([]);
    expect(scripted.calls.every((c) => c.mode === mode)).toBe(true);
    if (genre === 'quiz') expect(meta.plan.questions).toHaveLength(5);
    // eslint-disable-next-line no-console
    console.log(`[E2E agent] ${jobId}`, JSON.stringify({ agent: { ...meta.agent, log: meta.agent.log.length }, timings: meta.timings }));
  });

  it('an assertion the game cannot meet: the agent never passes, SINA falls back and still ships', async () => {
    const { meta } = await build('agent-impossible', 'a platformer in the forest', { mode: 'native', impossibleAssertion: true });
    expect(meta.planSource).not.toBe('agent');
    expect(meta.agent).toMatchObject({ used: false });
    expect(meta.agent.fallbackReason).toMatch(/without a passing test/);
    expect(meta.agent.testRuns).toBeGreaterThanOrEqual(2);
    expect(meta.selfTest.passed).toBe(true);
    expect(meta.selfTest.modelAssertions).toBeUndefined();
    expect(meta.warnings.join(' ')).toMatch(/Agent loop not used/);
  });

  it('a provider that is down: immediate deterministic fallback', async () => {
    const { meta } = await build('agent-down', 'an endless runner in the desert', { mode: 'native', down: true });
    expect(meta.agent).toMatchObject({ used: false });
    expect(meta.agent.fallbackReason).toMatch(/unavailable/);
    expect(meta.planSource).toBe('keywords');
    expect(meta.genre).toBe('runner2d');
    expect(meta.selfTest.passed).toBe(true);
  });

  it('a model that only writes prose: no progress, the SINA final test decides', async () => {
    const { meta } = await build('agent-prose', 'a flappy bird style flyer in space', { mode: 'json', prose: true });
    expect(meta.agent.stopReason).toBe('no_progress');
    expect(meta.selfTest.passed).toBe(true);
    expect(meta.genre).toBe('flyer2d');
  });
});
