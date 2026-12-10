import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanShare, cleanPlace, encodeShare, decodeShare, tally, MAX_SHARED } from '../lib/share-core.js';

const place = (id, extra = {}) => ({
  id, name: `가게${id}`, category: '음식점 > 한식', distance: 120, url: `http://place.map.kakao.com/${id}`, ...extra,
});

test('cleanPlace keeps only known fields and forces https', () => {
  assert.deepEqual(cleanPlace({ ...place('123'), lat: 37, evil: '<script>' }), {
    id: '123', name: '가게123', category: '음식점 > 한식', distance: 120,
    url: 'https://place.map.kakao.com/123', reason: '', address: '',
  });
});

test('cleanPlace rejects links that are not kakao place pages', () => {
  for (const url of ['javascript:alert(1)', 'https://evil.com/123', 'https://place.map.kakao.com/12?x=1', 'https://place.map.kakao.com.evil.com/1']) {
    assert.equal(cleanPlace(place('1', { url })), null, url);
  }
  assert.equal(cleanPlace(place('abc')), null);
  assert.equal(cleanPlace(place('1', { name: '' })), null);
  assert.equal(cleanPlace(place('1', { distance: 1.5 })), null);
  assert.equal(cleanPlace(place('1', { reason: 'x'.repeat(301) })), null);
});

test('cleanShare limits the number of places and rejects duplicates', () => {
  assert.equal(cleanShare({ title: 't', places: [] }), null);
  assert.equal(cleanShare({ title: 't', places: Array.from({ length: MAX_SHARED + 1 }, (_, i) => place(String(i + 1))) }), null);
  assert.equal(cleanShare({ title: 't', places: [place('1'), place('1')] }), null);
  assert.equal(cleanShare({ title: 'x'.repeat(61), places: [place('1')] }), null);
  assert.equal(cleanShare({ places: [place('1')] }).title, '');
});

test('encodeShare and decodeShare round-trip korean text', () => {
  const share = cleanShare({ title: '여의도역 근처 점심 후보', places: [place('1', { reason: '국물이 있어요', address: '서울 영등포구 여의도동 1' }), place('22')] });
  const encoded = encodeShare(share);
  assert.match(encoded, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeShare(encoded), share);
});

test('decodeShare rejects garbage', () => {
  assert.equal(decodeShare('!!!'), null);
  assert.equal(decodeShare(''), null);
  assert.equal(decodeShare(Buffer.from('{"t":"x","p":[["1","a","b",1,"","","x"]]}').toString('base64url'))?.places.length, 1);
  assert.equal(decodeShare(Buffer.from('{"t":"x","p":[["no","a","b",1]]}').toString('base64url')), null);
});

test('tally counts one vote per voter and ignores unknown places', () => {
  assert.deepEqual(tally({ a: '1', b: '1', c: '2', d: '999' }, [place('1'), place('2'), place('3')]), { 1: 2, 2: 1, 3: 0 });
});
