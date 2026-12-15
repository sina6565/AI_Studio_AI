/**
 * E2 agent tool-calling loop (no Godot): model-proposed assertions, the agent
 * tools over the data plan, the bounded loop (steps, tool calls, test runs,
 * time, tokens), native function calling vs the JSON-action fallback, and the
 * feature flag. The real-Godot run of the same loop is in
 * game-agent-godot.integration.test.ts.
 */
import { heuristicPlan, GamePlan } from '../src/game/godot/gamePlan';
import { GAME_GENRES } from '../src/game/godot/genres/registry';
import { PASS_METRICS, checkAssertions, passMetrics, validateAssertions } from '../src/game/godot/agent/assertions';
import { AgentEnv, AgentState, AgentTestOutcome, AgentToolbox, ENTITY_KINDS, agentToolSpecs } from '../src/game/godot/agent/tools';
import { AgentUnavailableError, AGENT_TOOL_CALL_HARD_CAP, runGameAgent } from '../src/game/godot/agent/loop';
import { AgentModel, createAgentModel, parseJsonActions } from '../src/game/godot/agent/model';
import { godotAgentLoopEnabled, GODOT_AGENT_LOOP_DEFAULT } from '../src/game/godot/runner';
import { TOOL_NAME_PATTERN } from '../src/providers/toolCalling';
import { ScriptedAgentProvider } from './helpers/scriptedAgentProvider';

const PASS = (genre: string, extra = 'collected=8 total=8 frames=900'): string => `SINA_AUTOTEST_PASS genre=${genre} ${extra}`;

function fakeEnv(opts: { prompt?: string; forcedGenre?: any; pass?: (plan: GamePlan, n: number) => boolean } = {}): AgentEnv & { runs: GamePlan[] } {
  const runs: GamePlan[] = [];
  return {
    runs,
    prompt: opts.prompt || 'a platformer in the forest with 10 seeds',
    language: 'en',
    forcedGenre: opts.forcedGenre,
    async testRun(plan, assertions): Promise<AgentTestOutcome> {
      runs.push(plan);
      const ok = opts.pass ? opts.pass(plan, runs.length) : true;
      const markers = ok ? [PASS(plan.genre)] : [`SINA_AUTOTEST_FAIL genre=${plan.genre} fell`];
      const assertionResults = checkAssertions(assertions, { markers, layout: { platforms: plan.levelLength } });
      const failed = assertionResults.filter((r) => !r.ok);
      return {
        passed: ok && !failed.length, ...(ok ? (failed.length ? { code: 'ASSERTION_FAILED', message: 'assertion failed' } : {}) : { code: 'SELF_TEST_FAILED', message: 'autopilot fell' }),
        markers, diagnostics: ok ? [] : [{ severity: 'error', source: 'test', message: 'fell into a pit' }], layout: { platforms: plan.levelLength }, assertionResults,
      };
    },
    sceneMeta: () => (runs.length ? { viewport: { width: 1280, height: 720, orientation: 'landscape' }, nodes: 40, nodeTypes: { Node2D: 10 }, scripts: 6, screenshot: { status: 'skipped', reason: 'headless_renderer' } } : null),
  };
}

function state(plan: GamePlan): AgentState {
  return { plan, assertions: [], lastTest: null, lastTestedHash: null, testRuns: 0, maxTestRuns: 3, finished: false };
}

describe('model-proposed assertions', () => {
  it('reads key=value numbers from the pass marker only', () => {
    expect(passMetrics(['noise', 'SINA_AUTOTEST_PASS genre=quiz questions=5 correct=5 score=50 rtl=false frames=900'])).toEqual({ questions: 5, correct: 5, score: 50, frames: 900 });
    expect(passMetrics(['SINA_AUTOTEST_FAIL genre=quiz x=1'])).toEqual({});
  });

  it('every registered genre declares its pass metrics', () => {
    for (const genre of GAME_GENRES) expect(PASS_METRICS[genre].length).toBeGreaterThan(0);
  });

  it('validates kinds, metrics per genre, ids and the cap', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ id: `a${i}`, kind: 'pass_metric', metric: 'collected', op: '>=', value: 1 }));
    const out = validateAssertions([
      { id: 'ok', kind: 'pass_metric', metric: 'collected', op: '>=', value: 5 },
      { id: 'bad_metric', kind: 'pass_metric', metric: 'kills', op: '>=', value: 1 },
      { id: 'ok', kind: 'layout', metric: 'platforms', op: '>=', value: 5 },
      { id: 'Bad Id', kind: 'max_peak_rss_mb', value: 200 },
      { id: 'code', kind: 'script', source: 'OS.execute()' },
      ...many,
    ], 'platformer2d', ['platforms']);
    expect(out.accepted.map((a) => a.id)).toEqual(['ok', 'a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6']);
    expect(out.rejected.map((r) => r.reason).join(' ')).toMatch(/collected, total, frames/);
    expect(out.rejected.length).toBe(7);
  });

  it('checks against the run and fails a metric the self-test did not report', () => {
    const results = checkAssertions([
      { id: 'a', kind: 'pass_metric', metric: 'collected', op: '==', value: 8 },
      { id: 'b', kind: 'pass_metric', metric: 'collected', op: '>', value: 8 },
      { id: 'c', kind: 'layout', metric: 'platforms', op: '<=', value: 12 },
      { id: 'd', kind: 'max_peak_rss_mb', value: 100 },
    ], { markers: [PASS('platformer2d')], layout: { platforms: 12 }, peakRssMb: 120 });
    expect(results.map((r) => r.ok)).toEqual([true, false, true, false]);
    expect(checkAssertions([{ id: 'a', kind: 'pass_metric', metric: 'collected', op: '>=', value: 1 }], { markers: [] })[0]).toMatchObject({ ok: false });
  });
});

