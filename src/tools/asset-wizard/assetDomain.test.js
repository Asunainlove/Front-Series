import assert from 'node:assert/strict';
import test from 'node:test';
import { compatible, LOCAL, normalizeAssetRecord, ROLES } from './assetDomain.js';
import { sourceRecord } from './sources.js';

test('asset domain rejects malformed explicit roles instead of widening them to every role', () => {
  const sourceId = 'Animations/ElectricBorder';
  const source = sourceRecord(sourceId, 'JS-CSS');
  const normalize = requestedRoles =>
    normalizeAssetRecord({
      kind: 'animation',
      sourceId,
      variant: 'JS-CSS',
      sourceVersion: source.sourceVersion,
      integrity: source.integrity,
      snapshot: source.sourceSnapshot,
      requestedRoles
    });

  assert.equal(normalize(['not-a-role']), null);
  assert.equal(normalize(['heading', 'not-a-role']), null);
  assert.equal(normalize('heading'), null);
  assert.deepEqual(normalize([]).roles, Object.keys(ROLES));
});

test('asset domain normalizes native primitives with fixed identity and bounded values', () => {
  const heading = normalizeAssetRecord({ kind: 'component', sourceId: 'local/heading', value: '  标题  ' });
  assert.deepEqual(heading, {
    sourceId: 'local/heading',
    sourceVariant: 'workbench-native',
    sourceVersion: 1,
    licenseStatus: 'local-original',
    previewStatus: 'adapter-ready',
    props: { text: '标题' }
  });
  assert.equal(compatible(heading, 'heading', 'component'), true);
  assert.equal(compatible(heading, 'search', 'component'), false);
  assert.equal(
    normalizeAssetRecord({ kind: 'component', sourceId: 'local/heading', input: { text: '标题', extra: true } }),
    null
  );
  assert.equal(normalizeAssetRecord({ kind: 'animation', sourceId: 'local/fade', value: 99 }), null);
  assert.equal(ROLES.heading, '标题');
  assert.equal(LOCAL['local/fade'].kind, 'animation');
});

test('asset domain pins registry identity and requested semantic roles', () => {
  const sourceId = 'TextAnimations/AsciiText';
  const source = sourceRecord(sourceId, 'JS-CSS');
  const asset = normalizeAssetRecord({
    kind: 'component',
    sourceId,
    variant: 'JS-CSS',
    sourceVersion: source.sourceVersion,
    integrity: source.integrity,
    snapshot: source.sourceSnapshot,
    requestedRoles: ['heading']
  });

  assert.ok(asset);
  assert.deepEqual(asset.roles, ['heading']);
  assert.equal(asset.distributionStatus, 'registry-link');
  assert.equal(compatible(asset, 'heading', 'component'), true);
  assert.equal(compatible(asset, 'card', 'component'), false);
  assert.equal(
    normalizeAssetRecord({
      kind: 'component',
      sourceId,
      variant: 'JS-CSS',
      sourceVersion: source.sourceVersion,
      integrity: 'tampered-integrity',
      snapshot: source.sourceSnapshot,
      requestedRoles: ['heading']
    }),
    null
  );
});
