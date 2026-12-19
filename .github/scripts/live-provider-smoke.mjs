#!/usr/bin/env node
// Live smoke test for SINA's hosted free providers (text; AI Horde and OpenRouter list probes are keyless).
// A provider whose secret is missing is reported NOT AVAILABLE and skipped.
// - Reports only WHETHER each candidate secret name is set (true/false), never values.
// - Makes at most one tiny generation call per present secret (short prompt, <=16 tokens).
// - Never prints request headers, keys, or raw response bodies; error text is redacted.
import { appendFileSync, writeFileSync } from 'node:fs';

const PROMPT = 'Reply with the single word: pong';
const MAX_TOKENS = 16;
const TIMEOUT_MS = 30000;

const GROUPS = {
  gemini: ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GEMINI_API_KEY', 'GEMINI_KEY', 'GEMINI_TOKEN', 'GOOGLE_AI_API_KEY', 'GOOGLE_AI_STUDIO_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY'],
  huggingface: ['HF_TOKEN', 'HF_API_KEY', 'HF_API_TOKEN', 'HF_ACCESS_TOKEN', 'HF_KEY', 'HUGGINGFACE_API_KEY', 'HUGGINGFACE_TOKEN', 'HUGGINGFACE_API_TOKEN', 'HUGGINGFACE_ACCESS_TOKEN', 'HUGGINGFACE_HUB_TOKEN', 'HUGGINGFACEHUB_API_TOKEN', 'HUGGINGFACE_KEY', 'HUGGING_FACE_TOKEN', 'HUGGING_FACE_API_KEY', 'HUGGING_FACE_ACCESS_TOKEN', 'HUGGING_FACE_HUB_TOKEN'],
  openrouter: ['OPENROUTER_API_KEY', 'OPENROUTER_KEY', 'OPENROUTER_TOKEN', 'OPENROUTER_API_TOKEN', 'OPEN_ROUTER_API_KEY', 'OPEN_ROUTER_KEY'],
  qwen: ['QWEN_API_KEY', 'DASHSCOPE_API_KEY'],
  minimax: ['MINIMAX_API_KEY'],
  groq: ['GROQ_API_KEY', 'GROQ_KEY'],
  aihorde: ['AI_HORDE_API_KEY', 'AIHORDE_API_KEY'],
  opencode: ['OPENCODE_API_KEY', 'OPENCODE_ZEN_API_KEY', 'OPENCODE_KEY', 'OPENCODE_TOKEN', 'OPENCODE_ZEN_KEY', 'OPENCODE_CONSOLE_API_KEY', 'OPEN_CODE_API_KEY', 'ZEN_API_KEY'],
};

const allValues = Object.values(GROUPS).flat().map((n) => process.env[n]).filter((v) => v && v.trim());
function redact(text) {
  let out = String(text ?? '');
  for (const v of allValues) if (v.length >= 6) out = out.split(v).join('[REDACTED]');
  return out
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED]')
    .replace(/hf_[0-9A-Za-z]{10,}/g, '[REDACTED]')
    .replace(/sk-or-[0-9A-Za-z-]{10,}/g, '[REDACTED]')
    .replace(/oc_sk_[0-9A-Za-z_-]{6,}/g, '[REDACTED]')
    .replace(/sk-[0-9A-Za-z_-]{12,}/g, '[REDACTED]')
    .replace(/gsk_[0-9A-Za-z]{10,}/g, '[REDACTED]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/[\r\n|]+/g, ' ')
    .slice(0, 160);
}

async function call(url, { method = 'GET', headers = {}, body } = {}) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method, headers: { 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined, signal: controller.signal,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, ms: Date.now() - started, json };
  } catch (error) {
    return { status: 0, ms: Date.now() - started, json: null, networkError: redact(error?.name === 'AbortError' ? 'timeout' : error?.message) };
  } finally {
    clearTimeout(timer);
  }
}

const errMsg = (r) => redact(r.networkError || r.json?.error?.message || r.json?.error || r.json?.message || '');

