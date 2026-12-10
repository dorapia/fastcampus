import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toPlace, filterByTypes, pickPlace, pickPlaces, pushRecent, regionOf } from '../lib/places-core.js';
import { createLatest } from '../lib/latest.js';

const p = (id, category) => ({ id, name: id, category, distance: 1, url: '' });
const list = [p('1', '음식점 > 한식 > 국수'), p('2', '음식점 > 일식'), p('3', '음식점')];

test('toPlace converts kakao fields', () => {
  assert.deepEqual(toPlace({ id: '9', place_name: '가', category_name: '음식점 > 분식', distance: '230', place_url: 'u', address_name: '서울 영등포구 여의도동 1' }),
    { id: '9', name: '가', category: '음식점 > 분식', distance: 230, url: 'u', address: '서울 영등포구 여의도동 1' });
  assert.equal(toPlace({ id: '1', place_name: 'a', category_name: '', distance: '1', place_url: 'u' }).address, '');
});

test('filterByTypes', () => {
  assert.equal(filterByTypes(list, []).length, 3);
  assert.deepEqual(filterByTypes(list, ['한식', '일식']).map(x => x.id), ['1', '2']);
});

test('pickPlace excludes recent, relaxes when all recent', () => {
  for (let i = 0; i < 20; i++) assert.notEqual(pickPlace(list, ['1']).place.id, '1');
  const all = pickPlace(list, ['1', '2', '3']);
  assert.ok(list.includes(all.place));
  assert.equal(all.ignoredRecent, true);
  assert.deepEqual(pickPlace([], [], () => 0), { place: null, ignoredRecent: false });
});

test('pickPlaces returns count distinct places, fresh first', () => {
  const many = ['1', '2', '3', '4', '5'].map(id => p(id, '음식점'));
  const { picks, ignoredRecent } = pickPlaces(many, ['1', '2'], 3, Math.random);
  assert.equal(picks.length, 3);
  assert.equal(new Set(picks.map(x => x.id)).size, 3);
  assert.ok(picks.every(x => !['1', '2'].includes(x.id)));
  assert.equal(ignoredRecent, false);
});

test('pickPlaces tops up with recent places and never exceeds the list', () => {
  const many = ['1', '2', '3'].map(id => p(id, '음식점'));
  const topped = pickPlaces(many, ['1', '2'], 3, Math.random);
  assert.equal(topped.picks[0].id, '3');
  assert.equal(topped.picks.length, 3);
  assert.equal(topped.ignoredRecent, true);
  assert.equal(pickPlaces(many, [], 5).picks.length, 3);
  assert.equal(pickPlaces(many, [], 5).ignoredRecent, false);
  assert.deepEqual(pickPlaces([], [], 3), { picks: [], ignoredRecent: false });
});

test('regionOf finds the neighbourhood for the review search', () => {
  assert.equal(regionOf('서울 영등포구 여의도동 23-1'), '여의도동');
  assert.equal(regionOf('서울 중구 을지로2가 100'), '을지로2가');
  assert.equal(regionOf('경기 김포시 고촌읍 신곡리 1'), '신곡리');
  assert.equal(regionOf(''), '');
});

test('pushRecent keeps 5 unique, newest first', () => {
  assert.deepEqual(pushRecent(['a', 'b', 'c', 'd', 'e'], 'c'), ['c', 'a', 'b', 'd', 'e']);
  assert.deepEqual(pushRecent(['a', 'b', 'c', 'd', 'e'], 'f'), ['f', 'a', 'b', 'c', 'd']);
  assert.equal(pushRecent(['a', 'b', 'c', 'd', 'e'], 'f', 15).length, 6);
});

test('only the latest request is current', () => {
  const next = createLatest();
  const first = next(), second = next();
  assert.equal(first(), false);
  assert.equal(second(), true);
});
