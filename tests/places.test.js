import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toPlace, filterByTypes, pickPlace, pushRecent } from '../lib/places-core.js';
import { createLatest } from '../lib/latest.js';

const p = (id, category) => ({ id, name: id, category, distance: 1, url: '' });
const list = [p('1', '음식점 > 한식 > 국수'), p('2', '음식점 > 일식'), p('3', '음식점')];

test('toPlace converts kakao fields', () => {
  assert.deepEqual(toPlace({ id: '9', place_name: '가', category_name: '음식점 > 분식', distance: '230', place_url: 'u' }),
    { id: '9', name: '가', category: '음식점 > 분식', distance: 230, url: 'u' });
});

test('filterByTypes', () => {
  assert.equal(filterByTypes(list, []).length, 3);
  assert.deepEqual(filterByTypes(list, ['한식', '일식']).map(x => x.id), ['1', '2']);
});

test('pickPlace excludes recent, relaxes when all recent', () => {
  assert.equal(pickPlace(list, ['1'], () => 0).place.id, '2');
  assert.deepEqual(pickPlace(list, ['1', '2', '3'], () => 0), { place: list[0], ignoredRecent: true });
  assert.deepEqual(pickPlace([], [], () => 0), { place: null, ignoredRecent: false });
});

test('pushRecent keeps 5 unique, newest first', () => {
  assert.deepEqual(pushRecent(['a', 'b', 'c', 'd', 'e'], 'c'), ['c', 'a', 'b', 'd', 'e']);
  assert.deepEqual(pushRecent(['a', 'b', 'c', 'd', 'e'], 'f'), ['f', 'a', 'b', 'c', 'd']);
});

test('only the latest request is current', () => {
  const next = createLatest();
  const first = next(), second = next();
  assert.equal(first(), false);
  assert.equal(second(), true);
});
