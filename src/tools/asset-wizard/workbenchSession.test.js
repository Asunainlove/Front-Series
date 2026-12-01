import assert from 'node:assert/strict';
import test from 'node:test';
import { createSession, reduceSession } from './workbenchSession.js';
import { initial, restore } from './model.js';
import { manifest } from './delivery.js';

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
  assert.deepEqual(replacement, { state: initial(), journal: [], workspaceId: 'wb-new', future: [], recovery: null });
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
