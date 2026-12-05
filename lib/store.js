export function loadList(storage, key) {
  try {
    const value = JSON.parse(storage.getItem(key));
    return Array.isArray(value) ? value.filter(v => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function saveList(storage, key, list) {
  try {
    storage.setItem(key, JSON.stringify(list));
  } catch {
    // 저장이 막혀 있으면 이번 방문 동안만 유지한다.
  }
}
