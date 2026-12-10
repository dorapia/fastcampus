import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPollsHandler, memoryStore } from '../lib/polls-core.js';
import { redisStoreFromEnv } from '../lib/redis-store.js';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const port = Number(process.env.PORT) || 4173;
const origins = [`http://localhost:${port}`, `http://127.0.0.1:${port}`];

// 로컬 AI 추천·블로그 후기·투표 저장소 키. 셸에 이미 있는 값이 우선한다.
try {
  process.loadEnvFile(join(root, '.env'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

// 투표 저장소가 설정돼 있지 않으면 로컬에서는 메모리에 저장한다(서버를 끄면 사라짐).
const polls = createPollsHandler(redisStoreFromEnv() ?? memoryStore());
const routes = {
  '/api/recommend': async () => (await import('../api/recommend.js')).POST,
  '/api/reviews': async () => (await import('../api/reviews.js')).GET,
  '/api/polls': async () => polls,
};

// Vercel에서 쓰는 것과 같은 함수를 로컬에서도 실행한다.
async function api(path, req, res) {
  const send = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(body);
  };
  // 다른 웹사이트가 내 컴퓨터의 서버를 불러 API 비용을 쓰지 못하게 한다.
  const { origin } = req.headers;
  if (origin && !origins.includes(origin)) return send(403, '{}');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= 20_000) chunks.push(chunk);
  }
  if (size > 20_000) return send(413, '{}');
  const handler = await routes[path]();
  const init = { method: req.method };
  if (req.method === 'POST' || req.method === 'PUT') init.body = Buffer.concat(chunks);
  const response = await handler(new Request(origins[0] + req.url, init));
  send(response.status, await response.text());
}

createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (Object.hasOwn(routes, path)) return await api(path, req, res);
    const file = join(root, path === '/' ? 'index.html' : path);
    const hidden = path.split('/').some(part => part.startsWith('.'));
    if (!file.startsWith(root + sep) || hidden || !types[extname(file)]) throw new Error('not found');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': `${types[extname(file)]}; charset=utf-8` });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
