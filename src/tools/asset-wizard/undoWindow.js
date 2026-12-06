import { replayJournal, update } from './model.js';

// Weak keys do not keep superseded reducer sessions alive; the journal remains the authority for restore and export.
const windows = new WeakMap();
const MAX_STATES = 16;
const MIN_HISTORY = 256;
const MAX_ITEMS = 256;
const MAX_ESTIMATED_STATE_BYTES = 512 * 1024;
const MAX_ESTIMATED_OBJECTS = 10_000;
const safeStateCache = new WeakMap();
// These actions cannot add or remove any pages, slots or assets. Never retain a chain of
// deleted pages, copied layouts or large asset libraries just to speed up Undo.
const edits = new Set(['editAsset', 'layout', 'renamePage', 'visit', 'continue']);
function withinEstimatedStateBudget(state) {
  const pending = [state];
  const visited = new WeakSet();
  let estimatedBytes = 0;
  let objects = 0;
  while (pending.length) {
    const value = pending.pop();
    if (typeof value === 'string') {
      estimatedBytes += value.length * 2 + 16;
    } else if (typeof value === 'number' || typeof value === 'bigint') {
      estimatedBytes += 8;
    } else if (typeof value === 'boolean') {
      estimatedBytes += 4;
    } else if (typeof value === 'function' || typeof value === 'symbol') {
      return false;
    } else if (value && typeof value === 'object') {
      if (visited.has(value)) continue;
      visited.add(value);
      if (++objects > MAX_ESTIMATED_OBJECTS) return false;
      const keys = Object.keys(value);
      estimatedBytes += 48 + (Array.isArray(value) ? value.length * 8 : keys.length * 8);
      for (const key of keys) {
        estimatedBytes += key.length * 2 + 8;
        pending.push(value[key]);
      }
    }
    if (estimatedBytes > MAX_ESTIMATED_STATE_BYTES) return false;
  }
  return true;
}

export function isUndoWindowSafe(state) {
  if (!state || typeof state !== 'object') return false;
  if (safeStateCache.has(state)) return safeStateCache.get(state);
  let items = state.componentAssets.length + state.animationAssets.length + state.pages.length;
  if (items > MAX_ITEMS) {
    safeStateCache.set(state, false);
    return false;
  }
  for (const page of state.pages) {
    items += page.slots.length;
    if (items > MAX_ITEMS) {
      safeStateCache.set(state, false);
      return false;
    }
  }
  for (const binding of Object.values(state.bindings)) {
    for (const plan of binding.plans) {
      items += 1 + plan.animationAssetIds.length;
      if (items > MAX_ITEMS) {
        safeStateCache.set(state, false);
        return false;
      }
    }
  }
  const safe = withinEstimatedStateBudget(state);
  safeStateCache.set(state, safe);
  return safe;
}

export function rememberEdit(previous, next, action) {
  if (previous.journal.length >= MIN_HISTORY && edits.has(action.type) && isUndoWindowSafe(previous.state)) {
    const tail = windows.get(previous) || [];
    windows.set(next, [...tail.slice(1 - MAX_STATES), previous.state]);
  }
  return next;
}

function previousStates(session, journal) {
  const cached = windows.get(session);
  if (cached?.length) return cached;
  let start = journal.length;
  if (start >= MIN_HISTORY && edits.has(session.journal.at(-1)?.type) && isUndoWindowSafe(session.state)) {
    const floor = Math.max(0, start - MAX_STATES + 1);
    while (start > floor && edits.has(journal[start - 1]?.type)) start--;
  }
  // On the first undo after reopening a long project, replay the prefix once. Build just
  // the recent topology-preserving tail with the immutable reducer; do not cache replay's mutable indexes.
  let state = replayJournal(start === journal.length ? journal : journal.slice(0, start), session.state.schemaVersion);
  let states = start < journal.length && isUndoWindowSafe(state) ? [state] : null;
  for (let i = start; i < journal.length; i++) {
    const next = update(state, journal[i], { replaying: true });
    if (next === state) return [replayJournal(journal, session.state.schemaVersion)];
    if (states) {
      if (isUndoWindowSafe(next)) states.push(next);
      else states = null;
    }
    state = next;
  }
  return states || [state];
}

export function undoSession(session) {
  if (!session.journal.length) return session;
  const journal = session.journal.slice(0, -1);
  const states = previousStates(session, journal);
  const next = {
    ...session,
    state: states.at(-1),
    journal,
    future: [session.journal.at(-1), ...session.future],
    historyLimitReached: false
  };
  if (states.length > 1) windows.set(next, states.slice(0, -1));
  return next;
}
