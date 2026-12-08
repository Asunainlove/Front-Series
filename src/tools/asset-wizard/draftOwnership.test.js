import assert from 'node:assert/strict';
import test from 'node:test';
import { createDraftOwnership, tryDraftLock } from './draftOwnership.js';

const gate = () => {
  let resolve;
  const promise = new Promise(done => {
    resolve = done;
  });
  return { promise, resolve };
};
const open = (owner, id, options = {}) =>
  owner.open(id, {
    load: () => ({}),
    beforeAdopt: () => {},
    adopt: () => {},
    ...options
  });

function fixture() {
  const held = new Set();
  let serial = 0;
  const acquire = async id => {
    if (held.has(id)) return { status: 'busy' };
    held.add(id);
    return {
      status: 'held',
      release: () => {
        assert.ok(held.delete(id), 'release only once');
      }
    };
  };
  return { held, make: confirmCopy => createDraftOwnership({ acquire, newId: () => `copy-${++serial}`, confirmCopy }) };
}

test('one writer owns the original from before read until replacement; a second editor must opt into its own copy', async () => {
  const f = fixture();
  const owner = f.make(assert.fail);
  await open(owner, 'original', {
    load: () => {
      assert.ok(f.held.has('original'));
      return {};
    }
  });
  const cancelled = f.make(() => false);
  await assert.rejects(open(cancelled, 'original', { load: assert.fail }), { code: 'DRAFT_OPEN_CANCELLED' });
  const copy = f.make(() => true);
  assert.equal(await open(copy, 'original'), 'copy-1');
  assert.deepEqual([...f.held], ['original', 'copy-1']);
  await open(owner, 'original');
  await assert.rejects(
    open(owner, 'next', {
      load: () => {
        throw Error('unreadable');
      }
    }),
    /unreadable/
  );
  await assert.rejects(
    open(owner, 'next', {
      beforeAdopt: () => {
        throw Error('stay here');
      }
    }),
    /stay here/
  );
  assert.deepEqual([...f.held], ['original', 'copy-1']);
  await open(owner, 'next');
  assert.deepEqual([...f.held], ['copy-1', 'next']);
});

test('an original with divergent legacy snapshots is not adopted; retain no speculative lock', async () => {
  const f = fixture();
  const owner = f.make(assert.fail);
  assert.equal(await open(owner, 'legacy', { load: () => ({ copy: true }) }), 'copy-1');
  assert.deepEqual([...f.held], ['copy-1']);
});

test('closing an editor drains its last write; a late open cannot publish or adopt after unmount', async () => {
  const f = fixture();
  const owner = f.make(assert.fail);
  await open(owner, 'first');
  const loadStarted = gate(),
    read = gate(),
    write = gate();
  const inFlight = open(owner, 'second', {
    load: async () => {
      loadStarted.resolve();
      await read.promise;
      return {};
    },
    adopt: assert.fail
  });
  await loadStarted.promise;
  await assert.rejects(open(owner, 'third'), /正在打开/);
  owner.close(() => write.promise);
  read.resolve();
  await assert.rejects(inFlight, { code: 'DRAFT_OPEN_CANCELLED' });
  assert.deepEqual([...f.held], ['first']);
  write.resolve();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(f.held.size, 0);
});

test('copy recovery refuses to reuse the original draft ID', async () => {
  const owner = createDraftOwnership({
    acquire: async () => ({ status: 'unavailable' }),
    newId: () => 'original',
    confirmCopy: () => true
  });

  await assert.rejects(open(owner, 'original'), /无法创建独立草稿副本/);

  const legacyOwner = createDraftOwnership({
    acquire: async () => ({ status: 'held', release() {} }),
    newId: () => 'legacy',
    confirmCopy: () => true
  });
  await assert.rejects(open(legacyOwner, 'legacy', { load: () => ({ copy: true }) }), /无法创建独立草稿副本/);
});

test('without browser locks only a fresh local ID is writable; an existing original is never silently overwritten', async () => {
  const owner = createDraftOwnership({
    acquire: id => tryDraftLock(id, null),
    newId: () => 'copy',
    confirmCopy: () => true
  });
  assert.equal(await open(owner, 'new', { fresh: true }), 'new');
  assert.equal(await open(owner, 'new'), 'new');
  assert.equal(await open(owner, 'existing'), 'copy');
  const denied = await tryDraftLock('local', {
    request: () => Promise.reject(new DOMException('disabled', 'SecurityError'))
  });
  assert.equal(denied.status, 'unavailable');
});
