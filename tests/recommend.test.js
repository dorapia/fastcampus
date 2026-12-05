import { test } from 'node:test';
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import { createHandler, validateInput } from '../lib/recommend-core.js';

const ok = { situation: '비 와', candidates: [{ name: '가', category: '음식점 > 한식', distance: 100 }] };
const reply = (obj, stop = 'end_turn') => ({ stop_reason: stop, content: [{ type: 'text', text: JSON.stringify(obj) }] });
const req = body => new Request('http://x/api/recommend', { method: 'POST', body });

function fake(result) {
  const calls = [];
  const client = {
    beta: {
      messages: {
        create: async params => {
          calls.push(params);
          if (result instanceof Error) throw result;
          return result;
        },
      },
    },
  };
  return { client, calls };
}

test('valid request returns pick and asks Claude with the right settings', async () => {
  const { client, calls } = fake(reply({ index: 0, reason: '따뜻해요' }));
  const res = await createHandler(client)(req(JSON.stringify(ok)));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { index: 0, reason: '따뜻해요' });
  assert.equal(calls[0].model, 'claude-sonnet-5-5');
  assert.equal(calls[0].output_config.effort, 'low');
  assert.equal(calls[0].fallbacks, 'default');
  assert.deepEqual(JSON.parse(calls[0].messages[0].content), ok);
});

test('bad input is 400 and never calls Claude', async () => {
  const c = ok.candidates[0];
  const bad = [
    'not json',
    'null',
    JSON.stringify({ ...ok, situation: 'a'.repeat(201) }),
    JSON.stringify({ ...ok, candidates: [] }),
    JSON.stringify({ ...ok, candidates: Array(46).fill(c) }),
    JSON.stringify({ ...ok, candidates: [{ ...c, name: '' }] }),
    JSON.stringify({ ...ok, candidates: [{ ...c, distance: 1001 }] }),
    JSON.stringify({ ...ok, candidates: [{ ...c, distance: 1.5 }] }),
  ];
  for (const body of bad) {
    const { client, calls } = fake(reply({ index: 0, reason: '' }));
    const res = await createHandler(client)(req(body));
    assert.equal(res.status, 400, body.slice(0, 40));
    assert.equal(calls.length, 0);
  }
});

test('only POST is accepted', async () => {
  const { client, calls } = fake(reply({ index: 0, reason: '' }));
  const res = await createHandler(client)(new Request('http://x/api/recommend', { method: 'GET' }));
  assert.equal(res.status, 405);
  assert.equal(calls.length, 0);
});

test('extra fields such as coordinates are dropped', () => {
  const r = validateInput({ ...ok, lat: 1, candidates: [{ ...ok.candidates[0], x: '127' }] });
  assert.deepEqual(r.value, ok);
});

test('missing situation is allowed and sent as empty', () => {
  const r = validateInput({ candidates: ok.candidates });
  assert.equal(r.ok, true);
  assert.equal(r.value.situation, '');
});

test('refusal, truncation, out-of-range index, broken JSON give 502', async () => {
  const broken = { stop_reason: 'end_turn', content: [{ type: 'text', text: '{' }] };
  const none = { stop_reason: 'end_turn', content: [] };
  const cases = [
    reply({}, 'refusal'),
    reply({ index: 0, reason: 'x' }, 'max_tokens'),
    reply({ index: 5, reason: 'x' }),
    reply({ index: -1, reason: 'x' }),
    reply({ index: 0 }),
    broken,
    none,
  ];
  for (const result of cases) {
    const res = await createHandler(fake(result).client)(req(JSON.stringify(ok)));
    assert.equal(res.status, 502);
  }
});

test('api errors map to status without leaking details', async () => {
  const headers = new Headers();
  const limited = new Anthropic.RateLimitError(429, { error: { message: 'secret detail' } }, 'secret detail', headers);
  const server = new Anthropic.APIError(500, { error: { message: 'secret detail' } }, 'secret detail', headers);
  const first = await createHandler(fake(limited).client)(req(JSON.stringify(ok)));
  const second = await createHandler(fake(server).client)(req(JSON.stringify(ok)));
  assert.equal(first.status, 429);
  assert.equal(second.status, 502);
  for (const res of [first, second]) {
    assert.doesNotMatch(JSON.stringify(await res.json()), /secret detail/);
  }
});

test('after a fallback, the answer is taken from the last text block', async () => {
  const content = [
    { type: 'text', text: '{"ind' },
    { type: 'fallback' },
    { type: 'text', text: JSON.stringify({ index: 0, reason: '대체 모델' }) },
  ];
  const res = await createHandler(fake({ stop_reason: 'end_turn', content }).client)(req(JSON.stringify(ok)));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { index: 0, reason: '대체 모델' });
});

test('output size and reason length are bounded', async () => {
  const { client, calls } = fake(reply({ index: 0, reason: '가'.repeat(2000) }));
  const res = await createHandler(client)(req(JSON.stringify(ok)));
  assert.equal(calls[0].max_tokens, 800);
  assert.equal((await res.json()).reason.length, 300);
});
