import { initial, MAX_REPLAY_ENTRIES, replayJournal, restore, update } from './model.js';
import { newWorkspaceId, validWorkspaceId } from './workspaceIdentity.js';

export { newWorkspaceId } from './workspaceIdentity.js';
export const CURRENT_DRAFT_KEY = 'react-bits:asset-workbench:current';
export const LEGACY_DRAFT_KEY = 'react-bits:asset-workbench:v1';

export function createSession(raw, makeId = newWorkspaceId) {
  const empty = { state: initial(), journal: [], future: [], recovery: null, historyLimitReached: false };
  if (raw == null) return { ...empty, workspaceId: makeId() };
  try {
    const data = restore(raw);
    const { workspaceId } = JSON.parse(raw);
    return {
      ...empty,
      ...data,
      workspaceId: validWorkspaceId(workspaceId) ? workspaceId : makeId(),
      historyLimitReached: data.journal.length >= MAX_REPLAY_ENTRIES
    };
  } catch {
    return { ...empty, workspaceId: makeId(), recovery: raw };
  }
}

export function reduceSession(session, action) {
  switch (action.type) {
    case 'replace':
      return {
        state: action.data.state,
        journal: action.data.journal,
        future: [],
        recovery: null,
        workspaceId: action.workspaceId || session.workspaceId,
        historyLimitReached: action.data.journal.length >= MAX_REPLAY_ENTRIES
      };
    case 'undo': {
      if (!session.journal.length) return session;
      const journal = session.journal.slice(0, -1);
      return {
        ...session,
        state: replayJournal(journal, session.state.schemaVersion),
        journal,
        future: [session.journal.at(-1), ...session.future],
        historyLimitReached: journal.length >= MAX_REPLAY_ENTRIES
      };
    }
    case 'redo': {
      const [next, ...future] = session.future;
      if (!next) return session;
      if (session.journal.length >= MAX_REPLAY_ENTRIES)
        return session.historyLimitReached ? session : { ...session, historyLimitReached: true };
      const journal = [...session.journal, next];
      return {
        ...session,
        state: update(session.state, next, { replaying: true }),
        journal,
        future,
        historyLimitReached: journal.length >= MAX_REPLAY_ENTRIES
      };
    }
    default: {
      if (session.journal.length >= MAX_REPLAY_ENTRIES)
        return session.historyLimitReached ? session : { ...session, historyLimitReached: true };
      const state = update(session.state, action);
      if (state === session.state) return session;
      const journal = [...session.journal, action];
      return { ...session, state, journal, future: [], historyLimitReached: journal.length >= MAX_REPLAY_ENTRIES };
    }
  }
}
