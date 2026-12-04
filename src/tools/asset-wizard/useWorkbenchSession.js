import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { initial, restore } from './model.js';
import { markDraftDeleted, readDraft } from './storage.js';
import { createSession, newWorkspaceId, reduceSession } from './workbenchSession.js';
import { chooseDraft, legacyRaw, localSnapshot, releaseLegacyRaw, snapshotVersion } from './draftSnapshots.js';
import { readShelf } from './draftShelf.js';
import useDraftAutosave from './useDraftAutosave.js';

function loadSession() {
  let raw = null;
  try {
    raw = legacyRaw();
  } catch {}
  return createSession(raw);
}

export default function useWorkbenchSession(active) {
  const [session, send] = useReducer(reduceSession, null, loadSession);
  const [drafts, setDrafts] = useState([]);
  const revision = useRef(0);
  const baseline = useRef(null);
  const { schemaVersion } = session.state;
  const { journal } = session;
  const document = useMemo(() => ({ schemaVersion, journal }), [schemaVersion, journal]);
  const onArchived = useCallback(entry => {
    setDrafts(items => [...new Map([...items, entry].map(item => [item.id, item])).values()]);
  }, []);
  const { status, canLeave, afterWrites } = useDraftAutosave({
    active,
    session,
    document,
    onArchived,
    revision,
    baseline
  });

  useEffect(() => {
    let live = true;
    readShelf().then(
      ({ items }) => {
        if (live) setDrafts(current => [...new Map([...items, ...current].map(item => [item.id, item])).values()]);
      },
      () => {}
    );
    return () => {
      live = false;
    };
  }, []);

  async function replaceWorkspace(
    data,
    id = newWorkspaceId(),
    { releaseRecovery = false, persistEmpty = false, mirrored = false } = {}
  ) {
    const retainingEdits = id === session.workspaceId && data.journal === journal;
    if (active && !retainingEdits && !(await canLeave())) throw Error('已取消切换，当前草稿仍然打开。');
    if (releaseRecovery && session.recovery !== null) releaseLegacyRaw(session.recovery);
    baseline.current = mirrored ? { workspaceId: id, journal: data.journal } : null;
    send({ type: 'replace', data, workspaceId: id, keepRecovery: !releaseRecovery, persistEmpty });
    return id;
  }

  async function openDraft(id) {
    let local, archive, archiveError;
    try {
      archive = await afterWrites(() => readDraft(id));
    } catch (error) {
      archiveError = error;
    }
    try {
      local = localSnapshot(id);
    } catch {}
    const choice = chooseDraft(local, archive);
    let saved = choice.draft;
    let target = id;
    if (choice.conflict) {
      const useLocal = window.confirm(
        '两份草稿内容不同，无法判断先后。确定：打开本机快照副本；取消：打开项目库副本。两份原稿都会保留。'
      );
      saved = useLocal ? local : archive;
      target = newWorkspaceId();
    } else if (archiveError && saved) {
      // Do not write over an archive we could not inspect.
      if (!window.confirm('项目库暂不可读。是否从本机快照打开一份独立草稿？原项目不会被覆盖。'))
        throw Error('已取消打开，原草稿未更改。');
      target = newWorkspaceId();
    }
    if (!saved) throw archiveError || Error('找不到这个本地草稿。');
    revision.current = Math.max(revision.current, snapshotVersion(saved));
    const data = restore(JSON.stringify(saved));
    await replaceWorkspace(data, target, { persistEmpty: !data.journal.length, mirrored: choice.mirrored });
    if (target === id && archive?.deletedAt) await afterWrites(() => markDraftDeleted(id, null));
    return target;
  }

  return {
    ...session,
    send,
    document,
    status,
    drafts,
    canLeave,
    openDraft,
    replaceWorkspace,
    createWorkspace: () => replaceWorkspace({ state: initial(), journal: [] })
  };
}
