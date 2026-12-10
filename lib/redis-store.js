// Upstash Redis REST API로 투표를 저장한다.
// Vercel 마켓플레이스에서 Upstash Redis를 연결하면 KV_REST_API_URL / KV_REST_API_TOKEN 이 자동으로 들어온다.
export function redisStoreFromEnv(env = process.env, fetchFn = fetch) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  return createRedisStore(url, token, fetchFn);
}

export function createRedisStore(baseUrl, token, fetchFn = fetch) {
  async function pipeline(commands) {
    const response = await fetchFn(`${baseUrl.replace(/\/$/, '')}/pipeline`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(commands),
    });
    if (!response.ok) throw new Error(`redis ${response.status}`);
    const results = await response.json();
    const failed = results.find(r => r.error);
    if (failed) throw new Error('redis command failed');
    return results.map(r => r.result);
  }

  const votesKey = id => `poll:${id}:votes`;

  return {
    async get(key) {
      const [value] = await pipeline([['GET', key]]);
      return value ?? null;
    },
    async setPoll(id, value, ttl) {
      await pipeline([['SET', `poll:${id}`, value, 'EX', String(ttl)]]);
    },
    async getVotes(id) {
      const [flat] = await pipeline([['HGETALL', votesKey(id)]]);
      const votes = {};
      for (let i = 0; i + 1 < (flat ?? []).length; i += 2) votes[flat[i]] = flat[i + 1];
      return votes;
    },
    async setVote(id, voter, placeId, ttl) {
      await pipeline([['HSET', votesKey(id), voter, placeId], ['EXPIRE', votesKey(id), String(ttl)]]);
    },
    async removeVote(id, voter) {
      await pipeline([['HDEL', votesKey(id), voter]]);
    },
  };
}