describe('agent tools over the data plan', () => {
  const env = fakeEnv();
  it('tool names fit every provider wire and every genre has entity kinds', () => {
    for (const spec of agentToolSpecs()) expect(spec.name).toMatch(TOOL_NAME_PATTERN);
    for (const genre of GAME_GENRES) expect(Object.keys(ENTITY_KINDS[genre]).length).toBeGreaterThan(0);
  });

  it('applies valid fields one by one and explains rejected ones', () => {
    const box = new AgentToolbox(env, state(heuristicPlan(env.prompt)), () => ({}));
    const out = box.setPlan({ title: 'Forest Dash', levelLength: 99, colors: { sky: '#112233' }, winText: 'Win\u202Enow', script: 'x', genre: 'runner2d' }) as any;
    expect(out.applied).toEqual(['title', 'colors', 'genre']);
    expect(out.rejected.map((r: any) => r.field)).toEqual(['levelLength', 'winText', 'script']);
    expect(box.state.plan).toMatchObject({ title: 'Forest Dash', genre: 'runner2d' });
    expect(box.state.plan.colors.sky).toBe('#112233');
    expect(box.state.plan.colors.item).toBe(heuristicPlan(env.prompt).colors.item);
  });

  it('respects a forced genre and what the prompt rules out', () => {
    const forced = new AgentToolbox(fakeEnv({ forcedGenre: 'platformer2d' }), state(heuristicPlan('x y z', 'en', 'platformer2d')), () => ({}));
    expect((forced.setPlan({ genre: 'quiz' }) as any).rejected[0].reason).toMatch(/user chose/);
    const noEnemies = new AgentToolbox(fakeEnv({ prompt: 'a game without enemies and no traps and no timer' }), state(heuristicPlan('a game without enemies')), () => ({}));
    const out = noEnemies.setPlan({ genre: 'topdown_shooter2d', hazards: true, timeLimitSeconds: 60 }) as any;
    expect(out.rejected.map((r: any) => r.reason)).toEqual(['the prompt rules this genre out', 'the prompt asks for no traps', 'the prompt asks for no timer']);
  });

  it('adds and removes entities within the vetted ranges', () => {
    const box = new AgentToolbox(env, state(heuristicPlan('collect stars in a 3D space arena', 'en', 'arena3d')), () => ({}));
    const before = box.state.plan.obstacleCount;
    expect(box.changeEntities({ kind: 'obstacle', count: 2 }, 1)).toMatchObject({ ok: true, from: before, to: before + 2 });
    expect(box.changeEntities({ kind: 'platform' }, 1)).toMatchObject({ ok: false });
    box.state.plan = { ...box.state.plan, collectibleCount: 29 };
    expect(box.changeEntities({ kind: 'collectible', count: 5 }, 1)).toMatchObject({ ok: true, to: 30, clamped: true });
    expect(box.changeEntities({ kind: 'collectible' }, 1)).toMatchObject({ ok: false });
  });

  it('adds and removes validated quiz questions', () => {
    const plan = { ...heuristicPlan('a quiz about space', 'en', 'quiz'), questions: [
      { q: 'One?', correct: 'A', wrong: ['B'] }, { q: 'Two?', correct: 'A', wrong: ['B'] }, { q: 'Three?', correct: 'A', wrong: ['B'] },
    ] };
    const box = new AgentToolbox(env, state(plan), () => ({}));
    expect(box.changeEntities({ kind: 'question' }, 1)).toMatchObject({ ok: false });
    expect(box.changeEntities({ kind: 'question', question: { q: 'Four?', correct: 'X', wrong: ['X'] } }, 1)).toMatchObject({ ok: false });
    expect(box.changeEntities({ kind: 'question', question: { q: 'Four?', correct: 'Yes', wrong: ['No'] } }, 1)).toMatchObject({ ok: true, questions: 4 });
    expect(box.changeEntities({ kind: 'question', index: 0 }, -1)).toMatchObject({ ok: true, questions: 3 });
    expect(box.changeEntities({ kind: 'question' }, -1)).toMatchObject({ ok: false });
  });

  it('caps test runs and reports scene metadata only after a build', async () => {
    const box = new AgentToolbox(env, { ...state(heuristicPlan(env.prompt)), maxTestRuns: 1 }, () => ({}));
    expect(box.screenshotMeta()).toMatchObject({ ok: false });
    expect(await box.testRun()).toMatchObject({ passed: true, testRunsLeft: 0 });
    expect(await box.testRun()).toMatchObject({ ok: false });
    expect(box.screenshotMeta()).toMatchObject({ ok: true, screenshot: { status: 'skipped', reason: 'headless_renderer' } });
    expect(await box.call('engine_rm_rf', {})).toMatchObject({ ok: false });
  });
});

