import assert from 'node:assert/strict';
import test from 'node:test';
import { createSession, reduceSession } from './workbenchSession.js';
import { initial } from './model.js';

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
