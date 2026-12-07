import test from 'node:test';
import assert from 'node:assert/strict';
import { readDraftSummary, summarizeDraft } from './draftSummary.js';

test('summary normalizes legacy metadata and preserves a usable save revision', () => {
  const value = { name: '  原稿  ', snapshotVersion: 123, journal: [{ type: 'start', projectType: '作品集' }] };
  const summary = summarizeDraft('wb-one', value);
  assert.equal(summary.name, '原稿');
  assert.equal(summary.projectType, '作品集');
  assert.equal(summary.updatedAt, 123);
  assert.equal(summary.snapshotVersion, 123);
  assert.equal(Object.hasOwn(summary, 'journal'), false);
  assert.deepEqual(readDraftSummary(structuredClone(summary)), summary);
});

test('summary is idempotent at the truncated project type boundary', () => {
  const summary = summarizeDraft('wb-one', { projectType: 'x'.repeat(119) + ' long type' });
  assert.equal(summary.projectType, 'x'.repeat(119));
  assert.deepEqual(readDraftSummary(summary), summary);
});

test('explicit shelf metadata never reads the journal', () => {
  const source = {
    name: '元数据',
    projectType: '作品集',
    get journal() {
      throw Error('unexpected journal read');
    }
  };
  assert.equal(summarizeDraft('wb-one', source).projectType, '作品集');
});

test('damaged summaries are rejected instead of producing misleading shelf rows', () => {
  const summary = summarizeDraft('wb-one', { name: '原稿', schemaVersion: 2, stage: 3 });
  for (const value of [
    null,
    42,
    [],
    {},
    { ...summary, id: 42 },
    { ...summary, name: 42 },
    { ...summary, stage: -1 },
    { ...summary, updatedAt: NaN },
    { ...summary, deletedAt: '1' },
    { ...summary, snapshotVersion: -1 },
    { ...summary, journal: [] }
  ]) {
    assert.equal(readDraftSummary(value), null);
  }
  assert.deepEqual(readDraftSummary(summary), summary);
});

test('absent legacy records and invalid revisions have safe display metadata', () => {
  for (const value of [null, undefined, 0, false]) {
    assert.equal(summarizeDraft('wb-one', value).name, '未命名项目');
  }
  const summary = summarizeDraft('wb-one', { snapshotVersion: Number.MAX_SAFE_INTEGER, deletedAt: Infinity });
  assert.equal(Object.hasOwn(summary, 'snapshotVersion'), false);
  assert.equal(summary.deletedAt, null);
  assert.equal(summary.updatedAt, 0);
});