function scriptedModel(turns: Array<Array<{ name: string; arguments?: any }> | Error | string>, tokens = 100): AgentModel & { seen: number } {
  let i = 0;
  const model = {
    name: 'mock', mode: 'native' as const, seen: 0,
    async turn() {
      const next = turns[Math.min(i, turns.length - 1)];
      i += 1;
      model.seen = i;
      if (next instanceof Error) throw next;
      if (typeof next === 'string') return { text: next, calls: [], tokens, provider: 'mock', mode: 'native' as const };
      return { text: '', calls: next.map((c, k) => ({ id: `${i}-${k}`, name: c.name, arguments: c.arguments || {} })), tokens, provider: 'mock', mode: 'native' as const };
    },
  };
  return model;
}

describe('bounded agent loop', () => {
  const plan = heuristicPlan('a platformer in the forest with 10 seeds');

  it('plans, tests, finishes; the result is the tested plan', async () => {
    const env = fakeEnv();
    const model = scriptedModel([
      [{ name: 'engine_plan_set', arguments: { changes: { title: 'Seed Hop' } } }, { name: 'engine_assert_propose', arguments: { assertions: [{ id: 'all', kind: 'pass_metric', metric: 'collected', op: '>=', value: 8 }] } }],
      [{ name: 'engine_test_run' }],
      [{ name: 'engine_finish', arguments: { summary: 'ok' } }],
    ]);
    const result = await runGameAgent({ model, env, initialPlan: plan });
    expect(result).toMatchObject({ passed: true, stopReason: 'finished', steps: 3, toolCalls: 4, testRuns: 1, tokens: 300, autoFinalTest: false });
    expect(result.plan.title).toBe('Seed Hop');
    expect(result.assertions).toHaveLength(1);
    expect(result.log.map((l) => l.engineTool)).toEqual(['engine.plan_set', 'engine.assert_propose', 'engine.test_run', 'engine.finish']);
  });

  it('repairs after a failed test using diagnostics', async () => {
    const env = fakeEnv({ pass: (p) => p.difficulty === 'easy' });
    const model = scriptedModel([
      [{ name: 'engine_plan_set', arguments: { changes: { difficulty: 'hard' } } }, { name: 'engine_test_run' }],
      [{ name: 'engine_diagnostics' }],
      [{ name: 'engine_plan_set', arguments: { changes: { difficulty: 'easy' } } }, { name: 'engine_test_run' }],
      [{ name: 'engine_finish' }],
    ]);
    const result = await runGameAgent({ model, env, initialPlan: plan });
    expect(result).toMatchObject({ passed: true, testRuns: 2 });
    expect(env.runs.map((p) => p.difficulty)).toEqual(['hard', 'easy']);
  });

  it('runs a final SINA test when the model changed the plan after testing, and fails honestly when it does not pass', async () => {
    const env = fakeEnv({ pass: (p) => p.levelLength < 20 });
    const model = scriptedModel([[{ name: 'engine_test_run' }], [{ name: 'engine_plan_set', arguments: { changes: { levelLength: 25 } } }], [{ name: 'engine_finish' }]]);
    const result = await runGameAgent({ model, env, initialPlan: plan });
    expect(result).toMatchObject({ passed: false, autoFinalTest: true, testRuns: 2, stopReason: 'finished' });
  });

  it('stops on every budget', async () => {
    const loopForever = [[{ name: 'engine_plan_inspect' }]];
    expect((await runGameAgent({ model: scriptedModel(loopForever), env: fakeEnv(), initialPlan: plan, budgets: { maxSteps: 3 } })).stopReason).toBe('max_steps');
    expect((await runGameAgent({ model: scriptedModel(loopForever, 5000), env: fakeEnv(), initialPlan: plan, budgets: { tokenBudget: 9000 } })))
      .toMatchObject({ stopReason: 'token_budget', steps: 2 });
    let t = 0;
    const slow = await runGameAgent({ model: scriptedModel(loopForever), env: fakeEnv(), initialPlan: plan, budgets: { timeBudgetMs: 1000 }, now: () => { t += 300; return t; } });
    expect(slow.stopReason).toBe('time_budget');
    const burst = await runGameAgent({ model: scriptedModel([Array.from({ length: 6 }, () => ({ name: 'engine_plan_inspect' }))]), env: fakeEnv(), initialPlan: plan, budgets: { maxToolCalls: 10, maxSteps: 50 } });
    expect(burst).toMatchObject({ stopReason: 'max_tool_calls' });
    expect(burst.toolCalls).toBeLessThanOrEqual(11); // 10 model calls + SINA's final test
    const capped = await runGameAgent({ model: scriptedModel(loopForever), env: fakeEnv(), initialPlan: plan, budgets: { maxToolCalls: 500, maxSteps: 500 } });
    expect(capped.toolCalls).toBeLessThanOrEqual(AGENT_TOOL_CALL_HARD_CAP + 1);
  });

  it('a model that is down on its first turn is unavailable; later failures stop gracefully', async () => {
    await expect(runGameAgent({ model: scriptedModel([new Error('503')]), env: fakeEnv(), initialPlan: plan })).rejects.toBeInstanceOf(AgentUnavailableError);
    const later = await runGameAgent({ model: scriptedModel([[{ name: 'engine_test_run' }], new Error('quota')]), env: fakeEnv(), initialPlan: plan });
    expect(later).toMatchObject({ stopReason: 'model_error', passed: true });
  });

  it('two turns without tool calls is no progress', async () => {
    const result = await runGameAgent({ model: scriptedModel(['I think...', 'Still thinking']), env: fakeEnv(), initialPlan: plan });
    expect(result).toMatchObject({ stopReason: 'no_progress', steps: 2, autoFinalTest: true, passed: true });
  });
});

