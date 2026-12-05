export async function requestRecommendation(fetchFn, situation, places) {
  const candidates = places.map(({ name, category, distance }) => ({
    name: name.slice(0, 60),
    category: category.slice(0, 80),
    distance,
  }));
  const response = await fetchFn('/api/recommend', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ situation, candidates }),
  });
  if (!response.ok) throw new Error(`recommend ${response.status}`);
  const { index, reason } = await response.json();
  if (!Number.isInteger(index) || index < 0 || index >= places.length || typeof reason !== 'string') {
    throw new Error('bad answer');
  }
  return { place: places[index], reason };
}
