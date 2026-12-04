import test from 'node:test';
import assert from 'node:assert/strict';
import { createDraftWriter, createSerialQueue } from './persistence.js';
import { MAX_REPLAY_ENTRIES, restore } from './model.js';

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
  assert.throws(() => writer.save({ ...item, journal: Array(250_001).fill(0) }), /安全上限/);
  assert.deepEqual(drafts, [item]);
});

test('autosave compresses a valid history beyond count and JSON limits without dropping recent edits', async () => {
  const journal = [
    { type: 'start', name: 'Capacity test', projectType: '作品集' },
    { type: 'saveAsset', id: 'id-title', name: '标题', sourceId: 'local/heading', value: '初稿' }
  ];
  for (let index = 0; index < 12_001; index++) {
    journal.push({
      type: 'editAsset',
      id: 'id-title',
      name: `标题 ${index} ${'x'.repeat(380)}`,
      props: { text: `编辑 ${index}` },
      value: `编辑 ${index}`
    });
  }
  const draft = { workspaceId: 'wb-capacity', schemaVersion: 2, journal };
  const rawDraft = JSON.stringify(draft);
  assert.ok(journal.length > 12_000);
  assert.ok(rawDraft.length > 4_000_000);

  let current;
  let archived;
  const writer = createDraftWriter(
    raw => {
      current = raw;
    },
    async (_id, saved) => {
      archived = saved;
      return true;
    }
  );
  const result = await writer.saveAsync(draft);
  assert.equal(result.current, true);
  await result.archived;
  assert.ok(JSON.parse(current).journalArchive);
  assert.ok(archived.journalArchive);
  for (const saved of [current, JSON.stringify(archived)]) {
    const restored = restore(saved);
    assert.equal(restored.journal.length, journal.length);
    assert.equal(restored.state.componentAssets[0].props.text, '编辑 12000');
    assert.deepEqual(restored.journal, journal);
  }
});

test('a rejected oversized snapshot never replaces the last durable snapshot', async () => {
  const prior = { workspaceId: 'wb-safe', schemaVersion: 2, journal: [] };
  let current;
  let archived;
  const writer = createDraftWriter(
    raw => {
      current = raw;
    },
    async (_id, saved) => {
      archived = saved;
      return true;
    }
  );
  const saved = writer.save(prior);
  await saved.archived;
  const previousCurrent = current;
  const previousArchive = archived;
  const oversized = { ...prior, journal: Array(250_001).fill({ type: 'unsupported' }) };

  assert.throws(() => writer.save(oversized), /超过安全上限/);
  assert.equal(current, previousCurrent);
  assert.equal(archived, previousArchive);
});

test('async autosave coalesces stale large-history preparations before they touch storage', async () => {
  const writes = [];
  const base = Array.from({ length: 12_001 }, (_, index) => ({ type: 'visit', stage: index % 1 }));
  const writer = createDraftWriter(
    raw => writes.push(JSON.parse(raw)),
    async (_id, draft) => {
      writes.push(draft);
      return { id: 'wb-coalesced' };
    }
  );
  const first = writer.saveAsync({ workspaceId: 'wb-coalesced', schemaVersion: 2, journal: base });
  const secondJournal = [...base, { type: 'start', name: 'latest', projectType: '作品集' }];
  const second = writer.saveAsync({ workspaceId: 'wb-coalesced', schemaVersion: 2, journal: secondJournal });
  const [firstResult, secondResult] = await Promise.all([first, second]);

  assert.equal(firstResult.stale, true);
  assert.equal(secondResult.stale, false);
  await secondResult.archived;
  assert.equal(writes.length, 2);
  assert.equal(writes[0].journal.length, secondJournal.length);
  assert.equal(writes[1].journal.length, secondJournal.length);
});

test('cancelPending prevents an in-flight snapshot from restoring an older workspace', async () => {
  const writes = [];
  const writer = createDraftWriter(
    raw => writes.push(JSON.parse(raw)),
    async (_id, draft) => {
      writes.push(draft);
      return { id: draft.workspaceId };
    }
  );
  const pending = writer.saveAsync({
    workspaceId: 'wb-old',
    schemaVersion: 2,
    journal: Array.from({ length: 12_001 }, (_, index) => ({ type: 'visit', stage: index % 1 }))
  });
  writer.cancelPending();
  const result = await pending;
  assert.equal(result.stale, true);
  await writer.afterWrites(() => true);
  assert.deepEqual(writes, []);
});

test('a failed async preparation does not block operations waiting on writes', async () => {
  const writer = createDraftWriter(
    () => {},
    async () => true
  );
  const pending = writer.saveAsync({
    workspaceId: 'wb-invalid-preparation',
    journal: Array(MAX_REPLAY_ENTRIES + 1).fill(null)
  });
  const waiting = writer.afterWrites(() => 'read complete');
  const [saveResult, waitingResult] = await Promise.all([
    pending.then(
      value => ({ value }),
      error => ({ error })
    ),
    waiting.then(
      value => ({ value }),
      error => ({ error })
    )
  ]);

  assert.match(saveResult.error?.message || '', /安全上限/);
  assert.deepEqual(waitingResult, { value: 'read complete' });
});
