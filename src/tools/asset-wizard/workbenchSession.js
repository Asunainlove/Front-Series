import { initial, restore, update } from './model.js';
import { uuid } from './uuid.js';

export const CURRENT_DRAFT_KEY = 'react-bits:asset-workbench:current';
export const LEGACY_DRAFT_KEY = 'react-bits:asset-workbench:v1';
export const newWorkspaceId = () => 'wb-' + uuid();
const validWorkspaceId = value => typeof value === 'string' && /^wb-[a-f0-9-]{36}$/.test(value);

export function createSession(raw, makeId = newWorkspaceId) {
  const empty = { state: initial(), journal: [], future: [], recovery: null };
  if (raw == null) return { ...empty, workspaceId: makeId() };
  try {
    const data = restore(raw);
    const { workspaceId } = JSON.parse(raw);
    return { ...empty, ...data, workspaceId: validWorkspaceId(workspaceId) ? workspaceId : makeId() };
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
        workspaceId: action.workspaceId || session.workspaceId
      };
    case 'undo': {
      if (!session.journal.length) return session;
      const journal = session.journal.slice(0, -1);
      return {
        ...session,
        state: journal.reduce(update, initial(session.state.schemaVersion)),
        journal,
        future: [session.journal.at(-1), ...session.future]
      };
    }
    case 'redo': {
      const [next, ...future] = session.future;
      if (!next) return session;
      return { ...session, state: update(session.state, next), journal: [...session.journal, next], future };
    }
    default: {
      const state = update(session.state, action);
      return state === session.state
        ? session
        : { ...session, state, journal: [...session.journal, action], future: [] };
    }
  }
}
