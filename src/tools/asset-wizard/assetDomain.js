import { getAdapter, getReference, makeRegistryAsset } from './catalog.js';
import { sourceRecordAt, upstreamRevision } from './sources.js';

const own = (value, key) => Object.hasOwn(value, key);
const text = value => (typeof value === 'string' ? value.trim().slice(0, 120) : '');

export const ROLES = {
  heading: '标题',
  search: '搜索框',
  subscribe: '订阅表单',
  card: '内容卡片',
  button: '行动按钮',
  background: '背景',
  control: '控件',
  status: '状态'
};

// Local primitives and upstream registry assets use separate namespaces.
export const LOCAL = {
  'local/heading': { kind: 'component', roles: ['heading'], label: '基础标题', field: 'text', initial: '让想法成形' },
  'local/search': {
    kind: 'component',
    roles: ['search'],
    label: '基础搜索框',
    field: 'placeholder',
    initial: '搜索内容'
  },
  'local/subscribe': {
    kind: 'component',
    roles: ['subscribe'],
    label: '基础订阅表单',
    field: 'buttonText',
    initial: '订阅更新'
  },
  'local/fade': { kind: 'animation', roles: Object.keys(ROLES), label: '淡入', field: 'durationMs', initial: 400 },
  'local/rise': { kind: 'animation', roles: Object.keys(ROLES), label: '上移入场', field: 'durationMs', initial: 300 }
};

export function compatible(asset, role, kind) {
  if (!asset) return false;
  const local = LOCAL[asset.sourceId];
  if (own(LOCAL, asset.sourceId))
    return (
      local.kind === kind &&
      local.roles.includes(role) &&
      asset.sourceVersion === 1 &&
      asset.licenseStatus === 'local-original'
    );
  const source = sourceRecordAt(asset.sourceId, asset.sourceVariant, asset.sourceSnapshot);
  if (asset.archiveOnly) {
    // Archived revisions remain visible in the library, but never resolve into bindings.
    return false;
  }
  if (
    !source ||
    asset.sourceVersion !== source.sourceVersion ||
    asset.integrity !== source.integrity ||
    asset.registryId !== source.registryId
  )
    return false;
  if (source.archived) return false;
  const adapter = getAdapter(asset.sourceId);
  if (adapter && asset.previewStatus === 'adapter-ready')
    return (
      asset.sourceVariant === 'JS-CSS' &&
      source.sourceVersion === upstreamRevision &&
      adapter.kind === kind &&
      adapter.roles.includes(role)
    );
  return (
    asset.distributionStatus === 'registry-link' &&
    asset.previewStatus === 'installable-link' &&
    Boolean(source.entry) &&
    (kind !== 'animation' || source.schema?.wraps === true) &&
    asset.roles?.includes(role) &&
    getReference(asset.sourceId)?.kind === kind
  );
}

export function normalizeAssetRecord({
  kind,
  sourceId,
  variant,
  input,
  value,
  sourceVersion,
  integrity,
  snapshot,
  requestedRoles
} = {}) {
  if (input != null && (typeof input !== 'object' || Array.isArray(input))) return null;
  if (requestedRoles != null && (!Array.isArray(requestedRoles) || requestedRoles.some(role => !own(ROLES, role))))
    return null;
  if (own(LOCAL, sourceId)) {
    const definition = LOCAL[sourceId];
    if (definition.kind !== kind) return null;
    const fieldValue = input ? input[definition.field] : value;
    if (input && Object.keys(input).some(key => key !== definition.field)) return null;
    if (
      kind === 'animation' ? !Number.isInteger(fieldValue) || fieldValue < 100 || fieldValue > 2000 : !text(fieldValue)
    )
      return null;
    return {
      sourceId,
      sourceVariant: 'workbench-native',
      sourceVersion: 1,
      licenseStatus: 'local-original',
      previewStatus: 'adapter-ready',
      props: { [definition.field]: kind === 'component' ? text(fieldValue) : fieldValue }
    };
  }
  if (getReference(sourceId)?.kind !== kind) return null;
  const props = input || {};
  const asset = makeRegistryAsset(sourceId, variant || 'JS-CSS', props, snapshot);
  if (
    !asset ||
    (sourceVersion && sourceVersion !== asset.sourceVersion) ||
    (integrity && integrity !== asset.integrity)
  )
    return null;
  if (asset.previewStatus === 'adapter-ready') return asset;
  const chosen = [...new Set(Array.isArray(requestedRoles) ? requestedRoles : [])];
  const adapter = getAdapter(sourceId);
  if (adapter && chosen.some(role => !adapter.roles.includes(role))) return null;
  const roles = chosen.length ? chosen : adapter?.roles || (kind === 'animation' ? Object.keys(ROLES) : []);
  return { ...asset, distributionStatus: 'registry-link', roles };
}
