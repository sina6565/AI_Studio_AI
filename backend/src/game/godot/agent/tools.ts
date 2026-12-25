/**
 * The game builder agent's tools (E2 agent loop).
 *
 * These are SINA engine tools seen from the model's side. They never let the
 * model write code or touch files: the model inspects and edits the
 * zod-validated DATA plan, adds or removes entities that SINA's vetted
 * templates already know how to build (pickups, obstacles, platforms, waves,
 * quiz questions, ...), proposes acceptance assertions, and asks for a test
 * run. engine_test_run builds the project through the audited ToolRegistry
 * (engine.project_create / script_from_template / node_add / script_check /
 * test_run) exactly like the deterministic pipeline does.
 *
 * Wire names use underscores (engine_plan_set) because OpenAI-compatible
 * routes reject dots; each maps to an engine.* name in the audit log.
 */
import crypto from 'crypto';
import type { ToolSpec } from '../../../providers/interfaces/IProvider';
import type { Diagnostic } from '../../../engine/types';
import { GamePlan, gamePlanSchema, quizQuestionSchema } from '../gamePlan';
import { GAME_GENRES, GameGenre, genreDefinition } from '../genres/registry';
import { readPromptIntent } from '../promptIntent';
import { AssertionResult, MAX_MODEL_ASSERTIONS, ModelAssertion, PASS_METRICS, validateAssertions } from './assertions';

export const AGENT_TOOL_NAMES = [
  'engine_plan_inspect', 'engine_plan_set', 'engine_entity_add', 'engine_entity_remove',
  'engine_assert_propose', 'engine_test_run', 'engine_diagnostics', 'engine_screenshot_meta', 'engine_finish',
] as const;
export type AgentToolName = (typeof AGENT_TOOL_NAMES)[number];
export const engineToolName = (wire: AgentToolName): string => wire.replace(/^engine_/, 'engine.');

/** Entities each genre's vetted templates can add or remove, and the plan field (and step) behind them. */
export const ENTITY_KINDS: Record<GameGenre, Record<string, { field: 'collectibleCount' | 'obstacleCount' | 'levelLength' | 'waves'; step: number; note: string }>> = {
  arena3d: {
    collectible: { field: 'collectibleCount', step: 1, note: 'one pickup to collect' },
    obstacle: { field: 'obstacleCount', step: 1, note: 'one block in the arena' },
  },
  platformer2d: {
    platform: { field: 'levelLength', step: 1, note: 'one more platform' },
    collectible: { field: 'collectibleCount', step: 1, note: 'one pickup' },
  },
  runner2d: {
    segment: { field: 'levelLength', step: 1, note: '10 m of track' },
    collectible: { field: 'collectibleCount', step: 1, note: 'one pickup' },
  },
  runner3d: {
    segment: { field: 'levelLength', step: 1, note: '25 m of track' },
    collectible: { field: 'collectibleCount', step: 1, note: 'one coin group' },
  },
  topdown_shooter2d: {
    wave: { field: 'waves', step: 1, note: 'one enemy wave' },
    obstacle: { field: 'obstacleCount', step: 1, note: 'one cover block' },
  },
  match3: { move_pair: { field: 'levelLength', step: 1, note: 'two more moves' } },
  flyer2d: { gate_pair: { field: 'levelLength', step: 1, note: 'two more gates' } },
  quiz: { question: { field: 'levelLength', step: 1, note: 'one quiz question (pass "question" to add your own; index to remove one)' } },
  edu_learn: { question: { field: 'levelLength', step: 1, note: 'one lesson card (pass "question" to add your own; index to remove one)' } },
  racing2d: { lap: { field: 'levelLength', step: 4, note: 'one more lap (2..4 laps)' } },
  tower_defense2d: { wave: { field: 'waves', step: 1, note: 'one enemy wave' } },
  maze: { extra_row: { field: 'levelLength', step: 4, note: 'a slightly bigger maze (up to +3 rows and +2 columns)' } },
  memory_pairs: { extra_pair: { field: 'levelLength', step: 4, note: 'about one more turn of slack' } },
  slide_puzzle: { scramble_pair: { field: 'levelLength', step: 1, note: 'about 1.5 more scramble moves' } },
};

