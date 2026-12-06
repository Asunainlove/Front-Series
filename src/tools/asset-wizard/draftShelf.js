import { tryDraftLock } from './draftOwnership.js';
import { listLocalSnapshots, localSnapshot, snapshotVersion } from './draftSnapshots.js';
import { listDrafts, markDraftDeleted, summarizeDraft } from './storage.js';

export async function readShelf() {
  let archives = [],
    available = true;
  try {
    archives = await listDrafts();
  } catch {
    available = false;
  }
  const rows = new Map(archives.map(row => [row.id, row]));
  try {
    for (const [id, snapshot] of listLocalSnapshots()) {
      const archive = rows.get(id);
      if (!archive || snapshotVersion(snapshot) > snapshotVersion(archive)) {
        rows.set(id, { ...summarizeDraft(id, snapshot), deletedAt: archive?.deletedAt ?? null });
      }
    }
  } catch {
    /* localStorage may be disabled independently of IndexedDB */
  }
  return { items: [...rows.values()], available };
}

export async function withDraftDeletionLock(id, deletedAt, operation, acquire = tryDraftLock) {
  const lock = deletedAt == null ? null : await acquire(id);
  if (deletedAt != null && lock?.status !== 'held') {
    if (lock?.status === 'busy') throw Error('这份草稿仍在被编辑或保存，请稍候再移入已删除。');
    throw Error('当前环境无法确认其他标签页是否正在编辑，已取消删除。请使用支持跨标签页锁的浏览器重试。');
  }
  try {
    return await operation();
  } finally {
    if (lock?.status === 'held') lock.release();
  }
}

export async function setShelfDeleted(id, deletedAt) {
  return withDraftDeletionLock(id, deletedAt, async () => {
    let fallback;
    try {
      fallback = localSnapshot(id);
    } catch {}
    // If only the fast snapshot exists, archive it in the same transaction as the trash operation.
    if (!(await markDraftDeleted(id, deletedAt, fallback))) throw Error('草稿已不存在，请刷新项目列表。');
  });
}
