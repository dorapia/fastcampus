export function toPlace(doc) {
  return {
    id: doc.id,
    name: doc.place_name,
    category: doc.category_name,
    distance: Number(doc.distance),
    url: doc.place_url,
    address: doc.address_name ?? '',
  };
}

export function filterByTypes(places, types) {
  if (!types.length) return places;
  return places.filter(place => types.includes(place.category.split('>')[1]?.trim()));
}

// 섞은 사본에서 앞쪽 count개를 쓴다.
function shuffled(list, random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// 최근에 뽑힌 곳을 빼고 count곳을 고른다. 모자라면 최근 곳으로 채우고 ignoredRecent를 켠다.
export function pickPlaces(places, recentIds, count = 1, random = Math.random) {
  const fresh = places.filter(place => !recentIds.includes(place.id));
  const stale = places.filter(place => recentIds.includes(place.id));
  const picks = shuffled(fresh, random).slice(0, count);
  const short = Math.min(count, places.length) - picks.length;
  if (short > 0) picks.push(...shuffled(stale, random).slice(0, short));
  return { picks, ignoredRecent: short > 0 };
}

export function pickPlace(places, recentIds, random = Math.random) {
  const { picks, ignoredRecent } = pickPlaces(places, recentIds, 1, random);
  return { place: picks[0] ?? null, ignoredRecent };
}

export function pushRecent(recentIds, id, limit = 5) {
  return [id, ...recentIds.filter(other => other !== id)].slice(0, limit);
}

// "서울 영등포구 여의도동 23-1" → "여의도동". 후기 검색어를 좁히는 데만 쓴다.
export function regionOf(address = '') {
  const parts = address.split(/\s+/).filter(Boolean);
  for (let i = parts.length - 1; i >= 0; i--) {
    if (/(동|읍|면|가|리)$/.test(parts[i]) && !/^\d/.test(parts[i])) return parts[i];
  }
  return parts[1] ?? '';
}
