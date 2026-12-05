import { KAKAO_JS_KEY } from './config.js';
import { toPlace } from './lib/places-core.js';

let loading = null;

export function loadKakao() {
  if (window.kakao?.maps?.services) return Promise.resolve();
  if (!KAKAO_JS_KEY) return Promise.reject(new Error('no-key'));
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?autoload=false&libraries=services&appkey=${encodeURIComponent(KAKAO_JS_KEY)}`;
    script.onload = () => window.kakao.maps.load(resolve);
    script.onerror = () => {
      script.remove();
      loading = null;
      reject(new Error('sdk'));
    };
    document.head.append(script);
  });
  return loading;
}

export function getMyLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('unsupported'));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      reject,
      { timeout: 10_000 },
    );
  });
}

// 카카오 검색 콜백을 Promise로 바꾼다. 결과 없음은 빈 배열이다.
function search(run) {
  const { Status } = window.kakao.maps.services;
  return new Promise((resolve, reject) => {
    run((docs, status, pagination) => {
      if (status === Status.OK) resolve({ docs, hasNext: Boolean(pagination?.hasNextPage) });
      else if (status === Status.ZERO_RESULT) resolve({ docs: [], hasNext: false });
      else reject(new Error('search'));
    });
  });
}

export async function searchSpots(keyword) {
  await loadKakao();
  const service = new window.kakao.maps.services.Places();
  const { docs } = await search(done => service.keywordSearch(keyword, done, { size: 5 }));
  return docs.map(d => ({ name: d.place_name, address: d.address_name, lat: Number(d.y), lng: Number(d.x) }));
}

export async function searchRestaurants({ lat, lng }, radius) {
  await loadKakao();
  const { maps } = window.kakao;
  const service = new maps.services.Places();
  const places = [];
  for (let page = 1; page <= 3; page++) {
    const { docs, hasNext } = await search(done => service.categorySearch('FD6', done, {
      location: new maps.LatLng(lat, lng),
      radius,
      sort: maps.services.SortBy.DISTANCE,
      size: 15,
      page,
    }));
    places.push(...docs.map(toPlace));
    if (!hasNext) break;
  }
  return places;
}
