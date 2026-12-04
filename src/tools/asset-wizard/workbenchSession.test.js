import assert from 'node:assert/strict';
import test from 'node:test';
import { createSession, reduceSession } from './workbenchSession.js';
import { initial, MAX_LIBRARY_ASSETS, MAX_REPLAY_ENTRIES, restore } from './model.js';
import { manifest } from './projectManifest.js';

const id = 'wb-01234567-89ab-cdef-0123-456789abcdef';
const start = { type: 'start', name: 'Gallery', projectType: '作品集' };

test('replay, undo, redo and replacement keep workspace and schema boundaries', () => {
  const loaded = createSession(JSON.stringify({ workspaceId: id, schemaVersion: 1, journal: [start] }));
  const undone = reduceSession(loaded, { type: 'undo' });
  assert.equal(undone.workspaceId, id);
  assert.deepEqual(undone.state, initial(1));
  assert.deepEqual(reduceSession(undone, { type: 'redo' }), loaded);
  const changed = reduceSession(undone, { ...start, name: 'Another' });
  assert.deepEqual(changed.future, []);
  assert.equal(changed.state.schemaVersion, 1);
  const replacement = reduceSession(undone, {
    type: 'replace',
    workspaceId: 'wb-new',
    data: { state: initial(), journal: [] }
  });
  assert.deepEqual(replacement, {
    state: initial(),
    journal: [],
    workspaceId: 'wb-new',
    future: [],
    recovery: null,
    historyLimitReached: false
  });
});

test('undo replays large multi-page histories without mutating the current session', () => {
  const pageCount = 5_000;
  const journal = [
    start,
    { type: 'continue', skip: true },
    { type: 'continue', skip: true },
    ...Array.from({ length: pageCount }, (_, index) => ({
      type: 'addPage',
      id: `id-page-${index}`,
      name: `Page ${index}`
    }))
  ];
  const original = createSession(JSON.stringify({ workspaceId: id, schemaVersion: 2, journal }));
  const undone = reduceSession(original, { type: 'undo' });

  assert.equal(original.state.pages.length, pageCount);
  assert.equal(undone.state.pages.length, pageCount - 1);
  assert.equal(undone.state.pages.at(-1).id, `id-page-${pageCount - 2}`);
  assert.equal(undone.journal.length, journal.length - 1);
  assert.deepEqual(reduceSession(undone, { type: 'redo' }), original);
});

test('redo replays an existing asset save even when a legacy workspace is over the current library limit', () => {
  const existingAssets = Array.from({ length: MAX_LIBRARY_ASSETS }, (_, index) => ({
    assetId: `id-existing-${index}`,
    sourceId: 'local/heading',
    sourceVariant: 'workbench-native',
    sourceVersion: 1,
    licenseStatus: 'local-original',
    previewStatus: 'adapter-ready',
    props: { text: `Heading ${index}` },
    name: `Heading ${index}`
  }));
  const action = { type: 'saveAsset', id: 'id-restored-extra', sourceId: 'local/heading', name: 'Legacy extra', value: 'Kept' };
  const state = { ...initial(), project: { name: 'Legacy', type: '作品集' }, stage: 1, componentAssets: existingAssets };
  const session = {
    state,
    journal: [start],
    future: [action],
    recovery: null,
    workspaceId: id,
    historyLimitReached: false
  };

  const redone = reduceSession(session, { type: 'redo' });
  assert.equal(redone.state.componentAssets.length, MAX_LIBRARY_ASSETS + 1);
  assert.equal(redone.state.componentAssets.at(-1).props.text, 'Kept');
  assert.deepEqual(redone.journal, [start, action]);
});

test('unreadable and empty stored documents stay available for recovery, unlike missing storage', () => {
  for (const raw of ['', '{bad json', '{"schemaVersion":99,"journal":[]}']) {
    const failed = createSession(raw, () => id);
    assert.equal(failed.recovery, raw);
    assert.deepEqual(failed.state, initial());
  }
  const fresh = createSession(null, () => id);
  assert.equal(fresh.recovery, null);
  assert.equal(reduceSession(fresh, { type: 'visit', stage: 4 }), fresh);
});

test('journal limit remains exportable and blocks edits until an undo frees space', () => {
  const journal = [
    start,
    ...Array.from({ length: MAX_REPLAY_ENTRIES - 1 }, (_, index) => ({ type: 'visit', stage: index % 2 }))
  ];
  const full = createSession(JSON.stringify({ workspaceId: id, schemaVersion: 2, journal }));
  assert.equal(full.journal.length, MAX_REPLAY_ENTRIES);
  assert.equal(full.historyLimitReached, true);
  assert.equal(JSON.parse(manifest(full.state, full.journal)).journalArchive.entryCount, MAX_REPLAY_ENTRIES);

  const blocked = reduceSession(full, { type: 'visit', stage: 0 });
  assert.equal(blocked, full);
  assert.equal(blocked.state, full.state);
  assert.equal(blocked.journal, full.journal);

  const undone = reduceSession(full, { type: 'undo' });
  assert.equal(undone.journal.length, MAX_REPLAY_ENTRIES - 1);
  assert.equal(undone.historyLimitReached, false);
  const continued = reduceSession(undone, { type: 'visit', stage: 0 });
  assert.equal(continued.journal.length, MAX_REPLAY_ENTRIES);
  assert.equal(continued.state.stage, 0);
  assert.equal(continued.historyLimitReached, true);
});

test('valid edits continue beyond the former journal limit and keep full undo and export history', () => {
  const journal = [
    start,
    { type: 'saveAsset', id: 'id-heading', name: '标题', sourceId: 'local/heading', value: '初稿' }
  ];
  for (let index = 0; index < 11_999; index++) {
    journal.push({ type: 'editAsset', id: 'id-heading', name: '标题', props: { text: `编辑 ${index}` } });
  }
  const original = createSession(JSON.stringify({ workspaceId: id, schemaVersion: 2, journal }));
  assert.equal(original.journal.length, 12_001);
  const lastSavedJournal = original.journal;
  let edited = original;
  for (let index = 0; index < 20; index++) {
    edited = reduceSession(edited, {
      type: 'editAsset',
      id: 'id-heading',
      name: '标题',
      props: { text: `边界后 ${index}` }
    });
  }

  assert.equal(edited.journal.length, 12_021);
  assert.equal(edited.state.componentAssets[0].props.text, '边界后 19');
  assert.equal(original.journal, lastSavedJournal);
  assert.equal(original.state.componentAssets[0].props.text, '编辑 11998');
  assert.equal(reduceSession(edited, { type: 'undo' }).state.componentAssets[0].props.text, '边界后 18');
  assert.deepEqual(reduceSession(reduceSession(edited, { type: 'undo' }), { type: 'redo' }), edited);

  const exported = manifest(edited.state, edited.journal);
  assert.equal(JSON.parse(exported).journalArchive.entryCount, edited.journal.length);
  const recovered = restore(exported);
  assert.deepEqual(recovered, { state: edited.state, journal: edited.journal });
});
