import { createReviewsHandler } from '../lib/reviews-core.js';

// NAVER API HUB에서 발급한 키. Vercel 환경 변수에만 넣는다.
const handler = createReviewsHandler({
  clientId: process.env.NAVER_CLIENT_ID,
  clientSecret: process.env.NAVER_CLIENT_SECRET,
});

export const GET = handler;