/** Plan fields the agent may set (genre only when the user did not pick one). */
const SETTABLE_FIELDS = Object.keys(gamePlanSchema.shape).filter((k) => k !== 'genre');

export interface SceneMeta {
  viewport: { width: number; height: number; orientation: 'landscape' | 'portrait' };
  nodes: number;
  nodeTypes: Record<string, number>;
  scripts: number;
  screenshot: { status: 'skipped' | 'captured'; reason?: string };
}

export interface AgentTestOutcome {
  passed: boolean;
  code?: string;
  message?: string;
  markers: string[];
  diagnostics: Diagnostic[];
  layout?: Record<string, unknown>;
  peakRssMb?: number;
  durationMs?: number;
  assertionResults: AssertionResult[];
}

export interface AgentEnv {
  prompt: string;
  language: 'en' | 'fa';
  /** Genre the user chose (API / Studio picker): the agent cannot change it. */
  forcedGenre?: GameGenre;
  /** Build + headless self-test of this plan with these assertions. */
  testRun(plan: GamePlan, assertions: ModelAssertion[]): Promise<AgentTestOutcome>;
  /** Metadata of the last built scene (null before the first test run). */
  sceneMeta(): SceneMeta | null;
}

export interface AgentState {
  plan: GamePlan;
  assertions: ModelAssertion[];
  lastTest: AgentTestOutcome | null;
  /** Plan hash the last test ran on. */
  lastTestedHash: string | null;
  testRuns: number;
  maxTestRuns: number;
  finished: boolean;
  finishSummary?: string;
}

export const planHash = (plan: GamePlan, assertions: ModelAssertion[] = []): string =>
  crypto.createHash('sha256').update(JSON.stringify({ plan, assertions })).digest('hex').slice(0, 16);

const obj = (properties: Record<string, unknown>, required: string[] = []): Record<string, unknown> => ({ type: 'object', properties, required, additionalProperties: false });
const assertionJson = {
  type: 'object',
  properties: {
    id: { type: 'string', description: 'short id, a-z 0-9 _ -' },
    kind: { type: 'string', enum: ['pass_metric', 'layout', 'max_peak_rss_mb'] },
    metric: { type: 'string', description: 'pass_metric: a number the self-test prints (see engine_plan_inspect.passMetrics); layout: a key of the layout summary' },
    op: { type: 'string', enum: ['>=', '<=', '==', '>', '<'] },
    value: { type: 'number' },
  },
  required: ['id', 'kind', 'value'],
};

/** Tool specs for native function calling and the JSON-action protocol. */
export function agentToolSpecs(): ToolSpec[] {
  return [
    { name: 'engine_plan_inspect', description: 'Show the current game data plan, the editable fields with their ranges, the entity kinds for this genre, the self-test metrics and the budget left.', parameters: obj({}) },
    {
      name: 'engine_plan_set',
      description: 'Change plan fields (title, itemLabel, winText, loseText, tagline, colors {sky,floor,wall,player,item,obstacle,light} as #RRGGBB, collectibleCount, obstacleCount, arenaSize, playerSpeed, jumpVelocity, timeLimitSeconds, itemShape, fog, difficulty, levelLength, waves, lives, hazards, questions (quiz, edu_learn), eduMode (edu_learn), genre (only if the user did not choose one)). Each field is validated; rejected fields are listed with the reason.',
      parameters: obj({ changes: { type: 'object', description: 'field -> new value' } }, ['changes']),
    },
    {
      name: 'engine_entity_add',
      description: 'Add entities SINA\'s vetted templates can build for this genre (see entityKinds in engine_plan_inspect). For quiz, pass "question" {q, correct, wrong[1..3]} to add your own question.',
      parameters: obj({ kind: { type: 'string' }, count: { type: 'integer', minimum: 1, maximum: 10 }, question: { type: 'object', properties: { q: { type: 'string' }, correct: { type: 'string' }, wrong: { type: 'array', items: { type: 'string' } } } } }, ['kind']),
    },
    {
      name: 'engine_entity_remove',
      description: 'Remove entities of a kind (count), or for quiz one question by index (0-based).',
      parameters: obj({ kind: { type: 'string' }, count: { type: 'integer', minimum: 1, maximum: 10 }, index: { type: 'integer', minimum: 0 } }, ['kind']),
    },
    {
      name: 'engine_assert_propose',
      description: `Replace your acceptance assertions (max ${MAX_MODEL_ASSERTIONS}). They are checked by the headless self-test on top of SINA's own gates, e.g. {"id":"all_pickups","kind":"pass_metric","metric":"collected","op":">=","value":8}.`,
      parameters: obj({ assertions: { type: 'array', items: assertionJson } }, ['assertions']),
    },
    { name: 'engine_test_run', description: 'Build the Godot project from the current plan with SINA\'s vetted templates and run the headless self-test (autopilot must win, no runtime errors, your assertions). Returns pass/fail, metrics and the main diagnostics. Limited number of runs.', parameters: obj({}) },
    { name: 'engine_diagnostics', description: 'Full diagnostics, markers and assertion results of the last test run.', parameters: obj({}) },
    { name: 'engine_screenshot_meta', description: 'Metadata of the last built scene: viewport, node counts by type, scripts, and whether a screenshot exists (the headless server renderer cannot capture pixels).', parameters: obj({}) },
    { name: 'engine_finish', description: 'Stop: the game is ready (call after a passing engine_test_run).', parameters: obj({ summary: { type: 'string' } }) },
  ];
}

