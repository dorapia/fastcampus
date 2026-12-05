export function toPlace(doc) {
  return {
    id: doc.id,
    name: doc.place_name,
    category: doc.category_name,
    distance: Number(doc.distance),
    url: doc.place_url,
  };
}

export function filterByTypes(places, types) {
  if (!types.length) return places;
  return places.filter(place => types.includes(place.category.split('>')[1]?.trim()));
}

export function pickPlace(places, recentIds, random = Math.random) {
  const fresh = places.filter(place => !recentIds.includes(place.id));
  const pool = fresh.length ? fresh : places;
  return {
    place: pool.length ? pool[Math.floor(random() * pool.length)] : null,
    ignoredRecent: !fresh.length && places.length > 0,
  };
}

export function pushRecent(recentIds, id) {
  return [id, ...recentIds.filter(other => other !== id)].slice(0, 5);
}
