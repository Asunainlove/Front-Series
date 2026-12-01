import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { initial, restore } from './model.js';
import { listDrafts, markDraftDeleted, putDraft, readDraft } from './storage.js';
import { createDraftWriter } from './persistence.js';
import {
  createSession,
  CURRENT_DRAFT_KEY,
  LEGACY_DRAFT_KEY,
  newWorkspaceId,
  reduceSession
} from './workbenchSession.js';

function loadSession() {
  let raw = null;
  try {
    raw = localStorage.getItem(CURRENT_DRAFT_KEY) ?? localStorage.getItem(LEGACY_DRAFT_KEY);
  } catch {}
  return createSession(raw);
}

export default function useWorkbenchSession() {
  const [session, send] = useReducer(reduceSession, null, loadSession);
  const [writer] = useState(() => createDraftWriter(raw => localStorage.setItem(CURRENT_DRAFT_KEY, raw), putDraft));
  const [status, setStatus] = useState('');
  const [drafts, setDrafts] = useState([]);
  const mounted = useRef(false);
  const { workspaceId, state, journal, recovery } = session;
  const {
    schemaVersion,
    project: { name, type: projectType },
    stage
  } = state;
  const document = useMemo(() => ({ schemaVersion, journal }), [schemaVersion, journal]);

  useEffect(() => {
    let live = true;
    mounted.current = true;
    listDrafts().then(
      items => {
        if (live) setDrafts(current => [...new Map([...items, ...current].map(item => [item.id, item])).values()]);
      },
      () => {}
    );
    return () => {
      live = false;
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (recovery !== null) {
      writer.cancelPending();
      setStatus('原始草稿待恢复');
      return;
    }
    if (journal.length === 0) {
      writer.cancelPending();
      setStatus('新建项目后自动保存');
      return;
    }
    let live = true;
    setStatus('保存中…');
    writer
      .saveAsync({ workspaceId, ...document, name, projectType, stage })
      .then(({ current, archived, stale }) => {
        if (!live || stale) return;
        setStatus(current ? '已保存到此浏览器' : '保存中…');
        archived.then(
          entry => {
            if (!mounted.current || !live || !entry) return;
            if (!current) setStatus('已备份到本地草稿');
            setDrafts(items => [...new Map([...items, entry].map(item => [item.id, item])).values()]);
          },
          () => {
            if (live && !current) setStatus('请导出草稿备份');
          }
        );
      })
      .catch(() => {
        if (live) setStatus('请导出草稿备份');
      });
    return () => {
      live = false;
    };
  }, [document, journal.length, name, projectType, recovery, schemaVersion, stage, workspaceId, writer]);

  async function refreshDrafts() {
    const items = await writer.afterWrites(() => listDrafts());
    setDrafts(items);
    return items;
  }

  async function openDraft(id) {
    const saved = await writer.afterWrites(() => readDraft(id));
    if (!saved) throw Error('找不到这个本地草稿。');
    const data = restore(JSON.stringify(saved));
    if (saved.deletedAt) await writer.afterWrites(() => markDraftDeleted(id, null));
    send({ type: 'replace', data, workspaceId: id });
    return id;
  }

  function createWorkspace() {
    const workspaceId = newWorkspaceId();
    send({ type: 'replace', data: { state: initial(), journal: [] }, workspaceId });
    return workspaceId;
  }

  async function setDraftDeleted(id, deletedAt = Date.now()) {
    const changed = await writer.afterWrites(() => markDraftDeleted(id, deletedAt));
    if (!changed) throw Error('草稿已不存在，请刷新项目列表。');
    await refreshDrafts();
  }

  return {
    ...session,
    send,
    document,
    status,
    drafts,
    refreshDrafts,
    openDraft,
    createWorkspace,
    setDraftDeleted,
    readSavedDraft: id => writer.afterWrites(() => readDraft(id))
  };
}
