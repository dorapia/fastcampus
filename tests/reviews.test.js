import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReviewsHandler, plainText, toReview } from '../lib/reviews-core.js';

const get = (handler, q) => handler(new Request(`http://x/api/reviews${q === undefined ? '' : `?q=${encodeURIComponent(q)}`}`));

function fakeNaver(status, body) {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({ url, init });
    return { ok: status === 200, status, json: async () => body };
  };
  return { fetchFn, calls };
}

const item = {
  title: '<b>여의도</b> 김치찌개 &amp; 계란말이 후기',
  description: '점심에 다녀왔어요 &quot;강추&quot; &#39;또&#39; <b>방문</b>',
  link: 'https://blog.naver.com/someone/123',
  bloggername: '점심러',
  postdate: '20261201',
};

test('plainText strips tags and decodes entities', () => {
  assert.equal(plainText('<b>a</b> &amp; &lt;b&gt; &#x41;&#66;'), 'a & <b> AB');
});

test('toReview keeps safe links only', () => {
  assert.deepEqual(toReview(item), {
    title: '여의도 김치찌개 & 계란말이 후기',
    description: '점심에 다녀왔어요 "강추" \'또\' 방문',
    blogger: '점심러',
    date: '2026.12.01',
    link: 'https://blog.naver.com/someone/123',
  });
  assert.equal(toReview({ ...item, link: 'javascript:alert(1)' }), null);
  assert.equal(toReview({ ...item, link: 'http://blog.naver.com/a/1' }).link, 'https://blog.naver.com/a/1');
});

test('calls NAVER API HUB with the keys and returns up to 3 posts, cached by the CDN', async () => {
  const { fetchFn, calls } = fakeNaver(200, { total: 42, items: [item, item, item, item] });
  const res = await get(createReviewsHandler({ clientId: 'id', clientSecret: 'secret', fetchFn }), '김치찌개집 여의도동');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.items.length, 3);
  assert.equal(body.total, 42);
  assert.match(res.headers.get('Cache-Control'), /s-maxage=86400/);
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, 'https://naverapihub.apigw.ntruss.com/search/v1/blog');
  assert.equal(url.searchParams.get('query'), '김치찌개집 여의도동');
  assert.equal(url.searchParams.get('display'), '3');
  assert.deepEqual(calls[0].init.headers, { 'X-NCP-APIGW-API-KEY-ID': 'id', 'X-NCP-APIGW-API-KEY': 'secret' });
});

test('missing keys, bad queries and naver errors', async () => {
  assert.equal((await get(createReviewsHandler({}), 'a')).status, 503);
  const ok = createReviewsHandler({ clientId: 'id', clientSecret: 's', fetchFn: fakeNaver(200, { items: [] }).fetchFn });
  assert.equal((await get(ok, '')).status, 400);
  assert.equal((await get(ok, 'x'.repeat(81))).status, 400);
  assert.equal((await get(ok)).status, 400);
  assert.equal((await ok(new Request('http://x/api/reviews?q=a', { method: 'POST' }))).status, 405);
  const failing = createReviewsHandler({ clientId: 'id', clientSecret: 's', fetchFn: fakeNaver(401, {}).fetchFn });
  const res = await get(failing, 'a');
  assert.equal(res.status, 502);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
});
