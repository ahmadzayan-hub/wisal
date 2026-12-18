'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Anthropic = require('@anthropic-ai/sdk');
const router = require('../lib/ai-router');

const messages = [{ role: 'system', content: 'اكتب رسالتين.' }, { role: 'user', content: 'لزوجتي' }];
const all = { enabled: true, messages,
  openai: { apiKey: 'k1', model: 'm-openai' }, anthropic: { apiKey: 'k2', model: 'claude-opus-5-5' },
  gemini: { apiKey: 'k3', model: 'm-gemini' } };
const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
function deps({ openai, gemini, claude } = {}) {
  const calls = [];
  return { calls,
    fetchImpl: async (url, init) => {
      const body = JSON.parse(init.body); calls.push({ url, headers: init.headers, body });
      if (url.includes('api.openai.com')) return openai ? openai() : json(200, { choices: [{ message: { content: 'مسودة أ' } }] });
      return gemini ? gemini() : json(200, { candidates: [{ content: { parts: [{ text: 'النهائي' }] } }] });
    },
    anthropicClient: (apiKey) => ({ beta: { messages: { create: async (params) => {
      calls.push({ url: 'anthropic', apiKey, body: params });
      if (claude) return claude();
      return { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'مسودة ب' }] };
    } } } }) };
}

test('copies in both surfaces are identical', () => {
  const here = fs.readFileSync(path.join(__dirname, '../lib/ai-router.js'), 'utf8');
  const there = fs.readFileSync(path.join(__dirname, '../../telegram-wife-assistant/ai-router.js'), 'utf8');
  assert.equal(here, there);
});

test('both writers draft, Gemini edits the final text', async () => {
  const d = deps();
  const out = await router.run(all, d);
  assert.deepEqual(out, { text: 'النهائي', drafted: ['openai', 'anthropic'], judged: true });
  const openai = d.calls.find((c) => c.url.includes('openai'));
  assert.equal(openai.headers.Authorization, 'Bearer k1');
  assert.equal(openai.body.model, 'm-openai');
  assert.equal('temperature' in openai.body, false);
  const claude = d.calls.find((c) => c.url === 'anthropic');
  assert.equal(claude.body.system, 'اكتب رسالتين.');
  assert.deepEqual(claude.body.messages, [{ role: 'user', content: 'لزوجتي' }]);
  assert.equal(claude.body.fallbacks, 'default');
  assert.equal('temperature' in claude.body, false);
  const judge = d.calls.find((c) => c.url.includes('generativelanguage'));
  assert.match(judge.url, /models\/m-gemini:generateContent$/);
  assert.equal(judge.headers['x-goog-api-key'], 'k3');
  const prompt = judge.body.contents[0].parts[0].text;
  assert.ok(prompt.includes('مسودة أ') && prompt.includes('مسودة ب') && prompt.includes('لزوجتي'));
});

test('one writer failing still yields a judged result', async () => {
  const out = await router.run(all, deps({ openai: () => json(401, { error: {} }) }));
  assert.deepEqual(out.drafted, ['anthropic']);
  assert.equal(out.judged, true);
});

test('judge failure keeps the first draft', async () => {
  const out = await router.run(all, deps({ gemini: () => json(500, {}) }));
  assert.deepEqual(out, { text: 'مسودة أ', drafted: ['openai', 'anthropic'], judged: false });
});

test('no Gemini configured returns the first draft without a judge call', async () => {
  const d = deps();
  const out = await router.run({ ...all, gemini: { apiKey: '', model: '' } }, d);
  assert.equal(out.judged, false);
  assert.equal(d.calls.some((c) => c.url.includes('generativelanguage')), false);
});

test('all writers failing surfaces the first provider error', async () => {
  const d = deps({ openai: () => json(429, { error: {} }), claude: () => { throw new Anthropic.AuthenticationError(401, {}, 'bad', new Headers()); } });
  await assert.rejects(router.run(all, d), (e) => e.code === 'rate_limit' && e.provider === 'openai');
  const only = { ...all, openai: { apiKey: '', model: '' } };
  await assert.rejects(router.run(only, d), (e) => e.code === 'authentication' && e.provider === 'anthropic'
    && router.publicMessage(e) === 'مفتاح Claude غير صالح.');
});

test('Claude refusal is an error, not a draft', async () => {
  const d = deps({ claude: () => ({ stop_reason: 'refusal', content: [] }) });
  const out = await router.run(all, d);
  assert.deepEqual(out.drafted, ['openai']);
});

test('guards: disabled, no writer, missing model id, oversize, cancel', async () => {
  const d = deps();
  await assert.rejects(router.run({ ...all, enabled: false }, d), { code: 'disabled' });
  await assert.rejects(router.run({ ...all, openai: { apiKey: 'k', model: '' }, anthropic: {} }, d), { code: 'missing_key' });
  await assert.rejects(router.run({ ...all, messages: [{ role: 'user', content: 'x'.repeat(16001) }] }, d), { code: 'too_long' });
  assert.equal(d.calls.length, 0);
  const ac = new AbortController(); ac.abort();
  const aborting = deps();
  aborting.fetchImpl = async (_u, init) => { if (init.signal.aborted) throw new Error('aborted'); };
  aborting.anthropicClient = () => ({ beta: { messages: { create: async () => { throw new Error('aborted'); } } } });
  await assert.rejects(router.run({ ...all, signal: ac.signal }, aborting), { code: 'cancelled' });
});
