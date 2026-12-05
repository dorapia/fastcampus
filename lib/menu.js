export function addMenu(list, name) {
  const value = name.trim();
  if (!value || value.length > 30 || list.includes(value)) return list;
  return [...list, value];
}

export function removeMenu(list, name) {
  return list.filter(item => item !== name);
}

export function pickOne(items, previous = null, random = Math.random) {
  const pool = items.length > 1 ? items.filter(item => item !== previous) : items;
  return pool.length ? pool[Math.floor(random() * pool.length)] : null;
}
