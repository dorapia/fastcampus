// 공유·투표에 쓰는 가게 정보. 브라우저와 서버가 같은 검사를 쓴다.
export const MAX_SHARED = 15;

const text = (value, min, max) => typeof value === 'string' && value.length >= min && value.length <= max;
const KAKAO_URL = /^https?:\/\/place\.map\.kakao\.com\/\d{1,20}$/;

// 받은 값에서 필요한 필드만 남긴다. 하나라도 이상하면 null.
export function cleanPlace(item) {
  if (!item || typeof item !== 'object') return null;
  const { id, name, category, distance, url, reason = '', address = '' } = item;
  if (!text(id, 1, 20) || !/^\d+$/.test(id)) return null;
  if (!text(name, 1, 60) || !text(category, 0, 80) || !text(reason, 0, 300) || !text(address, 0, 100)) return null;
  if (!Number.isInteger(distance) || distance < 0 || distance > 20_000) return null;
  if (!text(url, 1, 60) || !KAKAO_URL.test(url)) return null;
  return { id, name, category, distance, url: url.replace(/^http:/, 'https:'), reason, address };
}

export function cleanShare(body) {
  if (!body || typeof body !== 'object') return null;
  const title = body.title ?? '';
  if (!text(title, 0, 60)) return null;
  const { places } = body;
  if (!Array.isArray(places) || places.length < 1 || places.length > MAX_SHARED) return null;
  const clean = [];
  const ids = new Set();
  for (const item of places) {
    const place = cleanPlace(item);
    if (!place || ids.has(place.id)) return null;
    ids.add(place.id);
    clean.push(place);
  }
  return { title, places: clean };
}

// 투표 저장소가 없을 때 쓰는 링크: 결과를 주소 안에 담는다(투표는 안 됨).
const toBase64Url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = str => Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export function encodeShare(share) {
  const short = {
    t: share.title,
    p: share.places.map(p => [p.id, p.name, p.category, p.distance, p.reason || '', p.address || '']),
  };
  return toBase64Url(new TextEncoder().encode(JSON.stringify(short)));
}

export function decodeShare(str) {
  try {
    const { t, p } = JSON.parse(new TextDecoder().decode(fromBase64Url(str)));
    if (!Array.isArray(p)) return null;
    return cleanShare({
      title: t,
      places: p.map(([id, name, category, distance, reason, address]) => ({
        id, name, category, distance, reason, address, url: `https://place.map.kakao.com/${id}`,
      })),
    });
  } catch {
    return null;
  }
}

// 투표 수 세기: { 투표자: 가게id } → { 가게id: 표 수 }
export function tally(votes, places) {
  const ids = new Set(places.map(p => p.id));
  const counts = {};
  for (const id of ids) counts[id] = 0;
  for (const placeId of Object.values(votes)) if (ids.has(placeId)) counts[placeId] += 1;
  return counts;
}
