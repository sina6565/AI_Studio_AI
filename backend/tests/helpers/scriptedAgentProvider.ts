/**
 * Scripted mock model for the game builder agent loop (no network, no keys).
 *
 * It reads the conversation it is given and answers like a careful agent:
 * adapt the plan (title / labels / colours / numbers, quiz questions),
 * propose genre-correct assertions, test, read diagnostics and make the game
 * easier on a failure, then finish. `native` answers through chatWithTools
 * (function calling); `json` exposes only generateText and answers with the
 * JSON-action protocol. Options let a test force bad behaviour.
 */
import { randomUUID } from 'crypto';
import type { GeneratedContent, IProvider, ToolCall, ToolChatMessage, ToolChatParams, ToolChatResult } from '../../src/providers/interfaces/IProvider';

export interface ScriptOptions {
  mode: 'native' | 'json';
  /** Assertion the self-test cannot meet (agent must fall back or fix it). */
  impossibleAssertion?: boolean;
  /** Extra plan changes in the first turn (e.g. to break the level). */
  firstChanges?: Record<string, unknown>;
  /** Make every model call throw (provider down). */
  down?: boolean;
  /** Reply with prose instead of actions. */
  prose?: boolean;
  /** Language of in-game text. */
  language?: 'en' | 'fa';
}

const SAFE_ASSERTIONS: Record<string, Array<Record<string, unknown>>> = {
  arena3d: [{ id: 'enough_pickups', kind: 'pass_metric', metric: 'total', op: '>=', value: 3 }],
  platformer2d: [{ id: 'reached_flag', kind: 'pass_metric', metric: 'frames', op: '>', value: 0 }],
  runner2d: [{ id: 'finished', kind: 'pass_metric', metric: 'frames', op: '>', value: 0 }],
  runner3d: [{ id: 'finished', kind: 'pass_metric', metric: 'frames', op: '>', value: 0 }],
  topdown_shooter2d: [{ id: 'cleared_waves', kind: 'pass_metric', metric: 'waves', op: '>=', value: 1 }],
  match3: [{ id: 'hit_target', kind: 'pass_metric', metric: 'score', op: '>=', value: 1 }],
  flyer2d: [{ id: 'no_hits', kind: 'pass_metric', metric: 'hits', op: '==', value: 0 }],
  quiz: [{ id: 'all_correct', kind: 'pass_metric', metric: 'correct', op: '>=', value: 3 }],
  racing2d: [{ id: 'won', kind: 'pass_metric', metric: 'place', op: '==', value: 1 }],
  tower_defense2d: [{ id: 'held', kind: 'pass_metric', metric: 'waves', op: '>=', value: 1 }],
  memory_pairs: [{ id: 'cleared_fast', kind: 'pass_metric', metric: 'turns_used', op: '<=', value: 60 }],
  maze: [{ id: 'escaped_fast', kind: 'pass_metric', metric: 'steps_used', op: '<=', value: 400 }],
  slide_puzzle: [{ id: 'solved_fast', kind: 'pass_metric', metric: 'moves_used', op: '<=', value: 400 }],
};

function lastToolResults(messages: ToolChatMessage[]): Array<{ name: string; result: any }> {
  const out: Array<{ name: string; result: any }> = [];
  for (const m of messages) {
    if (m.role === 'tool') {
      let result: any = {};
      try { result = JSON.parse(m.content); } catch { /* ignore */ }
      out.push({ name: m.name, result });
    }
  }
  return out;
}

function genreOf(messages: ToolChatMessage[]): string {
  const results = lastToolResults(messages);
  for (let i = results.length - 1; i >= 0; i -= 1) {
    const plan = results[i].result?.plan;
    if (plan?.genre) return plan.genre;
  }
  const kickoff = messages.find((m) => m.role === 'user' && m.content.includes('Starting plan'));
  const match = kickoff && (kickoff as { content: string }).content.match(/"genre":"([a-z0-9_]+)"/);
  return match ? match[1] : 'arena3d';
}

