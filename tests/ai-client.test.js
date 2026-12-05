import { test } from 'node:test';
import assert from 'node:assert/strict';
import { requestRecommendation } from '../lib/ai-client.js';

const places = [
  { id: 'a1', name: '가', category: '음식점 > 한식', distance: 100, url: 'http://u/1' },
  { id: 'b2', name: '나', category: '음식점 > 일식', distance: 200, url: 'http://u/2' },
];

function fakeFetch(status, body) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  return { fn, calls };
}

test('sends only name, category, distance', async () => {
  const { fn, calls } = fakeFetch(200, { index: 0, reason: 'r' });
  await requestRecommendation(fn, '비 와', places);
  assert.equal(calls[0].url, '/api/recommend');
  assert.equal(calls[0].init.method, 'POST');
  const sent = JSON.parse(calls[0].init.body);
  assert.deepEqual(sent, {
    situation: '비 와',
    candidates: [
      { name: '가', category: '음식점 > 한식', distance: 100 },
      { name: '나', category: '음식점 > 일식', distance: 200 },
    ],
  });
  assert.doesNotMatch(calls[0].init.body, /a1|http:\/\/u/);
});

test('clips over-long names and categories to the server limits', async () => {
  const { fn, calls } = fakeFetch(200, { index: 0, reason: 'r' });
  await requestRecommendation(fn, '', [{ ...places[0], name: 'x'.repeat(100), category: 'y'.repeat(200) }]);
  const [candidate] = JSON.parse(calls[0].init.body).candidates;
  assert.equal(candidate.name.length, 60);
  assert.equal(candidate.category.length, 80);
});

test('maps index back to place', async () => {
  const { fn } = fakeFetch(200, { index: 1, reason: '따뜻해요' });
  assert.deepEqual(await requestRecommendation(fn, '', places), { place: places[1], reason: '따뜻해요' });
});

test('rejects on non-200 and on a bad index', async () => {
  await assert.rejects(requestRecommendation(fakeFetch(502, { error: 'x' }).fn, '', places));
  await assert.rejects(requestRecommendation(fakeFetch(200, { index: 2, reason: 'r' }).fn, '', places));
  await assert.rejects(requestRecommendation(fakeFetch(200, { index: -1, reason: 'r' }).fn, '', places));
  await assert.rejects(requestRecommendation(fakeFetch(200, { index: 0 }).fn, '', places));
});

test('rejects when the network fails', async () => {
  const down = async () => { throw new TypeError('network'); };
  await assert.rejects(requestRecommendation(down, '', places));
});
