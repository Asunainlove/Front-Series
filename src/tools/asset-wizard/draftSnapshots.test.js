import assert from 'node:assert/strict';
import test from 'node:test';
import {
  chooseDraft,
  confirmSnapshot,
  CURRENT_DRAFT_KEY,
  LEGACY_DRAFT_KEY,
  listLocalSnapshots,
  localSnapshot,
  MIRROR_KEY,
  pendingKey,
  releaseLegacyRaw,
  writeSnapshot
} from './draftSnapshots.js';

const idA = 'wb-00000000-0000-0000-0000-000000000001';
const idB = 'wb-00000000-0000-0000-0000-000000000002';
const draft = (workspaceId, snapshotVersion, journal = []) => ({
  workspaceId,
  schemaVersion: 2,
  journal,
  snapshotVersion
});

function storage(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map();
  const store = {
    get length() {
      return data.size;
    },
    key(i) {
      return [...data.keys()][i];
    },
    getItem(k) {
      return data.get(k) ?? null;
    },
    setItem(k, v) {
      data.set(k, v);
    },
    removeItem(k) {
      data.delete(k);
    }
  };
  Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  return store;
}

test('a later undo beats a longer journal and a later archive transaction timestamp in either direction', () => {
  const newer = draft(idA, 10);
  const older = { ...draft(idA, 9, ['start']), updatedAt: 999 };
  assert.equal(chooseDraft(newer, older).draft, newer);
  assert.equal(chooseDraft(older, newer).draft, newer);
  assert.equal(chooseDraft(null, newer).draft, newer);
});

test('equal clocks and divergent legacy snapshots require a choice, not a length or storage preference', () => {
  for (const version of [undefined, 5]) {
    const a = draft(idA, version, ['start']);
    const b = { ...a, journal: [] };
    assert.deepEqual(chooseDraft(a, b), { conflict: true });
    assert.equal(chooseDraft(a, { ...a }).conflict, undefined);
  }
  const same = { ...draft(idA, 7), snapshotId: 'identical-save' };
  assert.equal(chooseDraft(same, { ...same }).mirrored, true);
});

test('an acknowledged snapshot cannot clear a newer pending write; rotating the mirror cannot evict other pending drafts', t => {
  const store = storage(t);
  const a1 = JSON.stringify(draft(idA, 1)),
    a2 = JSON.stringify(draft(idA, 2)),
    b = JSON.stringify(draft(idB, 3));
  writeSnapshot(a1, idA);
  writeSnapshot(a2, idA);
  confirmSnapshot(a1, idA);
  assert.equal(store.getItem(pendingKey(idA)), a2);
  writeSnapshot(b, idB);
  confirmSnapshot(b, idB);
  assert.equal(store.getItem(MIRROR_KEY), b);
  assert.equal(store.getItem(pendingKey(idB)), null);
  assert.equal(localSnapshot(idA).snapshotVersion, 2);
  assert.deepEqual(new Set(listLocalSnapshots().keys()), new Set([idA, idB]));
});

test('legacy recovery releases only the exact raw data the user agreed to discard', t => {
  const store = storage(t);
  store.setItem(CURRENT_DRAFT_KEY, '{broken');
  store.setItem(LEGACY_DRAFT_KEY, JSON.stringify(draft(idA, 1)));
  releaseLegacyRaw('different');
  assert.equal(store.getItem(CURRENT_DRAFT_KEY), '{broken');
  releaseLegacyRaw('{broken');
  assert.equal(store.getItem(CURRENT_DRAFT_KEY), null);
  assert.equal(localSnapshot(idA).workspaceId, idA);
});
