import { createPollsHandler } from '../lib/polls-core.js';
import { redisStoreFromEnv } from '../lib/redis-store.js';

// 투표 저장소(Upstash Redis)의 주소와 토큰은 Vercel 환경 변수에서 읽는다. 없으면 503을 돌려준다.
const handler = createPollsHandler(redisStoreFromEnv());

export const GET = handler;
export const POST = handler;
export const PUT = handler;
