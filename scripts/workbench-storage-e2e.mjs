/* eslint-env node */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = fileURLToPath(new URL('../', import.meta.url));
const files = new Map([
  ['/src/tools/asset-wizard/storage.js', path.join(root, 'src/tools/asset-wizard/storage.js')],
  ['/src/tools/asset-wizard/draftSummary.js', path.join(root, 'src/tools/asset-wizard/draftSummary.js')],
  ['/src/tools/asset-wizard/draftSnapshots.js', path.join(root, 'src/tools/asset-wizard/draftSnapshots.js')],
  ['/src/tools/asset-wizard/workspaceIdentity.js', path.join(root, 'src/tools/asset-wizard/workspaceIdentity.js')],
  ['/src/tools/asset-wizard/uuid.js', path.join(root, 'src/tools/asset-wizard/uuid.js')],
  ['/src/tools/asset-wizard/documentCodec.js', path.join(root, 'src/tools/asset-wizard/documentCodec.js')],
  ['/node_modules/fflate/esm/browser.js', path.join(root, 'node_modules/fflate/esm/browser.js')]
]);
const fixture = [
  '<!doctype html><html><head><meta charset="utf-8">',
  '<script type="importmap">{"imports":{"fflate":"/node_modules/fflate/esm/browser.js"}}</script>',
  '<title>Storage fixture</title></head><body></body></html>'
].join('');
const server = createServer((request, response) => {
  const send = (status, body, contentType = 'text/plain; charset=utf-8') => {
    response.writeHead(status, { 'content-type': contentType, 'cache-control': 'no-store' });
    response.end(body);
  };
  if (request.method !== 'GET') return send(405, 'Method not allowed');
  let pathname;
  try {
    pathname = new URL(request.url || '/', 'http://127.0.0.1').pathname;
  } catch {
    return send(400, 'Bad request');
  }
  if (pathname === '/storage-fixture') return send(200, fixture, 'text/html; charset=utf-8');
  const file = files.get(pathname);
  if (!file) return send(404, 'Not found');
  void readFile(file).then(
    content => send(200, content, 'text/javascript; charset=utf-8'),
    () => send(404, 'Not found')
  );
});
const closeServer = () =>
  new Promise((resolve, reject) => {
    if (!server.listening) return resolve();
    server.close(error => (error ? reject(error) : resolve()));
  });
