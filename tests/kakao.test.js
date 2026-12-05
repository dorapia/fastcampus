import { test } from 'node:test';
import assert from 'node:assert/strict';
import { searchRestaurants } from '../places.js';

function fakeKakao(pages) {
  const calls = [];
  const Status = { OK: 'OK', ZERO_RESULT: 'ZERO_RESULT', ERROR: 'ERROR' };
  globalThis.window = { kakao: { maps: {
    LatLng: class { constructor(lat, lng) { this.lat = lat; this.lng = lng; } },
    services: {
      Status,
      SortBy: { DISTANCE: 'distance' },
      Places: class {
        categorySearch(code, callback, options) {
          calls.push({ code, ...options });
          const { status = 'OK', docs = [], next = false } = pages[options.page - 1];
          callback(docs, status, { hasNextPage: next });
        }
      },
    },
  } } };
  return calls;
}

const doc = id => ({ id, place_name: id, category_name: '음식점', distance: '5', place_url: 'u' });
const at = { lat: 37, lng: 127 };

test('collects at most 3 pages of restaurants', async () => {
  const calls = fakeKakao([1, 2, 3, 4].map(n => ({ docs: [doc(String(n))], next: true })));
  const places = await searchRestaurants(at, 500);
  assert.deepEqual(places.map(p => p.id), ['1', '2', '3']);
  assert.equal(calls.length, 3);
  assert.equal(calls[0].code, 'FD6');
  assert.equal(calls[0].radius, 500);
  assert.equal(calls[0].sort, 'distance');
});

test('zero result is an empty list', async () => {
  fakeKakao([{ status: 'ZERO_RESULT' }]);
  assert.deepEqual(await searchRestaurants(at, 300), []);
});

test('search error rejects', async () => {
  fakeKakao([{ status: 'ERROR' }]);
  await assert.rejects(searchRestaurants(at, 300));
});
