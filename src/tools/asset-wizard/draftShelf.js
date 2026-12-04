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

export async function setShelfDeleted(id, deletedAt) {
  let fallback;
  try {
    fallback = localSnapshot(id);
  } catch {}
  // If only the fast snapshot exists, archive it in the same transaction as the trash operation.
  if (!(await markDraftDeleted(id, deletedAt, fallback))) throw Error('草稿已不存在，请刷新项目列表。');
}