const cap = (text: string, n: number): string => (text.length > n ? `${text.slice(0, n)}…` : text);

function diagSummary(diagnostics: Diagnostic[], n: number): Array<{ severity: string; source?: string; message: string; file?: string; line?: number }> {
  return diagnostics.filter((d) => d.severity !== 'info').slice(0, n).map((d) => ({ severity: d.severity, source: d.source, message: cap(d.message, 220), ...(d.file ? { file: d.file } : {}), ...(d.line !== undefined ? { line: d.line } : {}) }));
}

function fieldRanges(): Record<string, string> {
  return {
    title: 'text <=60', tagline: 'text <=160', itemLabel: 'text <=20', winText: 'text <=40', loseText: 'text <=40',
    colors: '{sky,floor,wall,player,item,obstacle,light} #RRGGBB', collectibleCount: '3..30', obstacleCount: '0..20', arenaSize: '12..60',
    playerSpeed: '3..12', jumpVelocity: '0..10', timeLimitSeconds: '0..600 (0 = none)', itemShape: 'sphere|torus|box|prism', fog: 'boolean',
    difficulty: 'easy|normal|hard', levelLength: '6..30', waves: '1..6', lives: '1..9', hazards: 'boolean', questions: 'quiz / edu_learn only: 3..12 {q, correct, wrong[1..3]}', eduMode: 'edu_learn only: quiz_battle|flashcard_race|word_game',
    speedStep: '-2..3', jumpStep: '-2..3', enemyStep: '-2..3',
  };
}

export class AgentToolbox {
  constructor(private readonly env: AgentEnv, readonly state: AgentState, private readonly budgetLeft: () => Record<string, number>) {}

  private excludedGenres(): GameGenre[] {
    const intent = readPromptIntent(this.env.prompt);
    const out: GameGenre[] = [];
    if (intent.negated.has('enemies') || intent.negated.has('shooting')) out.push('topdown_shooter2d', 'tower_defense2d');
    if (intent.negated.has('jumping')) out.push('platformer2d');
    return out;
  }

  inspect(): Record<string, unknown> {
    const { plan } = this.state;
    const def = genreDefinition(plan.genre);
    return {
      plan,
      genre: { id: plan.genre, summary: def.summary.en, notes: def.planNotes, locked: !!this.env.forcedGenre },
      fields: fieldRanges(),
      entityKinds: Object.fromEntries(Object.entries(ENTITY_KINDS[plan.genre]).map(([k, v]) => [k, `${v.note} (plan.${v.field})`])),
      passMetrics: PASS_METRICS[plan.genre],
      assertions: this.state.assertions,
      lastTest: this.state.lastTest ? { passed: this.state.lastTest.passed, code: this.state.lastTest.code, upToDate: this.state.lastTestedHash === planHash(this.state.plan, this.state.assertions) } : null,
      budget: this.budgetLeft(),
    };
  }

