import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeDraft } from './storage.js';

test('draft summary migrates records written before the project shelf existed', () => {
  assert.deepEqual(summarizeDraft('wb-1', { name: '旧项目', schemaVersion: 2 }), {
    id: 'wb-1', name: '旧项目', projectType: '', schemaVersion: 2, stage: 0, updatedAt: 0, deletedAt: null
  });
});

test('draft summary returns project shelf metadata without exposing the journal', () => {
  const source = {
    name: '作品集', projectType: 'SaaS 产品', schemaVersion: 2, stage: 3, updatedAt: 1720000000000, deletedAt: null,
    journal: [{ type: 'start', name: 'private design data' }]
  };
  assert.deepEqual(summarizeDraft('wb-2', source), {
    id: 'wb-2', name: '作品集', projectType: 'SaaS 产品', schemaVersion: 2, stage: 3, updatedAt: 1720000000000, deletedAt: null
  });
});

test('draft summary normalizes invalid data and preserves a soft-delete timestamp', () => {
  assert.deepEqual(summarizeDraft('wb-3', { name: '  ', schemaVersion: -1, stage: -1, deletedAt: 1720000000000 }), {
    id: 'wb-3', name: '未命名项目', projectType: '', schemaVersion: 1, stage: 0, updatedAt: 0, deletedAt: 1720000000000
  });
});

test('legacy project type is recovered from the start journal without exposing it', () => {
  const summary = summarizeDraft('wb-4', {
    name: '旧版分析项目',
    schemaVersion: 2,
    journal: [
      { type: 'start', name: '旧版分析项目', projectType: '数据分析' },
      { type: 'addPage', name: '仅在 journal 内' }
    ]
  });
  assert.equal(summary.projectType, '数据分析');
  assert.equal(Object.hasOwn(summary, 'journal'), false);
});
