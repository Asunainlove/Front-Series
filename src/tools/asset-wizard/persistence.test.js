import test from 'node:test';
import assert from 'node:assert/strict';
import { createDraftWriter, createSerialQueue } from './persistence.js';

test('serial queue preserves snapshot order when writes overlap', async () => {
  const queue = createSerialQueue(),
    order = [];
  let release;
  const gate = new Promise(resolve => {
    release = resolve;
  });
  const first = queue.enqueue(async () => {
    await gate;
    order.push('old');
  });
  const second = queue.enqueue(async () => {
    order.push('new');
  });
  release();
  await Promise.all([first, second]);
  assert.deepEqual(order, ['old', 'new']);
});

test('a failed write does not poison later snapshots', async () => {
  const queue = createSerialQueue(),
    order = [];
  const failed = queue.enqueue(async () => {
    throw Error('write failed');
  });
  const saved = queue.enqueue(async () => {
    order.push('saved');
    return true;
  });
  await assert.rejects(failed, /write failed/);
  assert.equal(await saved, true);
  assert.deepEqual(order, ['saved']);
});

test('reload sees the latest journal while IndexedDB is still writing the previous one', async () => {
  const writes = [];
  let current, resume;
  const blocked = new Promise(resolve => {
    resume = resolve;
  });
  const writer = createDraftWriter(
    raw => {
      current = JSON.parse(raw);
    },
    async (id, draft) => {
      await blocked;
      writes.push([id, draft.journal]);
    }
  );
  const older = writer.save({ workspaceId: 'A', journal: [] });
  const newer = writer.save({ workspaceId: 'B', journal: ['new'] });
  assert.equal(newer.current, true);
  assert.deepEqual(current, { workspaceId: 'B', journal: ['new'] });
  const read = writer.afterWrites(() => writes.slice());
  resume();
  await Promise.all([older.archived, newer.archived]);
  assert.deepEqual(await read, [
    ['A', []],
    ['B', ['new']]
  ]);
});

test('alternative storage can succeed independently and an oversized document never overwrites a good draft', async () => {
  const drafts = [];
  const writer = createDraftWriter(
    () => {
      throw Error('quota');
    },
    (_, draft) => drafts.push(draft)
  );
  const item = { workspaceId: 'A', journal: [] };
  const result = writer.save(item);
  assert.equal(result.current, false);
  await result.archived;
  assert.throws(() => writer.save({ ...item, journal: Array(12001).fill(0) }), /容量/);
  assert.deepEqual(drafts, [item]);
});
