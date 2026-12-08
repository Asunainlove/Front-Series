import assert from 'node:assert/strict';
import test from 'node:test';
import { createThumbnailStore } from './thumbnailStore.js';

test('thumbnail store merges batches and notifies subscribers', () => {
  const store = createThumbnailStore();
  let notifications = 0;
  const unsubscribe = store.subscribe(() => {
    notifications += 1;
  });

  store.merge({ 'look:one': 'data:one' });
  store.merge({ 'fx:one': 'data:fx' });

  assert.deepEqual(store.get(), { 'look:one': 'data:one', 'fx:one': 'data:fx' });
  assert.equal(notifications, 2);
  unsubscribe();
  store.merge({ 'look:two': null });
  assert.equal(notifications, 2);
});

test('thumbnail store clear removes stale previews and notifies once', () => {
  const store = createThumbnailStore();
  let notifications = 0;
  store.subscribe(() => {
    notifications += 1;
  });

  store.merge({ 'look:one': 'old-preview' });
  store.clear();
  assert.deepEqual(store.get(), {});
  assert.equal(notifications, 2);

  store.clear();
  assert.equal(notifications, 2, 'clearing an already empty store is a no-op');
});
