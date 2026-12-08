import semver from 'semver';
import { registryDependencyLock } from './registryDependencyLock.generated.js';
import { registryDependencyId } from './registryIdentity.js';
import { license, licenseUrl, sourceRecord, sources, upstreamRevision } from './sources.js';

const visualRegistryIds = new Map();
for (const { sourceId, registryName, variants } of sources) {
  for (const variant of variants) visualRegistryIds.set(registryName + '-' + variant, { sourceId, variant });
}

export function sourceRecordByRegistryId(value) {
  const registryId = registryDependencyId(value);
  if (!registryId) return null;
  const visual = visualRegistryIds.get(registryId);
  if (visual) return sourceRecord(visual.sourceId, visual.variant);
  const record = registryDependencyLock[registryId];
  if (!record) return null;
  const sourceVariant = registryId.match(/-((?:JS|TS)(?:-(?:CSS|TW))?)$/)?.[1] ?? 'JS';
  const registryUrl = 'https://reactbits.dev/r/' + registryId + '.json';
  const pinnedUrl =
    'https://raw.githubusercontent.com/DavidHDev/react-bits/' + upstreamRevision + '/public/r/' + registryId + '.json';
  return {
    sourceId: 'registry/' + registryId,
    sourceVariant,
    sourceVersion: upstreamRevision,
    licenseStatus: license,
    licenseUrl,
    distributionStatus: 'registry-link',
    registryId,
    registryUrl,
    pinnedUrl,
    title: record.title,
    integrity: record.fingerprint,
    fingerprint: record.fingerprint,
    entry: record.entry,
    dependencies: [...(record.dependencies || [])],
    registryDependencies: [...(record.registryDependencies || [])],
    schema: null,
    installCommand: 'npx shadcn add ' + pinnedUrl,
    docsUrl: registryUrl,
    sourceSnapshot: null
  };
}

function packageSpec(spec) {
  if (typeof spec !== 'string') return null;
  const at = spec.lastIndexOf('@');
  if (at <= 0 || at === spec.length - 1) return null;
  return { name: spec.slice(0, at), version: spec.slice(at + 1) };
}

export function buildInstallPlan(records) {
  const plan = new Map();

  function add(record) {
    if (!record || plan.has(record.registryId)) return;
    plan.set(record.registryId, record);
    for (const dependency of record.registryDependencies || []) {
      const child = sourceRecordByRegistryId(dependency);
      if (!child) throw Error('缺少已核验的 registry dependency：' + dependency);
      add(child);
    }
  }

  for (const record of records || []) add(record);
  return [...plan.values()];
}

// Expand OR ranges as comparator-set intersections; raw string concatenation changes semver precedence.
const MAX_RANGE_COMBINATIONS = 4096;

function prereleaseTuple(comparator) {
  if (typeof comparator.semver?.version !== 'string' || !comparator.semver.prerelease.length) return null;
  const { major, minor, patch } = comparator.semver;
  return [major, minor, patch].join('.');
}

function stableComparatorValue(comparator) {
  const tuple = prereleaseTuple(comparator);
  if (!tuple) return comparator.value;
  if (comparator.operator === '') return null;
  if (comparator.operator === '>' || comparator.operator === '>=') return '>=' + tuple;
  if (comparator.operator === '<' || comparator.operator === '<=') return '<' + tuple;
  return comparator.value;
}

function strongestLowerBound(comparators, tuple = null) {
  return comparators.reduce((strongest, comparator) => {
    if (
      typeof comparator.semver?.version !== 'string' ||
      !['>', '>='].includes(comparator.operator) ||
      (tuple && prereleaseTuple(comparator) !== tuple)
    )
      return strongest;
    if (!strongest) return comparator;
    const order = semver.compare(comparator.semver, strongest.semver);
    return order > 0 || (order === 0 && comparator.operator === '>' && strongest.operator === '>=')
      ? comparator
      : strongest;
  }, null);
}

