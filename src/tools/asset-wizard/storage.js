import { MAX_DOCUMENT_JSON_BYTES, utf8ByteLength } from './documentCodec.js';
import { readDraftSummary, summarizeDraft } from './draftSummary.js';

export { summarizeDraft } from './draftSummary.js';

const DB = 'react-bits-design-workbench';
export const WORKBENCH_DB_VERSION = 3;
const DRAFT_STORES = ['drafts', 'draftSummaries'];
let opening;

function database() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB, WORKBENCH_DB_VERSION);
      let settled = false;
      const fail = error => {
        if (settled) return;
        settled = true;
        reject(error);
      };
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts');
        if (!db.objectStoreNames.contains('archives')) db.createObjectStore('archives');
        if (!db.objectStoreNames.contains('draftSummaries')) db.createObjectStore('draftSummaries', { keyPath: 'id' });
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          opening = null;
        };
        if (settled) db.close();
        else {
          settled = true;
          resolve(db);
        }
      };
      request.onerror = () => fail(request.error || Error('无法打开本地工作区数据库'));
      request.onblocked = () => fail(Error('本地工作区数据库正在被其他标签页占用'));
    }).catch(error => {
      opening = null;
      throw error;
    });
  }
  return opening;
}

function transactionResult(transaction, request, label = '草稿写入') {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = () => reject(transaction.error || Error(label + '失败'));
    transaction.onabort = () => reject(transaction.error || Error(label + '中止'));
  });
}

function writeDraft(transaction, id, row) {
  try {
    const summary = summarizeDraft(id, row);
    transaction.objectStore('drafts').put(row, id);
    transaction.objectStore('draftSummaries').put(summary);
    return summary;
  } catch {
    // A synchronous failure after the first put must not commit a draft without its index.
    transaction.abort();
    return null;
  }
}

export async function putDraft(id, value) {
  const db = await database();
  const transaction = db.transaction(DRAFT_STORES, 'readwrite');
  const store = transaction.objectStore('drafts');
  const request = store.get(id);
  let summary;
  request.onsuccess = () => {
    const previous = request.result;
    const deletedAt = Object.hasOwn(value, 'deletedAt') ? value.deletedAt : (previous?.deletedAt ?? null);
    const row = { ...value, updatedAt: Date.now(), deletedAt };
    summary = writeDraft(transaction, id, row);
  };
  await transactionResult(transaction);
  return summary;
}

export async function markDraftDeleted(id, deletedAt = Date.now(), fallback = null) {
  const db = await database();
  const transaction = db.transaction(DRAFT_STORES, 'readwrite');
  const store = transaction.objectStore('drafts');
  const request = store.get(id);
  let found = false;
  request.onsuccess = () => {
    const previous = request.result ?? fallback;
    if (!previous) return;
    found = true;
    const row = { ...previous, deletedAt: Number.isFinite(deletedAt) && deletedAt > 0 ? deletedAt : null };
    writeDraft(transaction, id, row);
  };
  await transactionResult(transaction);
  return found;
}

export async function readDraft(id) {
  const db = await database();
  const transaction = db.transaction('drafts', 'readonly');
  return transactionResult(transaction, transaction.objectStore('drafts').get(id), '草稿读取');
}

async function backfillDraftSummaries(db, missing) {
  const transaction = db.transaction(DRAFT_STORES, 'readwrite');
  const drafts = transaction.objectStore('drafts');
  const summaries = transaction.objectStore('draftSummaries');
  const finished = transactionResult(transaction);
  for (const summary of missing) {
    const current = summaries.get(summary.id);
    current.onsuccess = () => {
      // A concurrent save or trash operation writes its own summary in the same transaction.
      if (readDraftSummary(current.result)) return;
      const source = drafts.get(summary.id);
      source.onsuccess = () => {
        if (source.result === undefined) return;
        try {
          summaries.put(summarizeDraft(summary.id, source.result));
        } catch {
          transaction.abort();
        }
      };
    };
  }
  await finished;
}

export async function listDrafts() {
  const db = await database();
  const transaction = db.transaction(DRAFT_STORES, 'readonly');
  const drafts = transaction.objectStore('drafts');
  const keys = drafts.getAllKeys();
  const cached = transaction.objectStore('draftSummaries').getAll();
  const list = [];
  const missing = [];
  cached.onsuccess = () => {
    const summaries = new Map();
    for (const value of cached.result) {
      const summary = readDraftSummary(value);
      if (summary) summaries.set(summary.id, summary);
    }
    // The key request precedes the summary request in this transaction. The full
    // record is read only if its summary is absent or malformed.
    for (const [index, id] of keys.result.entries()) {
      const summary = summaries.get(id);
      if (summary) {
        list[index] = summary;
        continue;
      }
      const draft = drafts.get(id);
      draft.onsuccess = () => {
        const derived = summarizeDraft(id, draft.result);
        list[index] = derived;
        if (typeof id === 'string') missing.push(derived);
      };
    }
  };
  await transactionResult(transaction, undefined, '草稿读取');
  // Quota failures in the optional backfill leave the successful read usable.
  if (missing.length) void backfillDraftSummaries(db, missing).catch(() => {});
  return list;
}

export function summarizeArchive(id, value = {}) {
  const original = value?.original && typeof value.original === 'object' ? value.original : value;
  const rawName = original?.project?.name ?? original?.name;
  return {
    id,
    name: typeof rawName === 'string' && rawName.trim() ? rawName.trim().slice(0, 120) : '未命名原始版本',
    schemaVersion:
      Number.isInteger(original?.schemaVersion) && original.schemaVersion >= 1 ? original.schemaVersion : 1,
    archivedAt: typeof value?.archivedAt === 'string' ? value.archivedAt : ''
  };
}

export async function putArchive(id, value) {
  const raw = JSON.stringify(value);
  if (utf8ByteLength(raw) > MAX_DOCUMENT_JSON_BYTES) throw Error('原始项目文件超过归档安全上限');
  const db = await database();
  const transaction = db.transaction('archives', 'readwrite');
  transaction
    .objectStore('archives')
    .put({ original: structuredClone(value), archivedAt: new Date().toISOString() }, id);
  await transactionResult(transaction);
}

export async function listArchives() {
  const db = await database();
  const transaction = db.transaction('archives', 'readonly');
  const request = transaction.objectStore('archives').openCursor();
  return new Promise((resolve, reject) => {
    const list = [];
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      list.push(summarizeArchive(cursor.key, cursor.value));
      cursor.continue();
    };
    transaction.oncomplete = () => resolve(list);
    transaction.onerror = () => reject(transaction.error || Error('原始版本读取失败'));
    transaction.onabort = () => reject(transaction.error || Error('原始版本读取中止'));
    request.onerror = () => reject(request.error || Error('原始版本读取失败'));
  });
}

export async function readArchive(id) {
  const db = await database();
  const transaction = db.transaction('archives', 'readonly');
  const row = await transactionResult(transaction, transaction.objectStore('archives').get(id));
  return row?.original ?? row;
}