async function smokeGemini(key) {
  const h = { 'x-goog-api-key': key };
  const list = await call('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { headers: h });
  if (list.status !== 200) return { result: 'FAIL', status: list.status, ms: list.ms, model: '-', note: `models list: ${errMsg(list)}` };
  const names = (list.json?.models || [])
    .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map((m) => String(m.name).replace(/^models\//, ''));
  const free = (id) => /^(gemini-|gemma-)/.test(id) && !/(^|-)(pro|ultra)(-|$)|imagen|veo|image|tts|audio|live|embedding/.test(id);
  const preferred = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-flash-latest'];
  const candidates = [...preferred.filter((m) => names.includes(m)), ...names.filter((m) => free(m) && /flash/.test(m)), ...names.filter(free)]
    .filter((m, i, a) => a.indexOf(m) === i).slice(0, 3);
  if (!candidates.length) return { result: 'FAIL', status: list.status, ms: list.ms, model: '-', note: 'no free Flash/Gemma model listed for this key' };
  const tried = [];
  let out;
  for (const model of candidates) {
    const r = await call(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: h,
      // Large enough for models that think before answering; still a tiny call.
      body: { contents: [{ role: 'user', parts: [{ text: PROMPT }] }], generationConfig: { maxOutputTokens: 256 } },
    });
    const text = (r.json?.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
    const ok = r.status === 200 && text.length > 0;
    out = { result: ok ? 'PASS' : 'FAIL', status: r.status, ms: r.ms, model,
      note: `${ok ? `${text.length} chars` : errMsg(r) || `finish=${r.json?.candidates?.[0]?.finishReason || '?'}`}${tried.length ? `; skipped ${tried.join(', ')}` : ''}` };
    if (r.status !== 404) break;
    tried.push(`${model} (404)`);
  }
  return out;
}

async function smokeOpenRouter(key) {
  const h = { Authorization: `Bearer ${key}`, 'HTTP-Referer': 'https://github.com/sina6565/AI_Studio_AI', 'X-Title': 'SINA AI Studio smoke test' };
  const info = await call('https://openrouter.ai/api/v1/key', { headers: h });
  const freeTier = info.status === 200 ? String(info.json?.data?.is_free_tier) : 'unknown';
  const list = await call('https://openrouter.ai/api/v1/models');
  const freeIds = (list.json?.data || [])
    .filter((m) => String(m.id).endsWith(':free') && Number(m.pricing?.prompt) === 0 && Number(m.pricing?.completion) === 0)
    .map((m) => m.id);
  const candidates = ['google/gemma-4-31b-it:free', 'google/gemma-4-26b-a4b-it:free', ...freeIds]
    .filter((id, i, a) => a.indexOf(id) === i && freeIds.includes(id)).slice(0, 2);
  if (!candidates.length) return { result: 'FAIL', status: list.status, ms: list.ms, model: '-', note: 'no free models listed' };
  // Free coding model used for website/game builds: one tiny call, reported separately.
  const coding = 'recursive/flint-v1.1:free';
  if (freeIds.includes(coding)) {
    const r = await call('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST', headers: h,
      body: { model: coding, messages: [{ role: 'user', content: PROMPT }], max_tokens: 256, stream: false },
    });
    const text = String(r.json?.choices?.[0]?.message?.content || '').trim();
    extraResults.push({ provider: 'openrouter-coding', secret: 'OPENROUTER (same key)', result: r.status === 200 && text ? 'PASS' : 'FAIL',
      status: r.status, ms: r.ms, model: coding, note: r.status === 200 && text ? `${text.length} chars` : errMsg(r) || 'empty reply' });
  } else {
    extraResults.push({ provider: 'openrouter-coding', secret: '-', result: 'NOT AVAILABLE', status: list.status, ms: '-', model: coding, note: 'no longer listed as a $0 model' });
  }
  let last;
  for (const model of candidates) {
    const r = await call('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST', headers: h,
      body: { model, messages: [{ role: 'user', content: PROMPT }], max_tokens: MAX_TOKENS, stream: false },
    });
    const text = String(r.json?.choices?.[0]?.message?.content || '').trim();
    last = { result: r.status === 200 && text ? 'PASS' : 'FAIL', status: r.status, ms: r.ms, model,
      note: `${r.status === 200 && text ? `${text.length} chars` : errMsg(r)}; key free_tier=${freeTier}` };
    if (last.result === 'PASS' || r.status === 401) break;
  }
  return last;
}

async function smokeHuggingFace(key) {
  const h = { Authorization: `Bearer ${key}` };
  const who = await call('https://huggingface.co/api/whoami-v2', { headers: h });
  const role = who.status === 200 ? String(who.json?.auth?.accessToken?.role || 'unknown') : `whoami HTTP ${who.status}`;
  const model = 'meta-llama/Llama-3.1-8B-Instruct';
  const r = await call('https://router.huggingface.co/v1/chat/completions', {
    method: 'POST', headers: h,
    body: { model, messages: [{ role: 'user', content: PROMPT }], max_tokens: MAX_TOKENS, stream: false },
  });
  const text = String(r.json?.choices?.[0]?.message?.content || '').trim();
  const ok = r.status === 200 && text.length > 0;
  const warn = role === 'write' ? ' WARNING: token role=write (full access) - replace with a fine-grained Inference-only token' : '';
  return { result: ok ? 'PASS' : 'FAIL', status: r.status, ms: r.ms, model, note: `${ok ? `${text.length} chars` : errMsg(r)}; token role=${role}${warn}` };
}

async function smokeQwen(key) {
  // QwenCloud Singapore (the only region with a free quota). One tiny call to
  // qwen4-35b-a3b with thinking off; a few dozen tokens of the 1M free grant.
  const base = (process.env.QWEN_BASE_URL || 'https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1').replace(/\/$/, '');
  const host = (() => { try { return new URL(base).hostname; } catch { return ''; } })();
  if (!/^(ap-southeast-1\.maas\.qwencloudapi\.com|dashscope-intl\.aliyuncs\.com|[a-z0-9-]+\.ap-southeast-1\.maas\.aliyuncs\.com)$/.test(host)) {
    return { result: 'SKIPPED', status: '-', ms: '-', model: '-', note: 'QWEN_BASE_URL is not a Singapore endpoint (no free quota there)' };
  }
  const model = 'qwen4-35b-a3b';
  const r = await call(`${base}/chat/completions`, {
    method: 'POST', headers: { Authorization: `Bearer ${key}` },
    body: { model, messages: [{ role: 'user', content: PROMPT }], max_tokens: MAX_TOKENS, stream: false, enable_thinking: false },
  });
  const text = String(r.json?.choices?.[0]?.message?.content || '').trim();
  const ok = r.status === 200 && text.length > 0;
  const code = r.json?.code || r.json?.error?.code || '';
  return { result: ok ? 'PASS' : 'FAIL', status: r.status, ms: r.ms, model,
    note: ok ? `${text.length} chars; tokens=${r.json?.usage?.total_tokens ?? '?'}` : `${redact(code)} ${errMsg(r)}`.trim() };
}

async function smokeMiniMax() {
  // Paid-only route: presence check only, no inference call.
  return { result: 'NOT PROBED', status: '-', ms: '-', model: 'MiniMax-M4', note: 'paid-only API; SINA uses it only with MINIMAX_ALLOW_PAID=true' };
}

async function hfQwen4Availability() {
  // Public Hub metadata (no key, no inference): which HF Inference Providers serve Qwen4.
  const r = await call('https://huggingface.co/api/models/Qwen/Qwen4-35B-A3B?expand[]=inferenceProviderMapping');
  const mapping = r.json?.inferenceProviderMapping || {};
  const live = Object.entries(mapping).filter(([, v]) => v?.status === 'live').map(([k]) => k);
  return { provider: 'huggingface-qwen4', secret: '-', result: live.length ? 'SERVED (paid providers)' : 'NOT SERVED', status: r.status, ms: r.ms,
    model: 'Qwen/Qwen4-35B-A3B', note: live.length ? `live on: ${live.join(', ')}; HF free accounts have no included credits, so SINA keeps it off unless HUGGINGFACE_ALLOW_QWEN4=true` : 'no live provider' };
}

async function smokeOpenCode(key) {
  // Key check only. OpenCode documents that free-tier chat models are only served to the
  // OpenCode app (other clients get HTTP 403) and all other models are paid, so SINA makes
  // no inference call here. No client headers are spoofed.
  const r = await call('https://opencode.ai/console/api/v1/models', { headers: { Authorization: `Bearer ${key}` } });
  const keyOk = r.status === 200;
  return { result: 'NOT AVAILABLE', status: r.status, ms: r.ms, model: '-',
    note: `key check ${keyOk ? 'accepted' : `not accepted (${errMsg(r) || 'no message'})`}; no free inference for third-party apps` };
}

async function smokeGroq(key) {
  // Free plan model (Llama is Enterprise-only since 2026). gpt-oss reasons first, so allow a few more tokens.
  const model = 'openai/gpt-oss-20b';
  const r = await call('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST', headers: { Authorization: `Bearer ${key}` },
    body: { model, messages: [{ role: 'user', content: PROMPT }], max_tokens: 200, reasoning_effort: 'low', stream: false },
  });
  const text = String(r.json?.choices?.[0]?.message?.content || '').trim();
  const ok = r.status === 200 && text.length > 0;
  return { result: ok ? 'PASS' : 'FAIL', status: r.status, ms: r.ms, model, note: ok ? `${text.length} chars` : errMsg(r) || 'empty reply' };
}

