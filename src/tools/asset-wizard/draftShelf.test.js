import assert from 'node:assert/strict';
import test from 'node:test';
import { withDraftDeletionLock } from './draftShelf.js';

const id = 'wb-01234567-89ab-cdef-0123-456789abcdef';

test('deleting a draft fails closed when another tab holds its editor lock', async () => {
  let called = false;
  await assert.rejects(
    withDraftDeletionLock(id, Date.now(), () => (called = true), async () => ({ status: 'busy' })),
    /仍在被编辑或保存/
  );
  assert.equal(called, false);
});

test('deleting a draft fails closed when cross-tab locks are unavailable', async () => {
  let called = false;
  for (const acquire of [async () => ({ status: 'unavailable' }), async () => undefined]) {
    await assert.rejects(
      withDraftDeletionLock(id, Date.now(), () => (called = true), acquire),
      /无法确认其他标签页/
    );
  }
  assert.equal(called, false);
});

test('deletion releases its editor lock after both successful and failed storage work', async () => {
  let held = false;
  const acquire = async () => {
    assert.equal(held, false);
    held = true;
    return { status: 'held', release: () => (held = false) };
  };
  assert.equal(await withDraftDeletionLock(id, Date.now(), () => 'deleted', acquire), 'deleted');
  assert.equal(held, false);
  await assert.rejects(withDraftDeletionLock(id, Date.now(), () => { throw Error('storage failed'); }, acquire), /storage failed/);
  assert.equal(held, false);
});

test('restoring a deleted draft does not require an editor lock', async () => {
  let acquired = false;
  assert.equal(
    await withDraftDeletionLock(id, null, () => 'restored', async () => {
      acquired = true;
      return { status: 'busy' };
    }),
    'restored'
  );
  assert.equal(acquired, false);
});
