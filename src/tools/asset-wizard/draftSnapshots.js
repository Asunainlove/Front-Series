import { validWorkspaceId } from './workspaceIdentity.js';

// Old single-slot snapshots may be the only copy of a project. Read them, never rotate them away.
export const CURRENT_DRAFT_KEY = 'react-bits:asset-workbench:current';
export const LEGACY_DRAFT_KEY = 'react-bits:asset-workbench:v1';
export const MIRROR_KEY = 'front-series:draft:mirror';
const pendingPrefix = 'front-series:draft:pending:';
export const pendingKey = id => pendingPrefix + id;

export function legacyRaw() {
  return localStorage.getItem(CURRENT_DRAFT_KEY) ?? localStorage.getItem(LEGACY_DRAFT_KEY);
}

export function releaseLegacyRaw(raw) {
  for (const key of [CURRENT_DRAFT_KEY, LEGACY_DRAFT_KEY]) {
    if (localStorage.getItem(key) === raw) localStorage.removeItem(key);
  }
}

function parse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function snapshotVersion(draft) {
  const value = draft?.snapshotVersion;
  return Number.isSafeInteger(value) && value > 0 && value < Number.MAX_SAFE_INTEGER ? value : 0;
}

export function localSnapshot(id) {
  const pending = parse(localStorage.getItem(pendingKey(id)));
  if (pending?.workspaceId === id) return pending;
  const mirror = parse(localStorage.getItem(MIRROR_KEY));
  if (mirror?.workspaceId === id) return mirror;
  const legacy = parse(legacyRaw());
  return legacy?.workspaceId === id ? legacy : null;
}

export function listLocalSnapshots() {
  const drafts = new Map();
  function add(row) {
    if (validWorkspaceId(row?.workspaceId)) drafts.set(row.workspaceId, row);
  }
  add(parse(legacyRaw()));
  add(parse(localStorage.getItem(MIRROR_KEY)));
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(pendingPrefix)) continue;
    const snapshot = parse(localStorage.getItem(key));
    if (key === pendingKey(snapshot?.workspaceId)) add(snapshot);
  }
  return drafts;
}

export function writeSnapshot(raw, id) {
  localStorage.setItem(pendingKey(id), raw);
}

// Only confirmed archives can enter the rotating mirror. A failed archive keeps its own slot.
export function confirmSnapshot(raw, id) {
  const key = pendingKey(id);
  if (localStorage.getItem(key) !== raw) return;
  localStorage.setItem(MIRROR_KEY, raw);
  if (localStorage.getItem(key) === raw) localStorage.removeItem(key);
}

export function chooseDraft(local, archive) {
  if (!local || !archive) return { draft: local || archive };
  const difference = snapshotVersion(local) - snapshotVersion(archive);
  if (difference) return { draft: difference > 0 ? local : archive };
  if (
    snapshotVersion(local) &&
    typeof local.snapshotId === 'string' &&
    local.snapshotId &&
    local.snapshotId === archive.snapshotId
  )
    return { draft: archive, mirrored: true };
  // Old saves had no shared revision. Name, stage, write time and journal length cannot order an undo.
  if (
    local.schemaVersion === archive.schemaVersion &&
    JSON.stringify(local.journalArchive ?? local.journal) === JSON.stringify(archive.journalArchive ?? archive.journal)
  ) {
    return { draft: archive };
  }
  return { conflict: true };
}