let browser;
const watchdog = setTimeout(() => {
  console.error('Draft storage browser checks timed out');
  void browser?.close();
}, 60000);
watchdog.unref();
try {
  const executablePath =
    process.env.WORKBENCH_CHROME ||
    [
      path.join(process.env.ProgramFiles || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe'),
      path.join(process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)', 'Microsoft/Edge/Application/msedge.exe')
    ].find(existsSync);
  const port = await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve(server.address().port);
    });
  });
  const origin = 'http://127.0.0.1:' + port;
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}), timeout: 15000 });
  console.log('storage: browser');
  const context = await browser.newContext();
  const page = await context.newPage();
  console.log('storage: page');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const response = await page.goto(origin + '/storage-fixture', { timeout: 10000 });
  assert.equal(response?.status(), 200);
  console.log('storage: fixture');
  const result = await page.evaluate(async () => {
    const assert = {
      equal(actual, expected, message = 'Values differ') {
        if (actual !== expected)
          throw Error(message + ': ' + JSON.stringify(actual) + ' !== ' + JSON.stringify(expected));
      },
      async rejects(promise) {
        try {
          await promise;
        } catch {
          return;
        }
        throw Error('Expected rejection');
      }
    };
    const id = suffix => 'wb-01234567-89ab-cdef-0123-456789abcde' + suffix;
    const journal = [{ type: 'start', name: '旧版长历史', projectType: '作品集' }];
    for (let n = 0; n < 9000; n++) journal.push({ type: 'visit', stage: 1, note: 'history ' + n });
    const rows = [
      {
        workspaceId: id('0'),
        name: '旧版长历史',
        schemaVersion: 2,
        stage: 1,
        journal,
        snapshotVersion: 7,
        updatedAt: 700
      },
      {
        workspaceId: id('1'),
        name: '旧版回收站',
        schemaVersion: 2,
        stage: 1,
        journal: [{ type: 'start', name: '旧版回收站', projectType: '作品集' }],
        deletedAt: 800,
        updatedAt: 800
      },
      {
        workspaceId: id('2'),
        name: '旧版短草稿',
        schemaVersion: 2,
        stage: 1,
        journal: [{ type: 'start', name: '旧版短草稿', projectType: '作品集' }],
        updatedAt: 900
      }
    ];
    const open = version =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('react-bits-design-workbench', version);
        request.onupgradeneeded = () => {
          if (version !== 2) return;
          request.result.createObjectStore('drafts');
          request.result.createObjectStore('archives');
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    console.log('storage: legacy');
    const legacy = await open(2);
    const seed = legacy.transaction('drafts', 'readwrite');
    for (const row of rows) seed.objectStore('drafts').put(row, row.workspaceId);
    await new Promise((resolve, reject) => {
      seed.oncomplete = resolve;
      seed.onabort = () => reject(seed.error);
    });
    legacy.close();
    const originalGet = IDBObjectStore.prototype.get;
    let fullReads = 0;
    IDBObjectStore.prototype.get = function (...args) {
      if (this.name === 'drafts') fullReads++;
      return originalGet.apply(this, args);
    };
    console.log('storage: import');
    const storage = await import('/src/tools/asset-wizard/storage.js');
    const read = async (store, key) => {
      const db = await open(storage.WORKBENCH_DB_VERSION);
      const request = db.transaction(store, 'readonly').objectStore(store).get(key);
      const value = await new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      db.close();
      return value;
    };
    const changeSummary = async (key, value) => {
      const db = await open(3);
      const tx = db.transaction('draftSummaries', 'readwrite');
      if (value) tx.objectStore('draftSummaries').put(value);
      else tx.objectStore('draftSummaries').delete(key);
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
      db.close();
    };
    const waitSummary = async (key, matches) => {
      for (let n = 0; n < 100; n++) {
        const row = await read('draftSummaries', key);
        if (matches(row)) return;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      throw Error('Summary backfill timed out');
    };
    console.log('storage: list');
    const first = await storage.listDrafts();
    console.log('storage: listed');
    assert.equal(storage.WORKBENCH_DB_VERSION, 3);
    assert.equal(fullReads, rows.length);
    assert.equal(first.find(row => row.id === id('0')).projectType, '作品集');
    assert.equal(first.find(row => row.id === id('1')).deletedAt, 800);
    for (const row of rows) await waitSummary(row.workspaceId, value => value?.name === row.name);
    console.log('storage: backfill');
    fullReads = 0;
    assert.equal((await storage.listDrafts()).length, rows.length);
    assert.equal(fullReads, 0, 'the indexed list must not load journals');
    const preserved = await storage.readDraft(id('0'));
    assert.equal(JSON.stringify(preserved.journal), JSON.stringify(journal));
    await changeSummary(id('0'), { id: id('0'), name: 42 });
    fullReads = 0;
    assert.equal((await storage.listDrafts()).find(row => row.id === id('0')).name, rows[0].name);
    assert.equal(fullReads, 1, 'the damaged summary falls back to its draft');
    await waitSummary(id('0'), value => value?.name === rows[0].name);
    await changeSummary(id('2'));
    const [, latest] = await Promise.all([
      storage.listDrafts(),
      storage.putDraft(id('2'), { ...rows[2], name: '并发新版' })
    ]);
    assert.equal(latest.name, '并发新版');
    await waitSummary(id('2'), value => value?.name === latest.name);
    fullReads = 0;
    assert.equal((await storage.listDrafts()).find(row => row.id === id('2')).name, latest.name);
    assert.equal(fullReads, 0);
    assert.equal(await storage.markDraftDeleted(id('0'), 1234), true);
    assert.equal((await storage.listDrafts()).find(row => row.id === id('0')).deletedAt, 1234);
    assert.equal(await storage.markDraftDeleted(id('0'), null), true);
    assert.equal((await storage.listDrafts()).find(row => row.id === id('0')).deletedAt, null);
    assert.equal((await storage.readDraft(id('0'))).journal.length, journal.length);
    console.log('storage: failure');
    const beforeFailure = await storage.readDraft(id('2'));
    const originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'draftSummaries') throw new DOMException('Simulated summary failure', 'QuotaExceededError');
      return originalPut.apply(this, args);
    };
    try {
      await assert.rejects(storage.putDraft(id('2'), { ...rows[2], name: '不能提交' }));
    } finally {
      IDBObjectStore.prototype.put = originalPut;
    }
    assert.equal((await storage.readDraft(id('2'))).name, beforeFailure.name);
    assert.equal((await read('draftSummaries', id('2'))).name, beforeFailure.name);
    IDBObjectStore.prototype.put = function (...args) {
      const request = originalPut.apply(this, args);
      if (this.name === 'draftSummaries') request.addEventListener('success', () => this.transaction.abort());
      return request;
    };
    try {
      await assert.rejects(storage.putDraft(id('2'), { ...rows[2], name: '事务必须回滚' }));
    } finally {
      IDBObjectStore.prototype.put = originalPut;
    }
    assert.equal((await storage.readDraft(id('2'))).name, beforeFailure.name);
    assert.equal((await read('draftSummaries', id('2'))).name, beforeFailure.name);
    await changeSummary(id('0'));
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'draftSummaries') throw new DOMException('Migration quota exceeded', 'QuotaExceededError');
      return originalPut.apply(this, args);
    };
    try {
      assert.equal((await storage.listDrafts()).find(row => row.id === id('0')).name, rows[0].name);
      assert.equal(await read('draftSummaries', id('0')), undefined);
    } finally {
      IDBObjectStore.prototype.put = originalPut;
    }
    await storage.listDrafts();
    await waitSummary(id('0'), value => value?.name === rows[0].name);
    await changeSummary(id('f'), storage.summarizeDraft(id('f'), { name: 'Orphan summary' }));
    assert.equal((await storage.listDrafts()).length, rows.length);
    assert.equal(await storage.markDraftDeleted(id('e')), false);
    assert.equal(await storage.markDraftDeleted(id('3'), 4567, { ...rows[2], workspaceId: id('3') }), true);
    assert.equal((await storage.readDraft(id('3'))).deletedAt, 4567);
    assert.equal((await read('draftSummaries', id('3'))).deletedAt, 4567);
    return { migrated: first.length, historyActions: journal.length, cachedFullReads: 0 };
  });
  assert.deepEqual(errors, []);
  console.log('PASS draft storage:', result);
} finally {
  clearTimeout(watchdog);
  await browser?.close();
  await closeServer();
}
