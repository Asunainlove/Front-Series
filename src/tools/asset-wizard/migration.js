import { getAdapter, getReference, normalizeAdapterProps, normalizeRegistryProps } from './catalog.js';
import { sourceRecord, sourceSnapshotFor } from './sources.js';
import { replayJournal, VERSION, LOCAL, MAX_REPLAY_ENTRIES, MAX_LIBRARY_ASSETS } from './model.js';
import { prepareJournalDocument, readJournalDocument } from './documentCodec.js';
const MAX_COMPARE_DEPTH = 12;
const MAX_COMPARE_NODES = 2000;
const MAX_DIFF_ENTRIES = 2000;
const MAX_DIFF_VALUE_LENGTH = 4000;
const TOO_COMPLEX = Symbol('too-complex');

function canonical(value, budget, depth = 0) {
  if (depth > MAX_COMPARE_DEPTH || ++budget.nodes > MAX_COMPARE_NODES) return TOO_COMPLEX;
  if (Array.isArray(value)) {
    if (value.length > MAX_COMPARE_NODES) return TOO_COMPLEX;
    const result = [];
    for (const item of value) {
      const normalized = canonical(item, budget, depth + 1);
      if (normalized === TOO_COMPLEX) return TOO_COMPLEX;
      result.push(normalized);
    }
    return result;
  }
  if (value && typeof value === 'object') {
    if (Object.getPrototypeOf(value) !== Object.prototype) return TOO_COMPLEX;
    const keys = Object.keys(value);
    if (keys.length > MAX_COMPARE_NODES || keys.some(key => key.length > MAX_DIFF_VALUE_LENGTH)) return TOO_COMPLEX;
    const result = Object.create(null);
    for (const key of keys.sort()) {
      const normalized = canonical(value[key], budget, depth + 1);
      if (normalized === TOO_COMPLEX) return TOO_COMPLEX;
      result[key] = normalized;
    }
    return result;
  }
  if (typeof value === 'string') return value.length <= MAX_DIFF_VALUE_LENGTH ? value : TOO_COMPLEX;
  if (typeof value === 'number') return Number.isFinite(value) ? value : TOO_COMPLEX;
  return value === null || typeof value === 'boolean' ? value : TOO_COMPLEX;
}
const stable = value => {
  const normalized = canonical(value, { nodes: 0 });
  return normalized === TOO_COMPLEX ? null : JSON.stringify(normalized);
};
const limitedValue = value => {
  const encoded = stable(value);
  return encoded === null || encoded.length > MAX_DIFF_VALUE_LENGTH ? '历史值过大或嵌套过深，未展开' : value;
};
const assetProps = asset =>
  asset?.props && typeof asset.props === 'object' && !Array.isArray(asset.props) ? asset.props : {};
const schemaFields = schema =>
  Array.isArray(schema?.fields) && schema.fields.length <= 40 ? schema.fields.map(field => field?.key).sort() : null;
const sourceValue = (snapshot, asset, key) => snapshot?.[key] ?? asset?.[key];

function propFieldSummary(props) {
  const keys = Object.keys(props);
  return keys.length > 80 ? `${keys.length} 个参数字段（未展开）` : limitedValue(keys.sort());
}

