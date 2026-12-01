import test from 'node:test';
import assert from 'node:assert/strict';
import { compareAsset, compareProject } from './migration.js';
import { sourceRecord, sourceRecordAt, sources } from './sources.js';

function savedAsset(source, overrides = {}) {
  const props = Object.fromEntries((source.schema?.fields || []).map(field => [field.key, field.initial]));
  return {
    ...source,
    assetId: 'id-migration-test',
    name: 'Migration test asset',
    props,
    previewStatus: 'installable-link',
    ...overrides
  };
}

test('migration comparison ignores object key order in a registry schema',()=>{
  const source=sourceRecord('TextAnimations/FallingText','JS-TW');
  const props=Object.fromEntries(source.schema.fields.map(field=>[field.key,field.initial]));
  const schema=structuredClone(source.schema);
  schema.fields=schema.fields.map(field=>Object.fromEntries(Object.entries(field).reverse()));
  const snapshot={...source.sourceSnapshot,schema};
  const asset={...source,assetId:'id-falling',name:'Falling',props,schema,sourceSnapshot:snapshot,roles:['heading'],previewStatus:'installable-link'};
  assert.deepEqual(compareProject({schemaVersion:2,componentLibrary:[asset],animationLibrary:[]}),[]);
});

test('every current registry schema survives immutable snapshot creation and validation',()=>{
  let checked=0;
  for(const source of sources)for(const variant of source.variants){
    const record=sourceRecord(source.sourceId,variant);
    assert.ok(record?.sourceSnapshot,'missing source snapshot for '+source.sourceId+'/'+variant);
    assert.ok(sourceRecordAt(source.sourceId,variant,record.sourceSnapshot),'snapshot rejected for '+source.sourceId+'/'+variant);
    if(record.schema?.fields.length){
      const original=record.schema.fields[0].label;
      record.sourceSnapshot.schema.fields[0].label='mutated snapshot';
      assert.equal(record.schema.fields[0].label,original,'schema snapshot aliases registry schema');
    }
    checked++;
  }
  assert.equal(checked,876);
});

test('registry identity, revision, fingerprint, and dependency changes are reported',()=>{
  const source=sourceRecord('Backgrounds/Antigravity');
  const snapshot={
    ...source.sourceSnapshot,
    sourceId:'Backgrounds/Antigravity',
    sourceVariant:'JS-CSS',
    sourceVersion:'e'.repeat(40),
    integrity:'a'.repeat(64),
    registryId:'Antigravity-TS-TW',
    entry:'Antigravity/Legacy.jsx',
    dependencies:['retired-package@^1.2.3'],
    registryDependencies:['Aurora-JS-CSS']
  };
  const changes=compareAsset(savedAsset(source,{sourceSnapshot:snapshot}));
  for(const item of ['组件/变体','sourceVersion','fingerprint','dependencies','registryDependencies'])
    assert.ok(changes.some(change=>change.item.endsWith(item)),'missing '+item+' change');
});

test('full historical props schema differences are reported independent of key order',()=>{
  const source=sourceRecord('TextAnimations/FallingText','JS-TW');
  const historical=structuredClone(source.schema);
  historical.fields[0].label+=' (历史)';
  const snapshot={...source.sourceSnapshot,sourceVersion:'e'.repeat(40),schema:historical};
  const changes=compareAsset(savedAsset(source,{sourceSnapshot:snapshot}));
  const schemaChange=changes.find(change=>change.item.endsWith('props schema'));
  assert.ok(schemaChange);
  assert.deepEqual(schemaChange.from,historical);
  assert.deepEqual(schemaChange.to,source.schema);
});

test('missing historical schema is disclosed without claiming a complete schema diff',()=>{
  const source=sourceRecord('TextAnimations/FallingText','JS-TW');
  const snapshot={...source.sourceSnapshot,sourceVersion:'e'.repeat(40)};
  delete snapshot.schema;
  const changes=compareAsset(savedAsset(source,{sourceSnapshot:snapshot,schema:null}));
  const schemaChange=changes.find(change=>change.item.endsWith('props schema'));
  assert.ok(schemaChange);
  assert.match(schemaChange.from,/旧版本未保存完整 schema/);
  assert.deepEqual(schemaChange.to,source.schema);
});

test('invalid saved props are reported against the current contract',()=>{
  const source=sourceRecord('TextAnimations/FallingText','JS-TW');
  const asset=savedAsset(source,{props:{unrecognizedProp:true}});
  assert.ok(compareAsset(asset).some(change=>change.item.endsWith('参数校验')));
});

test('assets whose source disappeared remain reportable but have no current row',()=>{
  const asset={sourceId:'Removed/OldAsset',sourceVariant:'JS-TW',sourceSnapshot:{sourceId:'Removed/OldAsset',sourceVariant:'JS-TW',registryId:'OldAsset-JS-TW',entry:'OldAsset.jsx'}};
  const changes=compareAsset(asset);
  assert.equal(changes.length,1);
  assert.match(changes[0].to,/不存在/);
});
