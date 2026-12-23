import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { backendRoute, forwardToBackend } from '../preview-worker/worker.js';

const env = { BACKEND_URL: 'https://backend.example/', WAITLIST_VIA_BACKEND: 'false' };
const jsonRes = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

test('only health, contact and (opt-in) waitlist reach the backend', () => {
  assert.equal(backendRoute('GET', '/api/v1/health', env), '/api/v1/health');
  assert.equal(backendRoute('POST', '/api/v1/contact', env), '/api/v1/contact');
  assert.equal(backendRoute('POST', '/api/v1/waitlist', env), null);
  assert.equal(backendRoute('POST', '/api/v1/waitlist', { ...env, WAITLIST_VIA_BACKEND: 'true' }), '/api/v1/waitlist');
  assert.equal(backendRoute('POST', '/api/v1/generate', env), null);
  assert.equal(backendRoute('GET', '/api/v1/jobs', env), null);
  assert.equal(backendRoute('POST', '/api/v1/auth/login', env), null);
});

test('forwards to BACKEND_URL with the visitor IP and marks the answer', async () => {
  let seen;
  const fake = async (url, init) => { seen = { url, init }; return jsonRes(200, { status: 'ok' }); };
  const req = new Request('https://preview.example/api/v1/health', { headers: { 'cf-connecting-ip': '203.0.113.9', authorization: 'Bearer x' } });
  const res = await forwardToBackend(req, '/api/v1/health', env, fake);
  assert.equal(seen.url, 'https://backend.example/api/v1/health');
  assert.equal(seen.init.headers.get('x-forwarded-for'), '203.0.113.9');
  assert.equal(seen.init.headers.get('authorization'), null);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-sina-api'), 'backend');
});

test('an HTML wake page becomes JSON 503 BACKEND_ASLEEP', async () => {
  const fake = async () => new Response('<html>Waking up</html>', { status: 503, headers: { 'content-type': 'text/html' } });
  const res = await forwardToBackend(new Request('https://p.example/api/v1/health'), '/api/v1/health', env, fake);
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error.code, 'BACKEND_ASLEEP');
});

test('no BACKEND_URL → nothing is forwarded', async () => {
  assert.equal(await forwardToBackend(new Request('https://p.example/api/v1/health'), '/api/v1/health', {}, async () => { throw new Error('called'); }), null);
});

test('waitlist stays 503 NOT_OPEN_YET while WAITLIST_VIA_BACKEND is off', async () => {
  const req = new Request('https://p.example/api/v1/waitlist', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  const res = await worker.fetch(req, env);
  assert.equal(res.status, 503);
  assert.equal((await res.json()).error.code, 'NOT_OPEN_YET');
});

test('other API paths stay 404 in the browse-only preview', async () => {
  const res = await worker.fetch(new Request('https://p.example/api/v1/generate', { method: 'POST' }), env);
  assert.equal(res.status, 404);
});
