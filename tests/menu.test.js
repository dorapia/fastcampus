import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadList, saveList } from '../lib/store.js';
import { addMenu, removeMenu, pickOne } from '../lib/menu.js';

test('broken or blocked storage gives empty list', () => {
  assert.deepEqual(loadList({ getItem: () => '{oops' }, 'k'), []);
  assert.deepEqual(loadList({ getItem: () => '{"a":1}' }, 'k'), []);
  assert.deepEqual(loadList({ getItem: () => { throw new Error(); } }, 'k'), []);
  assert.deepEqual(loadList(null, 'k'), []);
  assert.doesNotThrow(() => saveList({ setItem: () => { throw new Error(); } }, 'k', ['a']));
});

test('saved list is read back, non-strings dropped', () => {
  const data = {};
  const storage = { getItem: k => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
  saveList(storage, 'k', ['a', 'b']);
  assert.deepEqual(loadList(storage, 'k'), ['a', 'b']);
  data.k = '["a",1,null]';
  assert.deepEqual(loadList(storage, 'k'), ['a']);
});

test('addMenu trims and rejects blank, duplicate, too long', () => {
  assert.deepEqual(addMenu([], '  김밥 '), ['김밥']);
  for (const bad of ['   ', '김밥', 'a'.repeat(31)]) assert.deepEqual(addMenu(['김밥'], bad), ['김밥']);
  assert.deepEqual(removeMenu(['김밥', '라면'], '김밥'), ['라면']);
});

test('pickOne skips previous, handles empty and single', () => {
  assert.equal(pickOne(['a', 'b'], 'a', () => 0), 'b');
  assert.equal(pickOne(['a'], 'a', () => 0), 'a');
  assert.equal(pickOne([], null), null);
});
