import { componentMetadata } from '../../constants/Information.js';
import { getComponentCatalog } from '../../utils/catalog.js';
import { registryDependencyLock, registryLock, registrySchemas } from './registryLock.generated.js';

import { expandSchema } from './registrySchema.js';
import { registryDependencyId } from './registryIdentity.js';

// Verified public source revision. Updating it is a deliberate migration, not a floating dependency.
export const upstreamRevision = 'd01aa914dcbe76da8b2923ebf872b5c8b1066e4c';
export const license = 'MIT + Commons Clause';
export const licenseUrl = 'https://github.com/DavidHDev/react-bits/blob/' + upstreamRevision + '/LICENSE.md';
const labels = new Map(getComponentCatalog().map(item => [item.key, item.name]));
export const sources = Object.entries(componentMetadata).filter(([id]) => Object.hasOwn(registryLock,id)).map(([sourceId, m]) => ({
  sourceId, name: labels.get(sourceId) || m.name, registryName: m.name, category: m.category,
  docsUrl: m.docsUrl, path: new URL(m.docsUrl).pathname, variants: Object.keys(registryLock[sourceId]),
  description: m.description
}));
const lookup = new Map(sources.map(item => [item.sourceId, item]));
export const sourceFor = id => lookup.get(id);
const registryLookup = new Map();
for (const [sourceId, metadata] of Object.entries(componentMetadata)) {
  for (const variant of Object.keys(registryLock[sourceId] || {})) registryLookup.set(metadata.name + '-' + variant, {sourceId, variant});
}
export function sourceRecordByRegistryId(value) {
  const registryId=registryDependencyId(value), ref=registryId && registryLookup.get(registryId);
  if(ref)return sourceRecord(ref.sourceId, ref.variant);
  const projection=registryId && registryDependencyLock[registryId];
  if(!projection)return null;
  const match=registryId.match(/-(JS|TS)(?:-(CSS|TW))?$/);
  const sourceVariant=match ? match[1]+(match[2] ? '-'+match[2] : '') : 'JS';
  const pinnedUrl='https://raw.githubusercontent.com/DavidHDev/react-bits/'+upstreamRevision+'/public/r/'+registryId+'.json';
  return {sourceId:'registry/'+registryId,sourceVariant,sourceVersion:upstreamRevision,licenseStatus:license,licenseUrl,
    distributionStatus:'registry-link',registryId,registryUrl:'https://reactbits.dev/r/'+registryId+'.json',pinnedUrl,
    title:projection.title,integrity:projection.fingerprint,fingerprint:projection.fingerprint,entry:projection.entry,
    dependencies:[...(projection.dependencies||[])],registryDependencies:[...(projection.registryDependencies||[])],schema:null,
    installCommand:'npx shadcn add '+pinnedUrl,docsUrl:'https://reactbits.dev/r/'+registryId+'.json',sourceSnapshot:null};
}
const validRevision = value => typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value);
const validIntegrity = value => typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value);
const validEntry = value => typeof value === 'string' && value.length <= 240 && /^[A-Za-z0-9_./-]+\.(?:jsx?|tsx?)$/.test(value) &&
  !value.startsWith('/') && !value.includes('\\') && !value.split('/').some(part => !part || part === '.' || part === '..');
const validDependency = value => typeof value === 'string' && value.length <= 200 &&
  /^(?:@[a-z0-9_.-]+\/)?[a-z0-9_.-]+@(?:\^|~|>=|<=|>|<|=)?[0-9][a-z0-9.*+_-]*$/i.test(value);
const schemaTypes = new Set(['text', 'number', 'boolean', 'select', 'color']);
function validSchemaSnapshot(schema) {
  if (schema === null) return true;
  if (!schema || typeof schema !== 'object' || Array.isArray(schema) || Object.getPrototypeOf(schema) !== Object.prototype) return false;
  if (Object.keys(schema).some(key => !['fields', 'complete', 'wraps'].includes(key)) ||
      !Array.isArray(schema.fields) || schema.fields.length > 40 ||
      (schema.complete !== undefined && typeof schema.complete !== 'boolean') ||
      (schema.wraps !== undefined && typeof schema.wraps !== 'boolean')) return false;
  return schema.fields.every(field => {
    if (!field || typeof field !== 'object' || Array.isArray(field) || Object.getPrototypeOf(field) !== Object.prototype ||
        Object.keys(field).some(key => !['key', 'label', 'type', 'initial', 'min', 'max', 'step', 'options'].includes(key)) ||
        typeof field.key !== 'string' || !/^[a-z][a-zA-Z0-9_-]{0,79}$/.test(field.key) ||
        typeof field.label !== 'string' || field.label.length > 120 || !schemaTypes.has(field.type)) return false;
    const initialValid = field.type === 'boolean'
      ? typeof field.initial === 'boolean'
      : field.type === 'number'
        ? Number.isFinite(field.initial) && Math.abs(field.initial) <= 1_000_000
        : typeof field.initial === 'string' && field.initial.length <= 500;
    if (!initialValid) return false;
    if (field.type === 'number') {
      if (![field.min, field.max, field.step].every(value => Number.isFinite(value) && Math.abs(value) <= 1_000_000) ||
          field.min > field.max || field.step <= 0 || field.initial < field.min || field.initial > field.max) return false;
    }
    if (field.type === 'select' && (!Array.isArray(field.options) || field.options.length > 40 ||
        !field.options.every(value => typeof value === 'string' && value.length <= 120) || !field.options.includes(field.initial))) return false;
    return true;
  });
}
const stable = value => JSON.stringify(value && typeof value === 'object'
  ? Array.isArray(value)
    ? value.map(item => item && typeof item === 'object' ? JSON.parse(stable(item)) : item)
    : Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key] && typeof value[key] === 'object' ? JSON.parse(stable(value[key])) : value[key]]))
  : value);

