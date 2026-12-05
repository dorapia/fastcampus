import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/serve.mjs', import.meta.url));

// Claude를 부르기 전에 끝나는 요청만 보낸다. 비용이 들지 않는다.
test('local server serves the API, rejects other origins and hides .env', async t => {
  const child = spawn(process.execPath, [script], { env: { ...process.env, PORT: '4999' } });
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
});
