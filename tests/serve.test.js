import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/serve.mjs', import.meta.url));

// Claude를 부르기 전에 끝나는 요청만 보낸다. 비용이 들지 않는다.
test('local server serves the API, rejects other origins and hides .env', async t => {
  const env = { ...process.env, PORT: '4999', KV_REST_API_URL: '', KV_REST_API_TOKEN: '', UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '', NAVER_CLIENT_ID: '', NAVER_CLIENT_SECRET: '' };
  const child = spawn(process.execPath, [script], { env });
  t.after(() => child.kill());
  await once(child.stdout, 'data');
  const base = 'http://127.0.0.1:4999';

  const bad = await fetch(`${base}/api/recommend`, { method: 'POST', body: '{}' });
  assert.equal(bad.status, 400);

  const foreign = await fetch(`${base}/api/recommend`, {
    method: 'POST',
    headers: { Origin: 'https://example.com' },
    body: '{}',
  });
  assert.equal(foreign.status, 403);

  const huge = await fetch(`${base}/api/recommend`, { method: 'POST', body: 'a'.repeat(100_000) });
  assert.equal(huge.status, 413);

  assert.equal((await fetch(`${base}/.env`)).status, 404);

  // 투표 저장소가 없으면 로컬에서는 메모리에 저장한다.
  const place = { id: '1', name: '가', category: '음식점', distance: 10, url: 'http://place.map.kakao.com/1' };
  const created = await fetch(`${base}/api/polls`, { method: 'POST', body: JSON.stringify({ title: 't', places: [place] }) });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const voted = await fetch(`${base}/api/polls`, { method: 'PUT', body: JSON.stringify({ id, voter: 'voter-aaaa', placeId: '1' }) });
  assert.deepEqual((await voted.json()).counts, { 1: 1 });
  assert.equal((await fetch(`${base}/api/polls?id=${id}`)).status, 200);
  assert.equal((await fetch(`${base}/api/reviews?q=a`)).status, 503); // 네이버 키가 없으면 안내
});