function hasSatisfiableVersion(values, prerelease = null) {
  const range = [...new Set(values.filter(Boolean))].join(' ') || '*';
  const comparators = new semver.Range(range).set[0];
  const exact = comparators.find(
    comparator => comparator.operator === '' && typeof comparator.semver?.version === 'string'
  );
  if (exact) return semver.satisfies(exact.semver.version, range);

  const lower = strongestLowerBound(comparators, prerelease);
  const candidate =
    prerelease && !lower ? semver.minVersion('>=' + prerelease + '-0') : semver.minVersion(lower?.value || range);
  return Boolean(candidate && semver.satisfies(candidate.version, range));
}

function intersectPrereleaseTuples(groups) {
  if (!groups.length) return [];
  let common = new Set(groups[0].map(prereleaseTuple).filter(Boolean));
  for (const group of groups.slice(1)) {
    const available = new Set(group.map(prereleaseTuple).filter(Boolean));
    common = new Set([...common].filter(tuple => available.has(tuple)));
  }
  return [...common];
}

function intersectionBranches(groups) {
  const flattened = groups.flat();
  const stableValues = [];
  let stablePossible = true;
  for (const comparator of flattened) {
    const value = stableComparatorValue(comparator);
    if (value === null) {
      stablePossible = false;
      break;
    }
    stableValues.push(value);
  }

  const branches = [];
  if (stablePossible && hasSatisfiableVersion(stableValues)) branches.push(stableValues);

  for (const tuple of intersectPrereleaseTuples(groups)) {
    const values = [];
    let possible = true;
    for (const comparator of flattened) {
      const comparatorTuple = prereleaseTuple(comparator);
      if (!comparatorTuple || comparatorTuple === tuple) {
        values.push(comparator.value);
        continue;
      }
      const value = stableComparatorValue(comparator);
      if (value === null) {
        possible = false;
        break;
      }
      values.push(value);
    }
    if (possible && hasSatisfiableVersion(values, tuple)) branches.push(values);
  }
  return branches;
}

function intersectRanges(ranges, name) {
  if (ranges.length === 1) return ranges[0];
  let combinations = [[]];

  for (const range of ranges) {
    const alternatives = new semver.Range(range).set;
    if (combinations.length * alternatives.length > MAX_RANGE_COMBINATIONS) {
      throw Error('npm dependency ranges are too complex for ' + name);
    }
    combinations = combinations
      .flatMap(current => alternatives.map(alternative => [...current, alternative]))
      .filter(groups => intersectionBranches(groups).length > 0);
    if (!combinations.length) return null;
  }

  const rendered = new Set();
  for (const groups of combinations) {
    for (const values of intersectionBranches(groups)) {
      rendered.add(new semver.Range(values.filter(Boolean).join(' ') || '*').range || '*');
    }
  }
  return [...rendered].join(' || ') || null;
}

export function packageDependencies(records, initial = {}) {
  const constraints = new Map();

  function add(name, range, source) {
    if (typeof name !== 'string' || !name || typeof range !== 'string' || !range.trim() || !semver.validRange(range)) {
      throw Error(`Invalid npm dependency: ${source}`);
    }
    const requested = constraints.get(name) || [];
    const combined = [...requested, range];
    if (intersectRanges(combined, name) === null) {
      throw Error(`Conflicting npm dependency for ${name}: ${combined.join(' and ')}`);
    }
    constraints.set(name, [...new Set(combined)]);
  }

  for (const [name, range] of Object.entries(initial || {})) add(name, range, `${name}@${range}`);
  for (const record of records || []) {
    for (const spec of record.dependencies || []) {
      const parsed = packageSpec(spec);
      if (!parsed) throw Error('Invalid npm dependency: ' + spec);
      add(parsed.name, parsed.version, spec);
    }
  }

  return Object.fromEntries([...constraints].map(([name, ranges]) => [name, intersectRanges(ranges, name)]));
}
