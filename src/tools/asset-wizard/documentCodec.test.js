import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import test from 'node:test';
import { expandJournalDocument, packJournalDocument, prepareJournalDocumentAsync } from './documentCodec.js';

test('large journals round-trip losslessly in a bounded gzip envelope', async () => {
  const journal = Array.from({ length: 12_001 }, (_, index) => ({
    type: 'editAsset',
    id: 'id-title',
    value: `标题 ${index}`
  }));
  const source = { schemaVersion: 2, workspaceId: 'wb-test', journal, project: { name: '测试项目' } };
  const packed = packJournalDocument(source);

  assert.equal(packed.journal, undefined);
  assert.equal(packed.journalArchive.entryCount, journal.length);
  assert.ok(JSON.stringify(packed).length < JSON.stringify(source).length);
  assert.deepEqual(expandJournalDocument(packed), source);
  const repacked = await prepareJournalDocumentAsync(packed);
  assert.deepEqual(expandJournalDocument(repacked.document), source);
});

test('compressed journals reject conflicting, malformed, and inflated-count metadata', () => {
  const packed = packJournalDocument({
    schemaVersion: 2,
    journal: Array.from({ length: 12_001 }, (_, index) => ({ type: 'start', name: `A${index}`, projectType: '作品集' }))
  });
  assert.throws(() => expandJournalDocument({ ...packed, journal: [] }), /压缩包无效/);
  assert.throws(
    () => expandJournalDocument({ ...packed, journalArchive: { ...packed.journalArchive, entryCount: 2 } }),
    /压缩包无效/
  );
  assert.throws(
    () => expandJournalDocument({ ...packed, journalArchive: { ...packed.journalArchive, data: 'not-gzip' } }),
    /压缩包无效/
  );
  const corrupted = Buffer.from(packed.journalArchive.data, 'base64');
  corrupted[corrupted.length - 8] ^= 1;
  assert.throws(
    () =>
      expandJournalDocument({
        ...packed,
        journalArchive: { ...packed.journalArchive, data: corrupted.toString('base64') }
      }),
    /压缩包无效/
  );
});
