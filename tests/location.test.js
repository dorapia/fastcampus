import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getPosition, locationMessage } from '../lib/location.js';

test('a position is returned as lat and lng', async () => {
  const geo = { getCurrentPosition: ok => ok({ coords: { latitude: 1, longitude: 2 } }) };
  assert.deepEqual(await getPosition(geo), { lat: 1, lng: 2 });
});

test('a browser that never answers ends as a timeout', async () => {
  const silent = { getCurrentPosition: () => {} };
  await assert.rejects(getPosition(silent, 20), { code: 3 });
});

test('a missing geolocation API is reported', async () => {
  await assert.rejects(getPosition(undefined), { message: 'unsupported' });
});

test('each failure has its own guidance and offers place search', () => {
  const messages = [{ code: 1 }, { code: 2 }, { code: 3 }, new Error('unsupported')].map(locationMessage);
  assert.equal(new Set(messages).size, 4);
  for (const message of messages) assert.match(message, /장소를 검색/);
  assert.match(messages[0], /권한/);
});
