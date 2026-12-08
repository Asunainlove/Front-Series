import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import test from 'node:test';
import { largeHeadingJournal } from '../../../scripts/fixtures/largeHeadingJournal.mjs';
import { prepareCloudProject, prepareEditorProject } from './account/project.js';
import { exportPackage } from './archive.js';
import { readPackage } from './archiveReader.js';
import {
  MAX_DOCUMENT_JSON_BYTES,
  MAX_EXPANDED_DOCUMENT_BYTES,
  prepareJournalDocument,
  utf8ByteLength
} from './documentCodec.js';
import { migrateDocument } from './migration.js';
import { replayJournal, restore } from './model.js';
import { createDraftWriter } from './persistence.js';
import { manifest } from './projectManifest.js';

const journal = largeHeadingJournal();
const document = { workspaceId: 'wb-large-history', schemaVersion: 2, journal };

function assertHistory(restored) {
  assert.deepEqual(restored.journal, journal);
  assert.equal(restored.state.componentAssets[0].name, journal.at(-1).name);
  assert.equal(restored.state.componentAssets[0].props.text, journal.at(-1).props.text);
}

function storage() {
  const snapshots = {};
  const writer = createDraftWriter(
    raw => {
      snapshots.current = raw;
    },
    async (_, saved) => {
      snapshots.archive = saved;
    }
  );
  return { writer, snapshots };
}

test('a large editable journal survives JSON, ZIP, and both autosave stores without raising the file limit', async () => {
  const raw = JSON.stringify(document);
  assert.ok(raw.length < MAX_DOCUMENT_JSON_BYTES && utf8ByteLength(raw) > MAX_DOCUMENT_JSON_BYTES);
  assert.throws(() => restore(raw), /文件过大/);
  const state = replayJournal(journal);
  const saved = manifest(state, journal);
  assert.ok(utf8ByteLength(saved) <= MAX_DOCUMENT_JSON_BYTES);
  assert.equal(JSON.parse(saved).journalArchive.entryCount, 26_002);
  assertHistory(restore(saved));
  assertHistory(await readPackage(exportPackage(state, journal)));

  const { writer, snapshots } = storage();
  const result = await writer.saveAsync(document);
  assert.equal(result.current, true);
  await result.archived;
  assertHistory(restore(snapshots.current));
  assertHistory(restore(JSON.stringify(snapshots.archive)));
});

test('migration accepts the bounded wire representation of a large v1 journal and preserves every edit', () => {
  const { document: packed } = prepareJournalDocument({ ...document, schemaVersion: 1 });
  const migrated = migrateDocument(packed);
  assert.equal(migrated.state.schemaVersion, 2);
  assertHistory(migrated);
  assert.throws(() => migrateDocument(document), /文件过大/);
});

test('only the editor can supply a large plain journal; cloud records must fit on the wire and match their summaries', () => {
  const project = { id: document.workspaceId, stage: 1, name: journal[0].name, document };
  assertHistory(prepareEditorProject(project).restored);
  assert.throws(() => prepareCloudProject(project), /文件过大/);
  const { document: packed } = prepareJournalDocument(document);
  assertHistory(prepareCloudProject({ ...project, document: packed }).restored);
  assert.throws(() => prepareEditorProject({ ...project, stage: 4 }), /摘要/);
});

// Reproducible, poorly compressible data; no fixture blobs in the checkout.
function denseText(bytes) {
  const values = new Uint32Array(Math.ceil(bytes / 4));
  let word = 0x75192b8d;
  for (let i = 0; i < values.length; i++) {
    word ^= word << 13;
    word ^= word >>> 17;
    word ^= word << 5;
    values[i] = word;
  }
  return Buffer.from(values.buffer, 0, bytes).toString('base64');
}

test('a valid multi-megabyte archive written by the codec can be read back', () => {
  const entries = [{ notes: denseText(2_500_000), label: 'x'.repeat(1_000_000) }];
  const { serialized, document: packed } = prepareJournalDocument({ schemaVersion: 2, journal: entries });
  assert.ok(packed.journalArchive.data.length > 3_000_000);
  assert.equal(prepareJournalDocument(JSON.parse(serialized)).serialized, serialized);
});

test('unsavable envelopes, metadata and expanded histories leave both durable snapshots untouched', async () => {
  const { writer, snapshots } = storage();
  const prior = { ...document, journal: [] };
  await writer.save(prior).archived;
  const before = { ...snapshots };
  for (const invalid of [
    { ...prior, journal: [{ notes: denseText(12_200_000) }] },
    { ...prior, info: '大'.repeat(Math.ceil(MAX_DOCUMENT_JSON_BYTES / 3)) },
    { ...document, info: 'x'.repeat(MAX_DOCUMENT_JSON_BYTES - 512) },
    { ...prior, journal: [{ notes: '大'.repeat(Math.ceil(MAX_EXPANDED_DOCUMENT_BYTES / 3)) }] }
  ]) {
    assert.throws(() => writer.save(invalid), /安全上限/);
    await assert.rejects(writer.saveAsync(invalid), /安全上限/);
    assert.deepEqual(snapshots, before);
  }
});
