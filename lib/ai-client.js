// mode: 'pick'은 count곳을 고르고, 'filter'는 조건에 맞는 곳을 모두 고른다.
// 돌려주는 값: [{ place, reason }]
export async function requestRecommendation(fetchFn, situation, places, { mode = 'pick', count = 1 } = {}) {
  const candidates = places.map(({ name, category, distance }) => ({
    name: name.slice(0, 60),
    category: category.slice(0, 80),
    distance,
  }));
  const response = await fetchFn('/api/recommend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ situation, mode, count, candidates }),
  });
  if (!response.ok) throw new Error(`recommend ${response.status}`);
  const { picks } = await response.json();
  if (!Array.isArray(picks)) throw new Error('bad answer');
  const seen = new Set();
  const result = [];
  for (const item of picks) {
    const { index, reason } = item ?? {};
    if (!Number.isInteger(index) || index < 0 || index >= places.length || typeof reason !== 'string') {
      throw new Error('bad answer');
    }
    if (seen.has(index)) continue;
    seen.add(index);
    result.push({ place: places[index], reason });
  }
  if (mode === 'pick' && !result.length) throw new Error('bad answer');
  return result;
}
