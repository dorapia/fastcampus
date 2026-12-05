import Anthropic from '@anthropic-ai/sdk';
import { createHandler } from '../lib/recommend-core.js';

// ANTHROPIC_API_KEY는 Vercel 환경 변수에서 읽는다.
const client = new Anthropic({ timeout: 20_000, maxRetries: 1 });

export const POST = createHandler(client);
