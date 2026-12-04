import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_DOCUMENT_JSON_BYTES, utf8ByteLength } from './documentCodec.js';
import { replayJournal, restore } from './model.js';
import { manifest } from './projectManifest.js';

test('a valid registry library remains importable when pretty-printing would exceed the JSON limit', () => {
  const journal = [{ type: 'start', name: '大项目交接', projectType: '作品集' }];
  for (let i = 0; i < 2750; i++) {
    journal.push({
      type: 'saveReferenceAsset',
      id: `id-title-${i}`,
      sourceId: 'TextAnimations/GradientText',
      variant: 'JS-CSS',
      name: `标题 ${i}`,
      roles: ['heading']
    });
  }
  const before = replayJournal(journal);
  const raw = manifest(before, journal);
  assert.ok(utf8ByteLength(raw) < MAX_DOCUMENT_JSON_BYTES);
  assert.ok(utf8ByteLength(JSON.stringify(JSON.parse(raw), null, 2)) > MAX_DOCUMENT_JSON_BYTES);
  const imported = restore(raw, { enforceLibraryLimit: true });
  assert.equal(imported.journal.length, journal.length);
  assert.deepEqual(imported.state, before);
});
