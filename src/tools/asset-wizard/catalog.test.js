import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogStats, makeRegistryAsset, references } from './catalog.js';

test('complete public React Bits catalog is available to the workbench',()=>{
  assert.equal(catalogStats.total,219);
  assert.equal(catalogStats.components,182);
  assert.equal(catalogStats.animations,37);
  assert.equal(references.filter(reference=>reference.kind==='component').length,182);
  assert.equal(references.filter(reference=>reference.kind==='animation').length,37);
  assert.ok(references.every(reference=>reference.registryId && reference.entry));
  assert.ok(references.every(reference=>makeRegistryAsset(reference.sourceId,'JS-CSS',{})));
});