describe('native function calling vs JSON actions', () => {
  it('parses JSON actions and done', () => {
    expect(parseJsonActions('```json\n{"calls":[{"tool":"engine_test_run","args":{}}]}\n```')?.calls[0].name).toBe('engine_test_run');
    expect(parseJsonActions('{"tool":"engine_plan_set","args":{"changes":{"lives":4}}}')?.calls[0].arguments).toEqual({ changes: { lives: 4 } });
    expect(parseJsonActions('{"done":true,"summary":"ok"}')).toMatchObject({ done: true });
    expect(parseJsonActions('Sure, here is my plan')).toBeNull();
  });

  it.each(['native', 'json'] as const)('the scripted %s model drives the loop to a passing plan', async (mode) => {
    const scripted = new ScriptedAgentProvider({ mode });
    const model = createAgentModel(scripted.provider())!;
    expect(model.mode).toBe(mode);
    const result = await runGameAgent({ model, env: fakeEnv(), initialPlan: heuristicPlan('a platformer in the forest') });
    expect(result).toMatchObject({ passed: true, stopReason: 'finished', mode });
    expect(result.plan.title).toBe('Sina Scripted Quest');
    expect(result.assertions.map((a) => a.id)).toEqual(['reached_flag']);
    expect(scripted.calls.every((c) => c.mode === mode)).toBe(true);
  });

  it('a native model switches to JSON actions when no route supports tools', async () => {
    const scripted = new ScriptedAgentProvider({ mode: 'json' });
    const provider = scripted.provider();
    (provider as any).chatWithTools = async () => { throw Object.assign(new Error('no tools'), { code: 'TOOLS_UNSUPPORTED' }); };
    const model = createAgentModel(provider)!;
    expect(model.mode).toBe('native');
    const result = await runGameAgent({ model, env: fakeEnv(), initialPlan: heuristicPlan('a platformer') });
    expect(result).toMatchObject({ passed: true, mode: 'json' });
  });

  it('an impossible model assertion keeps the build from passing', async () => {
    const model = createAgentModel(new ScriptedAgentProvider({ mode: 'native', impossibleAssertion: true }).provider())!;
    const result = await runGameAgent({ model, env: fakeEnv(), initialPlan: heuristicPlan('a platformer') });
    expect(result.passed).toBe(false);
  });
});

describe('GODOT_AGENT_LOOP flag', () => {
  it('parses on/off and falls back to the default', () => {
    expect(godotAgentLoopEnabled({ GODOT_AGENT_LOOP: 'on' } as any)).toBe(true);
    expect(godotAgentLoopEnabled({ GODOT_AGENT_LOOP: 'false' } as any)).toBe(false);
    expect(godotAgentLoopEnabled({} as any)).toBe(GODOT_AGENT_LOOP_DEFAULT);
    expect(GODOT_AGENT_LOOP_DEFAULT).toBe(true);
  });
});
