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

const pick = (...items) => ({ picks: items.map(([index, reason]) => ({ index, reason })) });
const three = { ...ok, candidates: ['가', '나', '다', '라'].map((name, i) => ({ name, category: '음식점 > 한식', distance: i * 100 })) };

test('valid request returns pick and asks Claude with the right settings', async () => {
  const { client, calls } = fake(reply(pick([0, '따뜻해요'])));
  const res = await createHandler(client)(req(JSON.stringify(ok)));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { picks: [{ index: 0, reason: '따뜻해요' }] });
  assert.equal(calls[0].model, 'claude-sonnet-5-5');
  assert.equal(calls[0].output_config.effort, 'low');
  assert.equal(calls[0].fallbacks, 'default');
  assert.deepEqual(JSON.parse(calls[0].messages[0].content), ok);
  assert.match(calls[0].system, /정확히 1곳/);
});

test('count asks for that many distinct picks and is clipped to the candidates', async () => {
  const { client, calls } = fake(reply(pick([2, 'a'], [2, 'dup'], [0, 'b'], [3, 'c'])));
  const res = await createHandler(client)(req(JSON.stringify({ ...three, count: 3 })));
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).picks.map(p => p.index), [2, 0, 3]);
  assert.match(calls[0].system, /정확히 3곳/);

  const small = fake(reply(pick([0, 'a'])));
  const res2 = await createHandler(small.client)(req(JSON.stringify({ ...ok, count: 5 })));
  assert.equal(res2.status, 200);
  assert.match(small.calls[0].system, /정확히 1곳/);
});

test('too few distinct picks is a failure', async () => {
  const res = await createHandler(fake(reply(pick([1, 'a'], [1, 'b']))).client)(req(JSON.stringify({ ...three, count: 2 })));
  assert.equal(res.status, 502);
});

test('filter mode returns every match, possibly none', async () => {
  const { client, calls } = fake(reply(pick([3, 'x'], [1, 'y'])));
  const res = await createHandler(client)(req(JSON.stringify({ ...three, mode: 'filter' })));
  assert.deepEqual((await res.json()).picks.map(p => p.index), [3, 1]);
  assert.match(calls[0].system, /모두 고른다/);
  const none = await createHandler(fake(reply(pick())).client)(req(JSON.stringify({ ...three, mode: 'filter' })));
  assert.equal(none.status, 200);
  assert.deepEqual(await none.json(), { picks: [] });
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
    JSON.stringify({ ...ok, count: 0 }),
    JSON.stringify({ ...ok, count: 6 }),
    JSON.stringify({ ...ok, count: '3' }),
    JSON.stringify({ ...ok, mode: 'all' }),
    JSON.stringify({ ...ok, mode: 'filter', situation: '  ' }),
  ];
  for (const body of bad) {
    const { client, calls } = fake(reply(pick([0, ''])));
    const res = await createHandler(client)(req(body));
    assert.equal(res.status, 400, body.slice(0, 40));
    assert.equal(calls.length, 0);
  }
});

test('only POST is accepted', async () => {
  const { client, calls } = fake(reply(pick([0, ''])));
  const res = await createHandler(client)(new Request('http://x/api/recommend', { method: 'GET' }));
  assert.equal(res.status, 405);
  assert.equal(calls.length, 0);
});

test('extra fields such as coordinates are dropped', () => {
  const r = validateInput({ ...ok, lat: 1, candidates: [{ ...ok.candidates[0], x: '127' }] });
  assert.deepEqual(r.value, ok);
  assert.equal(r.mode, 'pick');
  assert.equal(r.count, 1);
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
    reply(pick([0, 'x']), 'max_tokens'),
    reply(pick([5, 'x'])),
    reply(pick([-1, 'x'])),
    reply({ picks: [{ index: 0 }] }),
    reply(pick()),
    reply({ index: 0, reason: 'old shape' }),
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
    { type: 'text', text: JSON.stringify(pick([0, '대체 모델'])) },
  ];
  const res = await createHandler(fake({ stop_reason: 'end_turn', content }).client)(req(JSON.stringify(ok)));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), pick([0, '대체 모델']));
});

test('output size and reason length are bounded', async () => {
  const { client, calls } = fake(reply(pick([0, '가'.repeat(2000)])));
  const res = await createHandler(client)(req(JSON.stringify(ok)));
  assert.equal(calls[0].max_tokens, 1200);
  assert.equal((await res.json()).picks[0].reason.length, 300);
  const many = Array.from({ length: 20 }, (_, i) => [i, 'x']);
  const big = { ...ok, mode: 'filter', candidates: Array.from({ length: 20 }, (_, i) => ({ name: `가${i}`, category: '', distance: i })) };
  const filtered = fake(reply(pick(...many)));
  const res2 = await createHandler(filtered.client)(req(JSON.stringify(big)));
  assert.equal(filtered.calls[0].max_tokens, 2000);
  assert.equal((await res2.json()).picks.length, 15);
});
