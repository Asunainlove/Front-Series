import test from 'node:test';
import assert from 'node:assert/strict';
import semver from 'semver';
import { buildInstallPlan, packageDependencies, sourceRecordByRegistryId } from './installPlan.js';
import { sources, sourceRecord } from './sources.js';

test('registry install plan recursively resolves audited registry-only dependencies', () => {
  const root = sourceRecordByRegistryId('SoundPebble-JS');
  assert.ok(root);
  const plan = buildInstallPlan([root]);
  assert.deepEqual(
    plan.map(record => record.registryId),
    ['SoundPebble-JS', 'SoundEngine-JS']
  );
});

test('package dependency projection includes recursive registry records', () => {
  const plan = buildInstallPlan([
    { registryId: 'root', dependencies: ['@scope/visual@^2.0.0'], registryDependencies: [] },
    { registryId: 'nested', dependencies: ['sound-engine@~1.4.0'], registryDependencies: [] }
  ]);
  assert.deepEqual(packageDependencies(plan, { react: '19.1.1' }), {
    react: '19.1.1',
    '@scope/visual': '^2.0.0',
    'sound-engine': '~1.4.0'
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

test('package dependency projection preserves OR precedence and rejects empty multi-range intersections', () => {
  const compatible = packageDependencies([
    { registryId: 'one', dependencies: ['shared-ui@^1.0.0 || ^3.0.0'], registryDependencies: [] },
    { registryId: 'two', dependencies: ['shared-ui@^2.0.0 || ^3.0.0'], registryDependencies: [] }
  ]);
  assert.equal(semver.satisfies('3.5.0', compatible['shared-ui']), true);
  assert.equal(semver.satisfies('1.5.0', compatible['shared-ui']), false);
  assert.equal(semver.satisfies('2.5.0', compatible['shared-ui']), false);

  assert.throws(
    () =>
      packageDependencies([
        { registryId: 'one', dependencies: ['shared-ui@^1.0.0 || ^3.0.0'], registryDependencies: [] },
        { registryId: 'two', dependencies: ['shared-ui@^2.0.0 || ^3.0.0'], registryDependencies: [] },
        { registryId: 'three', dependencies: ['shared-ui@^1.0.0 || ^2.0.0'], registryDependencies: [] }
      ]),
    /Conflicting npm dependency for shared-ui/
  );
});

test('package dependency projection rejects conflicting, invalid and empty ranges', () => {
  assert.throws(
    () =>
      packageDependencies([
        { registryId: 'one', dependencies: ['shared-ui@^1.0.0'], registryDependencies: [] },
        { registryId: 'two', dependencies: ['shared-ui@^2.0.0'], registryDependencies: [] }
      ]),
    /Conflicting npm dependency for shared-ui/
  );
  assert.throws(
    () =>
      packageDependencies([
        { registryId: 'one', dependencies: ['shared-ui@>1.0.0'], registryDependencies: [] },
        { registryId: 'two', dependencies: ['shared-ui@<1.0.1'], registryDependencies: [] }
      ]),
    /Conflicting npm dependency for shared-ui/
  );
  assert.throws(
    () => packageDependencies([{ registryId: 'bad', dependencies: ['shared-ui@garbage'], registryDependencies: [] }]),
    /Invalid npm dependency/
  );
  assert.throws(() => packageDependencies([], { react: '' }), /Invalid npm dependency/);
  assert.throws(() => packageDependencies([], { react: 19 }), /Invalid npm dependency/);
});

test('all current public registry variants have a satisfiable combined npm dependency plan', () => {
  const records = sources.flatMap(reference =>
    reference.variants.map(variant => sourceRecord(reference.sourceId, variant))
  );
  assert.equal(records.length, 876);
  const dependencies = packageDependencies(buildInstallPlan(records), { react: '^19.0.0', 'react-dom': '^19.0.0' });
  assert.ok(Object.keys(dependencies).length > 1);
});

test('package dependency projection keeps wildcard, upper-only, and hyphen intersections valid', () => {
  const wildcard = packageDependencies([
    { registryId: 'one', dependencies: ['probe@*'], registryDependencies: [] },
    { registryId: 'two', dependencies: ['probe@^1.2.0'], registryDependencies: [] }
  ]);
  assert.ok(semver.validRange(wildcard.probe));
  assert.equal(semver.satisfies('1.2.0', wildcard.probe), true);
  assert.equal(semver.satisfies('2.0.0', wildcard.probe), false);

  const openEnded = packageDependencies([
    { registryId: 'one', dependencies: ['probe@*'], registryDependencies: [] },
    { registryId: 'two', dependencies: ['probe@<2.0.0'], registryDependencies: [] }
  ]);
  assert.ok(semver.validRange(openEnded.probe));
  assert.equal(semver.satisfies('1.9.9', openEnded.probe), true);
  assert.equal(semver.satisfies('2.0.0', openEnded.probe), false);

  const hyphen = packageDependencies([
    { registryId: 'one', dependencies: ['probe@1.2.4 - 2.0.0'], registryDependencies: [] },
    { registryId: 'two', dependencies: ['probe@^1.0.0'], registryDependencies: [] }
  ]);
  assert.ok(semver.validRange(hyphen.probe));
  assert.equal(semver.satisfies('1.2.4', hyphen.probe), true);
  assert.equal(semver.satisfies('1.9.9', hyphen.probe), true);
  assert.equal(semver.satisfies('2.0.0', hyphen.probe), false);
});

test('package dependency intersections preserve npm prerelease admission per input range', () => {
  const stableOnly = packageDependencies([
    { registryId: 'wildcard', dependencies: ['probe@*'], registryDependencies: [] },
    { registryId: 'prerelease-caret', dependencies: ['probe@^1.2.3-beta.1'], registryDependencies: [] }
  ]);
  assert.equal(semver.satisfies('1.2.3', stableOnly.probe), true);
  assert.equal(semver.satisfies('1.2.3-beta.1', stableOnly.probe), false);

  const prereleaseOnly = packageDependencies([
    { registryId: 'lower', dependencies: ['probe@^1.2.3-beta.1'], registryDependencies: [] },
    { registryId: 'upper', dependencies: ['probe@>=1.2.3-beta.2 <1.2.3'], registryDependencies: [] }
  ]);
  assert.equal(semver.satisfies('1.2.3-beta.1', prereleaseOnly.probe), false);
  assert.equal(semver.satisfies('1.2.3-beta.2', prereleaseOnly.probe), true);
  assert.equal(semver.satisfies('1.2.3-rc.1', prereleaseOnly.probe), true);
  assert.equal(semver.satisfies('1.2.3', prereleaseOnly.probe), false);

  assert.throws(
    () =>
      packageDependencies([
        { registryId: 'wildcard', dependencies: ['probe@*'], registryDependencies: [] },
        { registryId: 'pre-only', dependencies: ['probe@>=1.2.3-beta.1 <1.2.3'], registryDependencies: [] }
      ]),
    /Conflicting npm dependency for probe/
  );

  assert.throws(
    () =>
      packageDependencies([
        { registryId: 'x-range', dependencies: ['probe@1.x'], registryDependencies: [] },
        { registryId: 'or-range', dependencies: ['probe@1.2.3-beta.1 || 2.0.0'], registryDependencies: [] }
      ]),
    /Conflicting npm dependency for probe/
  );
});

test('seeded npm range intersections preserve candidate-version membership', () => {
  const ranges = [
    '*',
    '^0.0.1',
    '^0.2.3',
    '~0.2.3',
    '1.x',
    '1.2.x',
    '>=1.2.3',
    '>1.2.3',
    '<=1.2.3',
    '<1.2.3',
    '>=1.2.3 <2.0.0',
    '>1.2.3 <1.2.5',
    '1.2.3',
    '1.2.4 - 2.0.0',
    '^1.2.3 || ^3.0.0',
    '<1.0.0 || >=2.0.0',
    '>=1.2.3-beta.1 <1.2.3',
    '^1.2.3-beta.1',
    '1.2.3-beta.1 || 2.0.0'
  ];
  const versions = [
    '0.0.0',
    '0.0.1',
    '0.2.3',
    '0.2.4',
    '1.0.0',
    '1.2.0',
    '1.2.3',
    '1.2.4',
    '1.2.9',
    '1.9.9',
    '2.0.0',
    '2.0.1',
    '3.0.0',
    '4.5.6',
    '1.2.3-alpha.1',
    '1.2.3-beta.1',
    '1.2.3-beta.2',
    '1.2.3-rc.1',
    '2.0.0-beta.1'
  ];
  let seed = 0x51a7e;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };

  for (let sample = 0; sample < 256; sample += 1) {
    const constraints = Array.from(
      { length: 2 + Math.floor(random() * 3) },
      () => ranges[Math.floor(random() * ranges.length)]
    );
    let combined;
    try {
      combined = packageDependencies(
        constraints.map((range, index) => ({
          registryId: `seeded-${sample}-${index}`,
          dependencies: [`probe@${range}`],
          registryDependencies: []
        }))
      ).probe;
    } catch (error) {
      const knownOverlap = versions.some(version => constraints.every(range => semver.satisfies(version, range)));
      assert.equal(knownOverlap, false, `rejected ranges have a known overlapping version: ${constraints.join(' & ')}`);
      continue;
    }

    assert.ok(semver.validRange(combined), `invalid projected range: ${combined}`);
    for (const version of versions) {
      assert.equal(
        semver.satisfies(version, combined),
        constraints.every(range => semver.satisfies(version, range)),
        `${version} membership differs for ${constraints.join(' & ')} => ${combined}`
      );
    }
  }
});
