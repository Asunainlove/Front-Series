import semver from 'semver';
import { sourceRecordByRegistryId } from './sources.js';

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

export function packageDependencies(records, initial = {}) {
  const constraints = new Map();

  function add(name, range, source) {
    if (typeof name !== 'string' || !name || !semver.validRange(range)) {
      throw Error(`Invalid npm dependency: ${source}`);
    }
    const requested = constraints.get(name) || [];
    const combined = [...requested, range];
    const intersection = combined.join(' ');
    if (!semver.validRange(intersection) || combined.some(candidate => !semver.intersects(intersection, candidate))) {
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

  return Object.fromEntries([...constraints].map(([name, ranges]) => [name, ranges.join(' ')]));
}