/** Next actions for the conversation so far. */
export function scriptedActions(messages: ToolChatMessage[], options: ScriptOptions): Array<{ name: string; arguments: Record<string, unknown> }> {
  const results = lastToolResults(messages);
  const genre = genreOf(messages);
  const fa = options.language === 'fa';
  if (!results.length) {
    const changes: Record<string, unknown> = {
      title: fa ? 'ماجرای سینا' : 'Sina Scripted Quest',
      winText: fa ? 'آفرین، بردی!' : 'Well done!',
      colors: { item: '#ffd700' },
      ...(genre === 'quiz' ? { questions: [
        { q: fa ? 'پایتخت ایران کجاست؟' : 'What is the capital of France?', correct: fa ? 'تهران' : 'Paris', wrong: fa ? ['شیراز', 'تبریز', 'مشهد'] : ['Rome', 'Berlin', 'Madrid'] },
        { q: fa ? 'دو به علاوه دو؟' : 'What is two plus two?', correct: fa ? 'چهار' : 'Four', wrong: fa ? ['سه', 'پنج'] : ['Three', 'Five'] },
        { q: fa ? 'رنگ آسمان؟' : 'What colour is a clear sky?', correct: fa ? 'آبی' : 'Blue', wrong: fa ? ['سبز', 'قرمز'] : ['Green', 'Red'] },
        { q: fa ? 'خورشید ستاره است؟' : 'Is the Sun a star?', correct: fa ? 'بله' : 'Yes', wrong: fa ? ['خیر'] : ['No'] },
        { q: fa ? 'یخ از چه ساخته شده؟' : 'What is ice made of?', correct: fa ? 'آب' : 'Water', wrong: fa ? ['شن', 'سنگ'] : ['Sand', 'Stone'] },
      ] } : {}),
      ...(options.firstChanges || {}),
    };
    const assertions = options.impossibleAssertion
      ? [{ id: 'impossible', kind: 'pass_metric', metric: (SAFE_ASSERTIONS[genre][0] as any).metric, op: '<', value: -1000 }]
      : SAFE_ASSERTIONS[genre];
    return [
      { name: 'engine_plan_inspect', arguments: {} },
      { name: 'engine_plan_set', arguments: { changes } },
      { name: 'engine_assert_propose', arguments: { assertions } },
    ];
  }
  const tests = results.filter((r) => r.name === 'engine_test_run');
  const last = results[results.length - 1];
  if (!tests.length) return [{ name: 'engine_screenshot_meta', arguments: {} }, { name: 'engine_test_run', arguments: {} }];
  const lastTest = tests[tests.length - 1].result;
  if (last.name === 'engine_test_run' && lastTest.passed) return [{ name: 'engine_screenshot_meta', arguments: {} }, { name: 'engine_finish', arguments: { summary: 'self-test passed' } }];
  if (last.name === 'engine_test_run' && !lastTest.passed) return [{ name: 'engine_diagnostics', arguments: {} }];
  if (last.name === 'engine_diagnostics') {
    const shorter: Record<string, string> = { arena3d: 'obstacle', runner2d: 'segment', runner3d: 'segment', platformer2d: 'platform' };
    return [
      { name: 'engine_plan_set', arguments: { changes: { difficulty: 'easy' } } },
      ...(shorter[genre] ? [{ name: 'engine_entity_remove', arguments: { kind: shorter[genre], count: 2 } }] : []),
      { name: 'engine_test_run', arguments: {} },
    ];
  }
  return [{ name: 'engine_finish', arguments: { summary: 'done' } }];
}

function base(name: string): Omit<IProvider, 'generateText' | 'chatWithTools'> {
  const unsupported = async (): Promise<GeneratedContent> => { throw new Error('unsupported'); };
  return {
    name,
    capabilities: ['text_generation'],
    initialize: async () => undefined,
    generateImage: unsupported, generateVideo: unsupported, generateAudio: unsupported, synthesizeSpeech: unsupported,
    healthCheck: async () => true,
    getRateLimit: async () => ({ remaining: 0, resetTime: 0, limit: 0 }),
    validateInput: async () => ({ valid: true }),
    validateCredentials: async () => true,
  };
}

/** Rebuild a ToolChatMessage[] from the JSON-mode transcript prompt (enough for the script). */
function messagesFromTranscript(prompt: string): ToolChatMessage[] {
  const messages: ToolChatMessage[] = [];
  const kickoff = prompt.match(/USER:\n([\s\S]*?)(?:\n\n(?:YOU|TOOL RESULT)|$)/);
  if (kickoff) messages.push({ role: 'user', content: kickoff[1] });
  for (const match of prompt.matchAll(/TOOL RESULT \(([a-z_]+)\):\n([^\n]*)/g)) messages.push({ role: 'tool', toolCallId: 'x', name: match[1], content: match[2] });
  return messages;
}

export class ScriptedAgentProvider {
  readonly calls: Array<{ mode: 'native' | 'json'; tools: string[] }> = [];
  constructor(private readonly options: ScriptOptions) {}

  provider(): IProvider {
    const self = this;
    const name = `scripted-${this.options.mode}`;
    const generateText = async (params: { prompt: string }): Promise<GeneratedContent> => {
      if (self.options.down) throw Object.assign(new Error('provider down'), { statusCode: 503 });
      const actions = self.options.prose ? [] : scriptedActions(messagesFromTranscript(params.prompt), self.options);
      self.calls.push({ mode: 'json', tools: actions.map((a) => a.name) });
      const text = self.options.prose ? 'Sure! I would make a great game.' : JSON.stringify({ calls: actions.map((a) => ({ tool: a.name, args: a.arguments })) });
      return { id: randomUUID(), url: '', format: 'text/plain', size: text.length, text, metadata: { provider: name, usage: { total_tokens: 400 } } };
    };
    if (this.options.mode === 'json') return { ...base(name), generateText } as IProvider;
    const chatWithTools = async (params: ToolChatParams): Promise<ToolChatResult> => {
      if (self.options.down) throw Object.assign(new Error('provider down'), { statusCode: 503 });
      const actions = self.options.prose ? [] : scriptedActions(params.messages, self.options);
      self.calls.push({ mode: 'native', tools: actions.map((a) => a.name) });
      const toolCalls: ToolCall[] = actions.map((a) => ({ id: randomUUID(), name: a.name, arguments: a.arguments }));
      return { text: self.options.prose ? 'Sure! I would make a great game.' : '', toolCalls, provider: name, model: 'script', usage: { totalTokens: 500 } };
    };
    return { ...base(name), generateText, chatWithTools } as IProvider;
  }
}
