import assert from 'node:assert/strict';
import test from 'node:test';
import { createSession, reduceSession } from './workbenchSession.js';
import { initial, MAX_LIBRARY_ASSETS, MAX_REPLAY_ENTRIES, replayJournal, restore } from './model.js';
import { isUndoWindowSafe } from './undoWindow.js';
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
  const action = {
    type: 'saveAsset',
    id: 'id-restored-extra',
    sourceId: 'local/heading',
    name: 'Legacy extra',
    value: 'Kept'
  };
  const state = {
    ...initial(),
    project: { name: 'Legacy', type: '作品集' },
    stage: 1,
    componentAssets: existingAssets
  };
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

test('recent undo windows match full replay through cold start, multiple windows, redo, and a new edit branch', () => {
  const journal = [
    start,
    { type: 'saveAsset', id: 'id-heading', sourceId: 'local/heading', name: '标题', value: '初稿' }
  ];
  for (let index = 0; index < 320; index++) {
    journal.push({ type: 'editAsset', id: 'id-heading', name: '标题', props: { text: `版本 ${index}` } });
  }
  const original = createSession(JSON.stringify({ workspaceId: id, schemaVersion: 2, journal }));
  let current = original;
  for (let index = 0; index < 21; index++) {
    current = reduceSession(current, { type: 'undo' });
    assert.deepEqual(current.state, replayJournal(current.journal));
  }
  for (let index = 0; index < 9; index++) {
    current = reduceSession(current, { type: 'redo' });
    assert.deepEqual(current.state, replayJournal(current.journal));
  }
  const redone = current;
  current = reduceSession(current, { type: 'undo' });
  assert.deepEqual(current.state, replayJournal(current.journal));
  current = reduceSession(current, { type: 'redo' });
  assert.deepEqual(current, redone);
  const branched = reduceSession(current, {
    type: 'editAsset',
    id: 'id-heading',
    name: '标题',
    props: { text: '新分支' }
  });
  assert.deepEqual(branched.state, replayJournal(branched.journal));
  assert.deepEqual(branched.future, []);
  assert.deepEqual(reduceSession(branched, { type: 'undo' }).state, current.state);
  assert.equal(original.state.componentAssets[0].props.text, '版本 319');
});

test('undo window is capped by topology size and abandons its snapshot chain when a page or slot is added', () => {
  const state = initial();
  assert.equal(isUndoWindowSafe({ ...state, componentAssets: Array.from({ length: 256 }, () => ({})) }), true);
  assert.equal(isUndoWindowSafe({ ...state, componentAssets: Array.from({ length: 257 }, () => ({})) }), false);
  assert.equal(
    isUndoWindowSafe({ ...state, componentAssets: [{ assetId: 'small', props: { text: 'x'.repeat(100_000) } }] }),
    true
  );
  assert.equal(
    isUndoWindowSafe({ ...state, componentAssets: [{ assetId: 'large', props: { text: 'x'.repeat(300_000) } }] }),
    false
  );
  assert.equal(
    isUndoWindowSafe({ ...state, pages: [{ id: 'page', slots: Array.from({ length: 257 }, () => ({})) }] }),
    false
  );
  assert.equal(
    isUndoWindowSafe({
      ...state,
      bindings: {
        'id-slot': {
          plans: Array.from({ length: 257 }, (_, index) => ({
            bindingPlanId: 'plan-' + index,
            animationAssetIds: []
          }))
        }
      }
    }),
    false
  );

  const journal = [
    start,
    { type: 'continue', skip: true },
    { type: 'continue', skip: true },
    { type: 'addPage', id: 'id-page', name: '首页' },
    ...Array.from({ length: 280 }, (_, index) => ({ type: 'renamePage', pageId: 'id-page', name: `首页 ${index}` }))
  ];
  let current = createSession(JSON.stringify({ workspaceId: id, schemaVersion: 2, journal }));
  current = reduceSession(current, { type: 'undo' });
  assert.deepEqual(current.state, replayJournal(current.journal));
  current = reduceSession(current, { type: 'addSlot', pageId: 'id-page', id: 'id-slot', role: 'heading' });
  assert.deepEqual(current.state, replayJournal(current.journal));
  const undone = reduceSession(current, { type: 'undo' });
  assert.deepEqual(undone.state, replayJournal(undone.journal));
  assert.equal(undone.state.pages[0].slots.length, 0);
  assert.deepEqual(reduceSession(undone, { type: 'redo' }), current);
});

test('large asset libraries stay out of the bounded undo window', () => {
  const journal = [
    start,
    ...Array.from({ length: 257 }, (_, index) => ({
      type: 'saveAsset',
      id: `id-heading-${index}`,
      sourceId: 'local/heading',
      name: `标题 ${index}`,
      value: `内容 ${index}`
    }))
  ];
  assert.equal(replayJournal(journal).componentAssets.length, 257);
  assert.equal(isUndoWindowSafe(replayJournal(journal)), false);
});
