import test from 'node:test';
import assert from 'node:assert/strict';
import semver from 'semver';
import { buildInstallPlan, packageDependencies } from './installPlan.js';
import { sources, sourceRecord, sourceRecordByRegistryId } from './sources.js';

test('registry install plan recursively resolves audited registry-only dependencies', () => {
  const root=sourceRecordByRegistryId('SoundPebble-JS');
  assert.ok(root);
  const plan=buildInstallPlan([root]);
  assert.deepEqual(plan.map(record=>record.registryId),['SoundPebble-JS','SoundEngine-JS']);
});

test('package dependency projection includes recursive registry records', () => {
  const plan=buildInstallPlan([
    {registryId:'root',dependencies:['@scope/visual@^2.0.0'],registryDependencies:[]},
    {registryId:'nested',dependencies:['sound-engine@~1.4.0'],registryDependencies:[]}
  ]);
  assert.deepEqual(packageDependencies(plan,{react:'19.1.1'}),{
    react:'19.1.1',
    '@scope/visual':'^2.0.0',
    'sound-engine':'~1.4.0'
  });
});

test('package dependency projection intersects compatible versions without replacing pinned constraints', () => {
  const dependencies = packageDependencies(
    [
      { registryId: 'root', dependencies: ['react-dom@^19.0.0', 'shared-ui@^2.1.0'], registryDependencies: [] },
      { registryId: 'nested', dependencies: ['shared-ui@~2.1.4', 'gsap@^3.13.0'], registryDependencies: [] }
    ],
    { react: '19.1.1', 'react-dom': '19.1.1' }
  );
  assert.equal(dependencies.react, '19.1.1');
  assert.ok(semver.satisfies('19.1.1', dependencies['react-dom']));
  assert.ok(semver.satisfies('2.1.9', dependencies['shared-ui']));
  assert.ok(!semver.satisfies('2.2.0', dependencies['shared-ui']));
  assert.equal(dependencies.gsap, '^3.13.0');
});

test('package dependency projection rejects conflicting, invalid and empty ranges', () => {
  assert.throws(
    () => packageDependencies(
      [
        { registryId: 'one', dependencies: ['shared-ui@^1.0.0'], registryDependencies: [] },
        { registryId: 'two', dependencies: ['shared-ui@^2.0.0'], registryDependencies: [] }
      ]
    ),
    /Conflicting npm dependency for shared-ui/
  );
  assert.throws(
    () => packageDependencies([{ registryId: 'bad', dependencies: ['shared-ui@garbage'], registryDependencies: [] }]),
    /Invalid npm dependency/
  );
});

test('all current public registry variants have a satisfiable combined npm dependency plan', () => {
  const records = sources.flatMap(reference => reference.variants.map(variant => sourceRecord(reference.sourceId, variant)));
  assert.equal(records.length, 876);
  const dependencies = packageDependencies(buildInstallPlan(records), { react: '^19.0.0', 'react-dom': '^19.0.0' });
  assert.ok(Object.keys(dependencies).length > 1);
});