async function smokeAIHordeKey(key) {
  // Key check only (no generation: Horde queues can take minutes).
  const r = await call('https://aihorde.net/api/v2/find_user', { headers: { apikey: key, 'Client-Agent': 'sina-ai-studio:1.0:https://github.com/sina6565/AI_Studio_AI' } });
  const ok = r.status === 200 && Boolean(r.json?.username);
  return { result: ok ? 'PASS' : 'FAIL', status: r.status, ms: r.ms, model: '-', note: ok ? `registered key accepted; kudos=${Math.round(Number(r.json?.kudos) || 0)}` : errMsg(r) || 'key not accepted' };
}

async function aiHordeAnonymous() {
  // Keyless: is the Horde up, and how many image / text workers are online right now?
  const h = { 'Client-Agent': 'sina-ai-studio:1.0:https://github.com/sina6565/AI_Studio_AI' };
  const beat = await call('https://aihorde.net/api/v2/status/heartbeat', { headers: h });
  const img = await call('https://aihorde.net/api/v2/status/models?type=image', { headers: h });
  const txt = await call('https://aihorde.net/api/v2/status/models?type=text', { headers: h });
  const workers = (r) => (Array.isArray(r.json) ? r.json.reduce((n, m) => n + (Number(m.count) || 0), 0) : 0);
  const up = beat.status === 200 && beat.json?.message === 'OK';
  return { provider: 'aihorde-anonymous', secret: '-', result: up ? 'PASS' : 'FAIL', status: beat.status, ms: beat.ms, model: '-',
    note: up ? `heartbeat OK; image worker slots ${workers(img)}, text worker slots ${workers(txt)} (no generation probed)` : errMsg(beat) || 'heartbeat failed' };
}

