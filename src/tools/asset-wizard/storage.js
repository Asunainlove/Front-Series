import { MAX_DOCUMENT_JSON_BYTES, utf8ByteLength } from './documentCodec.js';
import { snapshotVersion } from './draftSnapshots.js';

const DB = 'react-bits-design-workbench';
let opening;

function database() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB, 2);
      let settled = false;
      const fail = error => {
        if (settled) return;
        settled = true;
        reject(error);
      };
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('drafts')) request.result.createObjectStore('drafts');
        if (!request.result.objectStoreNames.contains('archives')) request.result.createObjectStore('archives');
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

function transactionResult(transaction, request) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || Error('草稿写入中止'));
  });
}

export function summarizeDraft(id, value = {}) {
  const explicitType = typeof value.projectType === 'string' && value.projectType.trim();
  const start = !explicitType && Array.isArray(value.journal) ? value.journal.find(action => action?.type === 'start') : null;
  const projectType = explicitType || (typeof start?.projectType === 'string' ? start.projectType : '');
  return {
    id,
    name: typeof value.name === 'string' && value.name.trim() ? value.name.trim() : '未命名项目',
    projectType: projectType.trim().slice(0, 120),
    schemaVersion: Number.isInteger(value.schemaVersion) && value.schemaVersion >= 1 ? value.schemaVersion : 1,
    stage: Number.isInteger(value.stage) && value.stage >= 0 ? value.stage : 0,
    updatedAt: Number.isFinite(value.updatedAt) ? value.updatedAt : snapshotVersion(value),
    ...(snapshotVersion(value) ? { snapshotVersion: value.snapshotVersion } : {}),
    deletedAt: Number.isFinite(value.deletedAt) && value.deletedAt > 0 ? value.deletedAt : null
  };
}

export async function putDraft(id, value) {
  const db = await database();
  const transaction = db.transaction('drafts', 'readwrite');
  const store = transaction.objectStore('drafts');
  const request = store.get(id);
  let summary;
  request.onsuccess = () => {
    const previous = request.result;
    const deletedAt = Object.hasOwn(value, 'deletedAt') ? value.deletedAt : (previous?.deletedAt ?? null);
    const row = { ...value, updatedAt: Date.now(), deletedAt };
    store.put(row, id);
    summary = summarizeDraft(id, row);
  };
  await transactionResult(transaction);
  return summary;
}

export async function markDraftDeleted(id, deletedAt = Date.now(), fallback = null) {
  const db = await database();
  const transaction = db.transaction('drafts', 'readwrite');
  const store = transaction.objectStore('drafts');
  const request = store.get(id);
  let found = false;
  request.onsuccess = () => {
    const previous = request.result ?? fallback;
    if (!previous) return;
    found = true;
    store.put({ ...previous, deletedAt: Number.isFinite(deletedAt) && deletedAt > 0 ? deletedAt : null }, id);
  };
  await transactionResult(transaction);
  return found;
}

export async function readDraft(id) {
  const db = await database();
  const transaction = db.transaction('drafts', 'readonly');
  return transactionResult(transaction, transaction.objectStore('drafts').get(id));
}

export async function listDrafts() {
  const db = await database();
  const transaction = db.transaction('drafts', 'readonly');
  const request = transaction.objectStore('drafts').openCursor();
  return new Promise((resolve, reject) => {
    const list = [];
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      list.push(summarizeDraft(cursor.key, cursor.value));
      cursor.continue();
    };
    transaction.oncomplete = () => resolve(list);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || Error('草稿读取中止'));
  });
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
