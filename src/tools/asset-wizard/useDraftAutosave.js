import { useLayoutEffect, useRef, useState } from 'react';
import { createDraftWriter } from './persistence.js';
import { putDraft, summarizeDraft } from './storage.js';
import { confirmSnapshot, writeSnapshot } from './draftSnapshots.js';
import { uuid } from './uuid.js';

export default function useDraftAutosave({ active, session, document, onArchived, revision, baseline }) {
  const [writer] = useState(() => createDraftWriter(writeSnapshot, putDraft, confirmSnapshot));
  const [status, setStatus] = useState('');
  const latest = useRef(null);
  const { workspaceId, recovery, state } = session;
  const { name, type: projectType } = state.project;
  const { stage } = state;
  // An undo back to setup is a real edit. An untouched new workspace is not a shelf entry.
  const hasEdits = document.journal.length > 0 || session.future.length > 0 || Boolean(session.persistEmpty);

  useLayoutEffect(() => {
    // Choosing an existing draft is a read: never write the bootstrap snapshot ahead of it.
    const unchanged = baseline.current?.workspaceId === workspaceId && baseline.current.journal === document.journal;
    if (!active || recovery !== null || !hasEdits || unchanged) {
      latest.current = active && recovery !== null && hasEdits ? Promise.resolve(false) : null;
      writer.cancelPending();
      setStatus(recovery !== null ? '原始草稿待恢复' : unchanged ? '已保存到此浏览器' : '新建项目后自动保存');
      return;
    }
    let live = true;
    setStatus('保存中…');
    revision.current = Math.max(Date.now(), revision.current + 1);
    const draft = {
      workspaceId,
      ...document,
      name,
      projectType,
      stage,
      snapshotVersion: revision.current,
      snapshotId: uuid()
    };
    const pending = writer.saveAsync(draft);
    latest.current = pending
      .then(async ({ current, archived }) => {
        // Always observe completion, even if a newer render superseded this one.
        const entry = await archived.catch(() => null);
        if (live) {
          if (entry || current) onArchived(entry || summarizeDraft(workspaceId, draft));
          setStatus(
            entry
              ? current
                ? '已保存到此浏览器'
                : '已备份到本地草稿'
              : current
                ? '仅保存到本机快照'
                : '请导出草稿备份'
          );
        }
        return Boolean(entry || current);
      })
      .catch(() => {
        if (live) setStatus('请导出草稿备份');
        return false;
      });
    return () => {
      live = false;
    };
  }, [
    active,
    baseline,
    document,
    hasEdits,
    name,
    onArchived,
    projectType,
    recovery,
    revision,
    stage,
    workspaceId,
    writer
  ]);

  async function canLeave() {
    for (;;) {
      const write = latest.current;
      if (!write) return true;
      const saved = await write;
      if (write === latest.current) {
        return saved || window.confirm('最新更改未保存。取消并导出完整 JSON，或确认离开当前草稿。');
      }
    }
  }

  return { status, canLeave, afterWrites: writer.afterWrites };
}