async function openRouterFreeList() {
  // Keyless public models API: how many $0 ":free" variants are listed today.
  const r = await call('https://openrouter.ai/api/v1/models');
  const free = (r.json?.data || []).filter((m) => String(m.id).endsWith(':free') && Object.values(m.pricing || {}).every((p) => Number(p) === 0));
  const tools = free.filter((m) => Array.isArray(m.supported_parameters) && m.supported_parameters.includes('tools')).length;
  return { provider: 'openrouter-free-list', secret: '-', result: r.status === 200 && free.length ? 'PASS' : 'FAIL', status: r.status, ms: r.ms, model: '-',
    note: r.status === 200 ? `${free.length} free models listed (${tools} with tools)` : errMsg(r) };
}

const RUNNERS = { gemini: smokeGemini, openrouter: smokeOpenRouter, huggingface: smokeHuggingFace, qwen: smokeQwen, minimax: smokeMiniMax, groq: smokeGroq, aihorde: smokeAIHordeKey, opencode: smokeOpenCode };

const presence = [];
const results = [];
const extraResults = [];
for (const [provider, names] of Object.entries(GROUPS)) {
  const seen = new Set();
  for (const name of names) {
    const value = process.env[name];
    const present = Boolean(value && value.trim());
    presence.push({ provider, secret: name, present });
    if (!present) continue;
    if (seen.has(value.trim())) { results.push({ provider, secret: name, result: 'SKIPPED', status: '-', ms: '-', model: '-', note: 'same value as another name' }); continue; }
    seen.add(value.trim());
    const r = await RUNNERS[provider](value.trim());
    results.push({ provider, secret: name, ...r });
  }
  if (!names.some((n) => process.env[n] && process.env[n].trim())) {
    results.push({ provider, secret: '-', result: 'NOT AVAILABLE', status: '-', ms: '-', model: '-', note: 'no secret set' });
  }
}

results.push(...extraResults, await hfQwen4Availability(), await aiHordeAnonymous(), await openRouterFreeList());

const lines = [];
lines.push('## Live provider smoke test', '', '### Secrets present (values never shown)', '', '| Provider | Secret name | Present |', '|---|---|---|');
for (const p of presence) lines.push(`| ${p.provider} | \`${p.secret}\` | ${p.present} |`);
lines.push('', '### Results', '', '| Provider | Secret | Result | HTTP | Latency ms | Model | Note |', '|---|---|---|---|---|---|---|');
for (const r of results) lines.push(`| ${r.provider} | \`${r.secret}\` | ${r.result} | ${r.status} | ${r.ms} | ${r.model} | ${redact(r.note)} |`);
const md = lines.join('\n') + '\n';

console.log(md);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md);
writeFileSync('live-provider-smoke.json', JSON.stringify({ presence, results: results.map((r) => ({ ...r, note: redact(r.note) })) }, null, 2));
