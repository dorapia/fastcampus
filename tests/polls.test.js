import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPollsHandler, memoryStore, newId } from '../lib/polls-core.js';
import { createRedisStore, redisStoreFromEnv } from '../lib/redis-store.js';

const place = id => ({ id, name: `가게${id}`, category: '음식점 > 한식', distance: 100, url: `http://place.map.kakao.com/${id}` });
const share = { title: '점심 후보', places: [place('1'), place('2')] };
const base = 'http://x/api/polls';
const call = (handler, method, body, query = '') =>
  handler(new Request(base + query, { method, body: body === undefined ? undefined : JSON.stringify(body) }));

test('without a store every request is 503', async () => {
  const res = await call(createPollsHandler(null), 'POST', share);
  assert.equal(res.status, 503);
});

test('create, view, vote, change and cancel', async () => {
  const handler = createPollsHandler(memoryStore(), () => 'AbCdEfGh23');
  const created = await call(handler, 'POST', share);
  assert.equal(created.status, 201);
  assert.deepEqual(await created.json(), { id: 'AbCdEfGh23' });

  const view = await (await call(handler, 'GET', undefined, '?id=AbCdEfGh23&voter=voter-aaaa')).json();
  assert.deepEqual(view.counts, { 1: 0, 2: 0 });
  assert.equal(view.mine, null);
  assert.equal(view.places[0].url, 'https://place.map.kakao.com/1');

  const v1 = await (await call(handler, 'PUT', { id: 'AbCdEfGh23', voter: 'voter-aaaa', placeId: '1' })).json();
  await call(handler, 'PUT', { id: 'AbCdEfGh23', voter: 'voter-bbbb', placeId: '1' });
  assert.equal(v1.mine, '1');

  const changed = await (await call(handler, 'PUT', { id: 'AbCdEfGh23', voter: 'voter-aaaa', placeId: '2' })).json();
  assert.deepEqual(changed.counts, { 1: 1, 2: 1 });
  assert.equal(changed.voters, 2);

  const cancelled = await (await call(handler, 'PUT', { id: 'AbCdEfGh23', voter: 'voter-aaaa', placeId: null })).json();
  assert.deepEqual(cancelled.counts, { 1: 1, 2: 0 });
  assert.equal(cancelled.mine, null);
});

test('bad input is rejected', async () => {
  const handler = createPollsHandler(memoryStore(), () => 'AbCdEfGh23');
  await call(handler, 'POST', share);
  const cases = [
    ['POST', { title: 't', places: [] }],
    ['POST', 'not an object'],
    ['GET', undefined, '?id=short'],
    ['GET', undefined, '?id=AbCdEfGh23&voter=<x>'],
    ['PUT', { id: 'AbCdEfGh23', voter: 'voter-aaaa', placeId: '999' }],
    ['PUT', { id: 'AbCdEfGh23', voter: 'x', placeId: '1' }],
    ['PUT', { id: 'AbCdEfGh23', voter: 'voter-aaaa', placeId: 1 }],
  ];
  for (const [method, body, query] of cases) {
    assert.equal((await call(handler, method, body, query)).status, 400, `${method} ${JSON.stringify(body)} ${query}`);
  }
  assert.equal((await call(handler, 'GET', undefined, '?id=Zzzzzzzzzz')).status, 404);
  assert.equal((await call(handler, 'DELETE')).status, 405);
});

test('store failures become 502 without details', async () => {
  const broken = { ...memoryStore(), setPoll: async () => { throw new Error('secret token'); } };
  const res = await call(createPollsHandler(broken), 'POST', share);
  assert.equal(res.status, 502);
  assert.doesNotMatch(await res.text(), /secret/);
});

test('newId makes 10 url-safe characters', () => {
  const id = newId();
  assert.match(id, /^[A-Za-z0-9]{10}$/);
  assert.notEqual(newId(), id);
});

test('redis store sends pipeline commands with the token', async () => {
  const calls = [];
  const replies = [[{ result: 'OK' }], [{ result: '{"a":1}' }], [{ result: 1 }, { result: 1 }], [{ result: ['v1', '1', 'v2', '2'] }], [{ result: 1 }]];
  const fetchFn = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, json: async () => replies.shift() };
  };
  const store = createRedisStore('https://r.upstash.io/', 'tok', fetchFn);
  await store.setPoll('abc', '{"a":1}', 60);
  assert.equal(await store.get('poll:abc'), '{"a":1}');
  await store.setVote('abc', 'v1', '1', 60);
  assert.deepEqual(await store.getVotes('abc'), { v1: '1', v2: '2' });
  await store.removeVote('abc', 'v1');
  assert.equal(calls[0].url, 'https://r.upstash.io/pipeline');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok');
  assert.deepEqual(JSON.parse(calls[0].init.body), [['SET', 'poll:abc', '{"a":1}', 'EX', '60']]);
  assert.deepEqual(JSON.parse(calls[2].init.body), [['HSET', 'poll:abc:votes', 'v1', '1'], ['EXPIRE', 'poll:abc:votes', '60']]);
});

test('redis store throws on errors and env decides whether it exists', async () => {
  const store = createRedisStore('https://r', 't', async () => ({ ok: true, json: async () => [{ error: 'WRONGTYPE' }] }));
  await assert.rejects(store.get('k'));
  const down = createRedisStore('https://r', 't', async () => ({ ok: false, status: 401 }));
  await assert.rejects(down.get('k'));
  assert.equal(redisStoreFromEnv({}), null);
  assert.ok(redisStoreFromEnv({ KV_REST_API_URL: 'https://r', KV_REST_API_TOKEN: 't' }));
  assert.ok(redisStoreFromEnv({ UPSTASH_REDIS_REST_URL: 'https://r', UPSTASH_REDIS_REST_TOKEN: 't' }));
});