  /** Apply one field at a time so a bad field never blocks the good ones. */
  setPlan(changes: unknown): Record<string, unknown> {
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return { ok: false, error: 'changes must be an object of field -> value' };
    const applied: string[] = [];
    const rejected: Array<{ field: string; reason: string }> = [];
    const intent = readPromptIntent(this.env.prompt);
    for (const [field, value] of Object.entries(changes as Record<string, unknown>)) {
      if (field === 'genre') {
        if (this.env.forcedGenre) { rejected.push({ field, reason: `the user chose ${this.env.forcedGenre}` }); continue; }
        if (typeof value !== 'string' || !(GAME_GENRES as readonly string[]).includes(value)) { rejected.push({ field, reason: `one of ${GAME_GENRES.join(', ')}` }); continue; }
        if (this.excludedGenres().includes(value as GameGenre)) { rejected.push({ field, reason: 'the prompt rules this genre out' }); continue; }
      } else if (!SETTABLE_FIELDS.includes(field)) { rejected.push({ field, reason: 'unknown field' }); continue; }
      if (field === 'hazards' && value === true && intent.negated.has('hazards')) { rejected.push({ field, reason: 'the prompt asks for no traps' }); continue; }
      if (field === 'timeLimitSeconds' && typeof value === 'number' && value > 0 && intent.negated.has('timer')) { rejected.push({ field, reason: 'the prompt asks for no timer' }); continue; }
      const candidate: Record<string, unknown> = { ...this.state.plan, [field]: field === 'colors' && value && typeof value === 'object' ? { ...this.state.plan.colors, ...(value as object) } : value };
      if (field === 'genre' && candidate.genre !== 'quiz' && candidate.genre !== 'edu_learn') delete candidate.questions;
      if (field === 'genre' && candidate.genre !== 'edu_learn') delete candidate.eduMode;
      const parsed = gamePlanSchema.safeParse(candidate);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        rejected.push({ field, reason: cap(`${issue?.path.join('.') || field}: ${issue?.message || 'invalid'}`, 160) });
        continue;
      }
      this.state.plan = parsed.data;
      applied.push(field);
    }
    return { ok: applied.length > 0, applied, rejected, plan: this.state.plan };
  }

  private entityKind(kind: unknown): { name: string; field: 'collectibleCount' | 'obstacleCount' | 'levelLength' | 'waves'; step: number } | { error: string } {
    const kinds = ENTITY_KINDS[this.state.plan.genre];
    if (typeof kind !== 'string' || !kinds[kind]) return { error: `${this.state.plan.genre} entity kinds: ${Object.keys(kinds).join(', ')}` };
    return { name: kind, ...kinds[kind] };
  }

  changeEntities(args: Record<string, unknown>, sign: 1 | -1): Record<string, unknown> {
    const kind = this.entityKind(args.kind);
    if ('error' in kind) return { ok: false, error: kind.error };
    const plan = this.state.plan;
    const hasQuestions = !!plan.questions?.length;
    const cardGenre = plan.genre === 'quiz' || plan.genre === 'edu_learn';
    if (cardGenre && kind.name === 'question' && sign > 0 && hasQuestions && args.question === undefined) {
      return { ok: false, error: 'this quiz has its own questions: pass "question" {q, correct, wrong} to add one' };
    }
    if (cardGenre && kind.name === 'question' && (args.question !== undefined || (sign < 0 && hasQuestions))) {
      const questions = [...(plan.questions || [])];
      if (sign > 0) {
        const parsed = quizQuestionSchema.safeParse(args.question);
        if (!parsed.success) return { ok: false, error: cap(parsed.error.issues[0]?.message || 'invalid question', 160) };
        questions.push(parsed.data);
      } else {
        const index = args.index === undefined ? questions.length - 1 : Number(args.index);
        if (!Number.isInteger(index) || index < 0 || index >= questions.length) return { ok: false, error: `index must be 0..${questions.length - 1}` };
        questions.splice(index, 1);
      }
      const next = gamePlanSchema.safeParse({ ...plan, questions });
      if (!next.success) return { ok: false, error: cap(next.error.issues[0]?.message || 'invalid', 160) };
      this.state.plan = next.data;
      return { ok: true, questions: questions.length };
    }
    const count = Math.max(1, Math.min(10, Math.floor(Number(args.count ?? 1)) || 1));
    const before = plan[kind.field] as number;
    const limits: Record<string, [number, number]> = { collectibleCount: [3, 30], obstacleCount: [0, 20], levelLength: [6, 30], waves: [1, 6] };
    const [min, max] = limits[kind.field];
    const after = Math.max(min, Math.min(max, before + sign * count * kind.step));
    if (after === before) return { ok: false, error: `${kind.field} is already at its ${sign > 0 ? 'maximum' : 'minimum'} (${before})` };
    this.state.plan = gamePlanSchema.parse({ ...plan, [kind.field]: after });
    return { ok: true, kind: kind.name, field: kind.field, from: before, to: after, clamped: Math.abs(after - before) !== count * kind.step };
  }

  proposeAssertions(raw: unknown): Record<string, unknown> {
    const layoutKeys = this.state.lastTest?.layout ? Object.entries(this.state.lastTest.layout).filter(([, v]) => typeof v === 'number').map(([k]) => k) : undefined;
    const { accepted, rejected } = validateAssertions(raw, this.state.plan.genre, layoutKeys);
    this.state.assertions = accepted;
    return { ok: rejected.length === 0, accepted: accepted.map((a) => a.id), rejected };
  }

  async testRun(): Promise<Record<string, unknown>> {
    if (this.state.testRuns >= this.state.maxTestRuns) return { ok: false, error: `test-run budget used (${this.state.maxTestRuns}); finish now` };
    this.state.testRuns += 1;
    const plan = this.state.plan;
    const assertions = this.state.assertions;
    const outcome = await this.env.testRun(plan, assertions);
    this.state.lastTest = outcome;
    this.state.lastTestedHash = planHash(plan, assertions);
    return {
      ok: outcome.passed,
      passed: outcome.passed,
      ...(outcome.code ? { failure: outcome.code, message: cap(outcome.message || '', 300) } : {}),
      markers: outcome.markers.slice(0, 4).map((m) => cap(m, 200)),
      layout: outcome.layout,
      assertions: outcome.assertionResults,
      diagnostics: diagSummary(outcome.diagnostics, 6),
      testRunsLeft: this.state.maxTestRuns - this.state.testRuns,
    };
  }

  diagnostics(): Record<string, unknown> {
    const t = this.state.lastTest;
    if (!t) return { ok: false, error: 'no test run yet' };
    return { ok: true, passed: t.passed, failure: t.code, message: cap(t.message || '', 500), markers: t.markers.slice(0, 10).map((m) => cap(m, 240)), assertions: t.assertionResults, diagnostics: diagSummary(t.diagnostics, 20), peakRssMb: t.peakRssMb, durationMs: t.durationMs };
  }

  screenshotMeta(): Record<string, unknown> {
    const meta = this.env.sceneMeta();
    return meta ? { ok: true, ...meta } : { ok: false, error: 'no scene built yet: call engine_test_run first' };
  }

  finish(summary: unknown): Record<string, unknown> {
    this.state.finished = true;
    this.state.finishSummary = typeof summary === 'string' ? cap(summary, 300) : undefined;
    return { ok: true };
  }

  async call(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
    switch (name as AgentToolName) {
      case 'engine_plan_inspect': return this.inspect();
      case 'engine_plan_set': return this.setPlan(args.changes ?? args);
      case 'engine_entity_add': return this.changeEntities(args, 1);
      case 'engine_entity_remove': return this.changeEntities(args, -1);
      case 'engine_assert_propose': return this.proposeAssertions(args.assertions);
      case 'engine_test_run': return this.testRun();
      case 'engine_diagnostics': return this.diagnostics();
      case 'engine_screenshot_meta': return this.screenshotMeta();
      case 'engine_finish': return this.finish(args.summary);
      default: return { ok: false, error: `unknown tool ${name}; tools: ${AGENT_TOOL_NAMES.join(', ')}` };
    }
  }
}
