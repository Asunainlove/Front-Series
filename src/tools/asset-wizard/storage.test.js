import test from 'node:test';
import assert from 'node:assert/strict';
import { listArchives, summarizeArchive, summarizeDraft } from './storage.js';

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

test('archive summary normalizes untrusted display metadata', () => {
  assert.deepEqual(summarizeArchive('archive-1', {
    original: { project: { name: { toString: () => 'unsafe' } }, schemaVersion: '2' },
    archivedAt: 42
  }), {
    id: 'archive-1', name: '未命名原始版本', schemaVersion: 1, archivedAt: ''
  });
  assert.deepEqual(summarizeArchive('archive-2', {
    original: { project: { name: `  ${'x'.repeat(140)}  ` }, schemaVersion: 2 },
    archivedAt: '2026-12-01T00:00:00.000Z'
  }), {
    id: 'archive-2', name: 'x'.repeat(120), schemaVersion: 2, archivedAt: '2026-12-01T00:00:00.000Z'
  });
});

test('archive listing rejects when its IndexedDB cursor transaction aborts', async () => {
  const originalIndexedDB = globalThis.indexedDB;
  const abortError = Error('simulated archive transaction abort');
  const database = {
    objectStoreNames: { contains: () => true },
    transaction() {
      const transaction = {
        error: abortError,
        objectStore() {
          return {
            openCursor() {
              const request = {};
              setTimeout(() => transaction.onabort?.(), 0);
              return request;
            }
          };
        }
      };
      return transaction;
    }
  };
  const openRequest = { result: database };
  globalThis.indexedDB = {
    open() {
      setTimeout(() => openRequest.onsuccess?.(), 0);
      return openRequest;
    }
  };

  let timer;
  try {
    const settles = promise => Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error('archive listing remained pending')), 250);
      })
    ]);
    await assert.rejects(settles(listArchives()), /simulated archive transaction abort/);
  } finally {
    clearTimeout(timer);
    if (originalIndexedDB === undefined) delete globalThis.indexedDB;
    else globalThis.indexedDB = originalIndexedDB;
  }
});

test('database opening rejects when an IndexedDB upgrade is blocked', async () => {
  const originalIndexedDB = globalThis.indexedDB;
  globalThis.indexedDB = {
    open() {
      const request = {};
      setTimeout(() => request.onblocked?.(), 0);
      return request;
    }
  };

  try {
    const isolated = await import(`./storage.js?blocked-test=${Date.now()}-${Math.random()}`);
    await assert.rejects(isolated.listArchives(), /本地工作区数据库正在被其他标签页占用/);
  } finally {
    if (originalIndexedDB === undefined) delete globalThis.indexedDB;
    else globalThis.indexedDB = originalIndexedDB;
  }
});
