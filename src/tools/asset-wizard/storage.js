const DB = 'react-bits-design-workbench';
let opening;

function database() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB, 2);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains('drafts')) request.result.createObjectStore('drafts');
        if (!request.result.objectStoreNames.contains('archives')) request.result.createObjectStore('archives');
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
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
  const start = Array.isArray(value.journal) ? value.journal.find(action => action?.type === 'start') : null;
  const projectType = [value.projectType, start?.projectType].find(item => typeof item === 'string' && item.trim()) || '';
  return {
    id,
    name: typeof value.name === 'string' && value.name.trim() ? value.name.trim() : '未命名项目',
    projectType: projectType.trim().slice(0, 120),
    schemaVersion: Number.isInteger(value.schemaVersion) && value.schemaVersion >= 1 ? value.schemaVersion : 1,
    stage: Number.isInteger(value.stage) && value.stage >= 0 ? value.stage : 0,
    updatedAt: Number.isFinite(value.updatedAt) ? value.updatedAt : 0,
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
    const deletedAt = Object.hasOwn(value, 'deletedAt') ? value.deletedAt : previous?.deletedAt ?? null;
    const row = { ...value, updatedAt: Date.now(), deletedAt };
    store.put(row, id);
    summary = summarizeDraft(id, row);
  };
  await transactionResult(transaction);
  return summary;
}

export async function markDraftDeleted(id, deletedAt = Date.now()) {
  const db = await database();
  const transaction = db.transaction('drafts', 'readwrite');
  const store = transaction.objectStore('drafts');
  const request = store.get(id);
  let found = false;
  request.onsuccess = () => {
    const previous = request.result;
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

export async function putArchive(id, value) {
  const raw = JSON.stringify(value);
  if (raw.length > 4_000_000) throw Error('原始项目文件超过归档上限');
  const db = await database();
  const transaction = db.transaction('archives', 'readwrite');
  transaction.objectStore('archives').put({ original: structuredClone(value), archivedAt: new Date().toISOString() }, id);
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
      const original = cursor.value.original;
      list.push({
        id: cursor.key,
        name: original?.project?.name || original?.name || '未命名原始版本',
        schemaVersion: original?.schemaVersion ?? 1,
        archivedAt: cursor.value.archivedAt
      });
      cursor.continue();
    };
    transaction.oncomplete = () => resolve(list);
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function readArchive(id) {
  const db = await database();
  const transaction = db.transaction('archives', 'readonly');
  const row = await transactionResult(transaction, transaction.objectStore('archives').get(id));
  return row?.original ?? row;
}