export function compareAsset(asset) {
  if (!asset || typeof asset.sourceId !== 'string' || Object.hasOwn(LOCAL, asset.sourceId)) return [];
  const sourceLabel = asset.sourceId.slice(0, 120);
  const snapshot = asset.sourceSnapshot && typeof asset.sourceSnapshot === 'object' ? asset.sourceSnapshot : null;
  const variant = sourceValue(snapshot, asset, 'sourceVariant') || 'JS-CSS';
  const row = sourceRecord(asset.sourceId, variant);
  const changes = [];
  if (!row) {
    changes.push({
      item: sourceLabel + ' · 组件/变体',
      from: limitedValue({
        registryId: sourceValue(snapshot, asset, 'registryId') || null,
        sourceVariant: variant,
        entry: sourceValue(snapshot, asset, 'entry') || null
      }),
      to: '当前公开目录中不存在此组件或变体'
    });
    return changes;
  }
  const componentBefore = {
    sourceId: sourceValue(snapshot, asset, 'sourceId') ?? asset.sourceId,
    registryId: sourceValue(snapshot, asset, 'registryId') || null,
    sourceVariant: variant,
    entry: sourceValue(snapshot, asset, 'entry') || null
  };
  const componentAfter = {
    sourceId: row.sourceId,
    registryId: row.registryId,
    sourceVariant: row.sourceVariant,
    entry: row.entry
  };
  if (stable(componentBefore) !== stable(componentAfter)) {
    changes.push({ item: sourceLabel + ' · 组件/变体', from: limitedValue(componentBefore), to: componentAfter });
  }
  for (const [key, label] of [
    ['sourceVersion', 'sourceVersion'],
    ['integrity', 'fingerprint'],
    ['dependencies', 'dependencies'],
    ['registryDependencies', 'registryDependencies']
  ]) {
    const before = sourceValue(snapshot, asset, key) ?? (key.endsWith('Dependencies') ? [] : null);
    const after = row[key] ?? [];
    if (stable(before) !== stable(after)) {
      changes.push({ item: sourceLabel + ' · ' + label, from: limitedValue(before), to: after });
    }
  }
  const previousSchema = snapshot ? (snapshot.schema ?? null) : (asset.schema ?? null);
  const previousFields = schemaFields(previousSchema);
  const currentFields = schemaFields(row.schema);
  if (previousSchema && row.schema) {
    if (stable(previousSchema) !== stable(row.schema)) {
      changes.push({ item: sourceLabel + ' · props schema', from: limitedValue(previousSchema), to: row.schema });
    }
  } else if (previousSchema) {
    changes.push({
      item: sourceLabel + ' · props schema',
      from: limitedValue(previousSchema),
      to: '当前公开目录未提供可比较的 props schema'
    });
  } else if (currentFields) {
    if (previousFields && stable(previousFields) !== stable(currentFields)) {
      changes.push({ item: sourceLabel + ' · props', from: limitedValue(previousFields), to: currentFields });
    }
    if (!previousSchema && changes.length) {
      const savedFields = propFieldSummary(assetProps(asset));
      changes.push({
        item: sourceLabel + ' · props schema',
        from: `旧版本未保存完整 schema；仅能确认已保存参数字段：${JSON.stringify(savedFields)}`,
        to: row.schema
      });
    }
  }
  const props = assetProps(asset);
  const adapter = getAdapter(asset.sourceId);
  const normalized =
    adapter && variant === 'JS-CSS'
      ? normalizeAdapterProps(asset.sourceId, props)
      : normalizeRegistryProps(asset.sourceId, variant, props, row);
  if (!normalized) {
    changes.push({
      item: sourceLabel + ' · 参数校验',
      from: propFieldSummary(props),
      to: '当前 props contract 不接受全部已保存参数；需人工检查'
    });
  }
  return changes;
}
export function compareProject(doc) {
  const changes = [];
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    return [{ item: '项目格式', from: '无法识别', to: '无效项目文档' }];
  }
  if (doc.schemaVersion !== VERSION) changes.push({ item: '项目格式', from: doc.schemaVersion, to: VERSION });
  const libraries = [doc.componentLibrary, doc.animationLibrary];
  if (
    libraries.some(library => library != null && !Array.isArray(library)) ||
    libraries.reduce((total, library) => total + (library?.length || 0), 0) > MAX_LIBRARY_ASSETS
  ) {
    changes.push({ item: '项目素材数量', from: '格式无效或超出支持上限', to: `${MAX_LIBRARY_ASSETS} 条以内` });
    return changes;
  }
  let truncated = false;
  for (const library of libraries) {
    if (!library) continue;
    for (const asset of library) {
      for (const change of compareAsset(asset)) {
        if (changes.length >= MAX_DIFF_ENTRIES) {
          truncated = true;
          break;
        }
        changes.push(change);
      }
      if (truncated) break;
    }
    if (truncated) break;
  }
  if (truncated)
    changes.push({ item: '项目差异', from: '差异条目过多，已截断', to: `最多展示 ${MAX_DIFF_ENTRIES} 条` });
  return changes;
}
export function migrateDocument(doc) {
  doc = readJournalDocument(JSON.stringify(doc));
  if (!doc || typeof doc !== 'object' || !Array.isArray(doc.journal) || doc.journal.length > MAX_REPLAY_ENTRIES) {
    throw Error('无法迁移无效或过大的项目记录');
  }
  const ids = new Map();
  const journal = doc.journal.map(original => {
    const a = { ...original };
    if (!['saveAsset', 'saveReferenceAsset', 'editAsset'].includes(a.type)) return a;
    const id = a.sourceId || ids.get(a.id)?.sourceId,
      variant = a.variant || ids.get(a.id)?.variant || 'JS-CSS';
    if (Object.hasOwn(LOCAL, id)) {
      ids.set(a.id, { sourceId: id, variant: 'workbench-native' });
      return a;
    }
    const row = sourceRecord(id, variant);
    if (!row || !getReference(id)) throw Error('当前公开目录缺少 ' + id + ' / ' + variant);
    ids.set(a.id, { sourceId: id, variant });
    a.sourceVersion = row.sourceVersion;
    a.integrity = row.integrity;
    a.sourceSnapshot = sourceSnapshotFor(row);
    if (a.type === 'saveReferenceAsset') a.roles = a.roles || [];
    return a;
  });
  // Migration adds registry snapshots. Ensure the new history can still be saved before adopting it.
  prepareJournalDocument({ schemaVersion: VERSION, journal });
  return { state: replayJournal(journal, VERSION, { maxLibraryAssets: MAX_LIBRARY_ASSETS }), journal };
}