export function sourceSnapshotFor(record) {
  if (!record) return null;
  return {
    sourceId: record.sourceId, sourceVariant: record.sourceVariant,
    sourceVersion: record.sourceVersion, integrity: record.integrity,
    registryId: record.registryId, entry: record.entry,
    dependencies: [...(record.dependencies || [])], registryDependencies: [...(record.registryDependencies || [])],
    ...(record.schema ? { schema: structuredClone(record.schema) } : {})
  };
}

export function sourceRecord(id, variant = 'JS-CSS') {
  const source = lookup.get(id);
  if (!source?.variants.includes(variant)) return null;
  const registryId = source.registryName + '-' + variant;
  const projection = registryLock[id][variant];
  if (!projection || typeof projection !== 'object') return null;
  const { fingerprint, entry, dependencies = [], registryDependencies = [] } = projection;
  const schema=expandSchema(registrySchemas[id]);
  if (typeof fingerprint !== 'string' || !Array.isArray(dependencies)) return null;
  const registryUrl = 'https://reactbits.dev/r/' + registryId + '.json';
  const pinnedUrl = 'https://raw.githubusercontent.com/DavidHDev/react-bits/' + upstreamRevision + '/public/r/' + registryId + '.json';
  const record = { sourceId:id, sourceVariant:variant, sourceVersion:upstreamRevision, licenseStatus:license, licenseUrl,
    distributionStatus:'registry-link', registryId, registryUrl, pinnedUrl, title:source.registryName, integrity:fingerprint, fingerprint, entry, dependencies:[...dependencies], registryDependencies:[...registryDependencies], schema,
    installCommand:'npx shadcn add ' + pinnedUrl, docsUrl:source.docsUrl, category:source.category };
  record.sourceSnapshot = sourceSnapshotFor(record);
  return record;
}
export function sourceRecordAt(id, variant = 'JS-CSS', snapshot) {
  const current = sourceRecord(id, variant);
  if (!current) return null;
  if (!snapshot) return current;
  if (!snapshot || typeof snapshot !== 'object' || snapshot.sourceId !== id || snapshot.sourceVariant !== variant ||
      !validRevision(snapshot.sourceVersion) || !validIntegrity(snapshot.integrity) || snapshot.registryId !== current.registryId ||
      !validEntry(snapshot.entry) || !Array.isArray(snapshot.dependencies) || snapshot.dependencies.length > 30 ||
      !snapshot.dependencies.every(validDependency) ||
      !Array.isArray(snapshot.registryDependencies ?? []) || (snapshot.registryDependencies ?? []).length > 30 ||
      !(snapshot.registryDependencies ?? []).every(value => registryDependencyId(value)) ||
      (snapshot.schema !== undefined && !validSchemaSnapshot(snapshot.schema))) return null;
  if (snapshot.sourceVersion === current.sourceVersion) {
    return snapshot.integrity === current.integrity && snapshot.entry === current.entry &&
      JSON.stringify(snapshot.dependencies) === JSON.stringify(current.dependencies) && JSON.stringify(snapshot.registryDependencies||[]) === JSON.stringify(current.registryDependencies||[]) &&
      (snapshot.schema === undefined || stable(snapshot.schema) === stable(current.schema)) ? current : null;
  }
  const pinnedUrl='https://raw.githubusercontent.com/DavidHDev/react-bits/'+snapshot.sourceVersion+'/public/r/'+current.registryId+'.json';
  const archivedSnapshot = {
    sourceId: id, sourceVariant: variant, sourceVersion: snapshot.sourceVersion,
    integrity: snapshot.integrity, registryId: current.registryId, entry: snapshot.entry,
    dependencies: [...snapshot.dependencies], registryDependencies: [...(snapshot.registryDependencies ?? [])],
    ...(snapshot.schema ? { schema: structuredClone(snapshot.schema) } : {})
  };
  return {...current,sourceVersion:snapshot.sourceVersion,integrity:snapshot.integrity,fingerprint:snapshot.integrity,
    entry:snapshot.entry,dependencies:[...snapshot.dependencies],schema:null,pinnedUrl,
    registryDependencies:[...(snapshot.registryDependencies ?? [])],
    installCommand:'npx shadcn add '+pinnedUrl,archived:true,
    sourceSnapshot:archivedSnapshot};
}
