import { snapshotVersion } from './draftSnapshots.js';

export function summarizeDraft(id, value) {
  const source = value ?? {};
  const explicitType = typeof source.projectType === 'string' && source.projectType.trim();
  const start =
    !explicitType && Array.isArray(source.journal) ? source.journal.find(action => action?.type === 'start') : null;
  const projectType = explicitType || (typeof start?.projectType === 'string' ? start.projectType : '');
  const version = snapshotVersion(source);
  return {
    id,
    name: typeof source.name === 'string' && source.name.trim() ? source.name.trim() : '未命名项目',
    projectType: projectType.trim().slice(0, 120).trimEnd(),
    schemaVersion: Number.isInteger(source.schemaVersion) && source.schemaVersion >= 1 ? source.schemaVersion : 1,
    stage: Number.isInteger(source.stage) && source.stage >= 0 ? source.stage : 0,
    updatedAt: Number.isFinite(source.updatedAt) ? source.updatedAt : version,
    ...(version ? { snapshotVersion: version } : {}),
    deletedAt: Number.isFinite(source.deletedAt) && source.deletedAt > 0 ? source.deletedAt : null
  };
}

export function readDraftSummary(value) {
  if (typeof value?.id !== 'string' || Array.isArray(value)) return null;
  const summary = summarizeDraft(value.id, value);
  const fields = Object.keys(summary);
  return fields.length === Object.keys(value).length && fields.every(field => summary[field] === value[field])
    ? summary
    : null;
}
