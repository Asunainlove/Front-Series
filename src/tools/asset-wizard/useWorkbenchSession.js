import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { initial } from './model.js';
import { markDraftDeleted, readDraft } from './storage.js';
import { createSession, newWorkspaceId, reduceSession } from './workbenchSession.js';
import { legacyRaw, localSnapshot, releaseLegacyRaw, snapshotVersion } from './draftSnapshots.js';
import { createDraftOwnership } from './draftOwnership.js';
import { loadLocalDraft } from './loadLocalDraft.js';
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
  const ownership = useRef(null);
  const [copyNotice, setCopyNotice] = useState('');
  const [cloudBase, setCloudBase] = useState(null);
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

  useLayoutEffect(() => {
    const owner = createDraftOwnership({ confirmCopy: message => window.confirm(message) });
    ownership.current = owner;
    return () => {
      owner.close(() => afterWrites(() => {}));
      ownership.current = null;
    };
  }, [afterWrites]);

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

  async function enterWorkspace(id, fresh, load, { onOpened, cloudRevision } = {}) {
    let undelete = false;
    const effectiveId = await ownership.current.open(id, {
      fresh,
      load,
      beforeAdopt: async ({ data }, target) => {
        const retainingEdits = target === session.workspaceId && data.journal === journal;
        if (active && !retainingEdits && !(await canLeave())) throw Error('已取消切换，当前草稿仍然打开。');
      },
      adopt: ({ data, saved, mirrored, persistEmpty, releaseRecovery, deleted }, target) => {
        if (releaseRecovery && session.recovery !== null) releaseLegacyRaw(session.recovery);
        revision.current = Math.max(revision.current, snapshotVersion(saved));
        baseline.current = mirrored && target === id ? { workspaceId: target, journal: data.journal } : null;
        undelete = deleted && target === id;
        setCopyNotice(target === id ? '' : '正在编辑独立副本；后续保存不会修改原草稿。');
        setCloudBase(
          target === id && Number.isSafeInteger(cloudRevision) && cloudRevision > 0
            ? { workspaceId: target, revision: cloudRevision }
            : null
        );
        send({ type: 'replace', data, workspaceId: target, keepRecovery: !releaseRecovery, persistEmpty });
      }
    });
    if (undelete) await afterWrites(() => markDraftDeleted(effectiveId, null));
    onOpened?.(effectiveId);
    return effectiveId;
  }

  function replaceWorkspace(data, id, options = {}) {
    const { onOpened, cloudRevision, ...loadOptions } = options;
    return enterWorkspace(
      id ?? newWorkspaceId(),
      id == null || options.fresh === true,
      () => ({ ...loadOptions, data }),
      { onOpened, cloudRevision }
    );
  }

  function openDraft(id) {
    return enterWorkspace(id, false, () =>
      loadLocalDraft(id, {
        readArchive: key => afterWrites(() => readDraft(key)),
        readLocal: localSnapshot,
        confirm: message => window.confirm(message)
      })
    );
  }

  const acknowledgeCloudRevision = useCallback((id, nextRevision) => {
    if (typeof id === 'string' && Number.isSafeInteger(nextRevision) && nextRevision > 0) {
      setCloudBase({ workspaceId: id, revision: nextRevision });
    }
  }, []);

  return {
    ...session,
    send,
    document,
    status,
    copyNotice,
    cloudRevision: cloudBase?.workspaceId === session.workspaceId ? cloudBase.revision : null,
    acknowledgeCloudRevision,
    drafts,
    canLeave,
    openDraft,
    replaceWorkspace,
    createWorkspace: () => replaceWorkspace({ state: initial(), journal: [] })
  };
}
