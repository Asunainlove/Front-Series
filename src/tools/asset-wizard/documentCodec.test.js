import { Buffer } from 'node:buffer';
import assert from 'node:assert/strict';
import test from 'node:test';
import { gzipSync } from 'fflate';
import {
  expandJournalDocument,
  JOURNAL_ARCHIVE_ENCODING,
  MAX_EXPANDED_DOCUMENT_BYTES,
  packJournalDocument,
  prepareJournalDocumentAsync
} from './documentCodec.js';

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
  for (const prefix of ['中', '=', 'A=AA']) {
    const data = prefix + packed.journalArchive.data.slice(prefix.length);
    assert.throws(
      () => expandJournalDocument({ ...packed, journalArchive: { ...packed.journalArchive, data } }),
      /压缩包无效/
    );
  }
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

test('compressed journals reject invalid UTF-8 instead of silently replacing bytes', () => {
  const invalidJournalBytes = Uint8Array.from([0x5b, 0x22, 0xff, 0x22, 0x5d]);
  const packed = {
    schemaVersion: 2,
    journalArchive: {
      encoding: JOURNAL_ARCHIVE_ENCODING,
      entryCount: 1,
      data: Buffer.from(gzipSync(invalidJournalBytes)).toString('base64')
    }
  };

  assert.throws(() => expandJournalDocument(packed), /压缩包无效/);
});

test('compressed journals reject concatenated gzip members even when the final trailer matches', () => {
  const journal = [{ type: 'start', name: '单成员', projectType: '作品集' }];
  const journalBytes = new TextEncoder().encode(JSON.stringify(journal));
  const compressed = Buffer.concat([gzipSync(new Uint8Array()), gzipSync(journalBytes)]);
  const packed = {
    schemaVersion: 2,
    journalArchive: {
      encoding: JOURNAL_ARCHIVE_ENCODING,
      entryCount: journal.length,
      data: compressed.toString('base64')
    }
  };

  assert.throws(() => expandJournalDocument(packed), /压缩包无效/);
});

test('compressed journals enforce the expanded-size limit even when gzip size metadata is understated', () => {
  const compressed = Buffer.from(gzipSync(new Uint8Array(MAX_EXPANDED_DOCUMENT_BYTES + 1)));
  compressed.writeUInt32LE(1, compressed.length - 4);
  const packed = {
    schemaVersion: 2,
    journalArchive: {
      encoding: JOURNAL_ARCHIVE_ENCODING,
      entryCount: 0,
      data: compressed.toString('base64')
    }
  };

  assert.throws(() => expandJournalDocument(packed), /压缩包无效/);
});
