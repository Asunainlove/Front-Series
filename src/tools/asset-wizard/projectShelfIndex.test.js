import assert from 'node:assert/strict';
import test from 'node:test';
import { filterProjects, indexProjects } from './projectShelfIndex.js';
import { STAGES } from './workbenchConstants.js';

const rows = Object.freeze(
  [
    { id: 'alpha', name: 'Alpha Design', projectType: '作品集', stage: 1, updatedAt: 8 },
    { id: 'done', name: 'ALPHA handoff', projectType: '订阅产品', stage: STAGES.length - 1, updatedAt: 12 },
    { id: 'beta', name: 'Beta', projectType: '作品集', stage: 0, updatedAt: 8 },
    { id: 'trash', name: 'Alpha old', projectType: '作品集', stage: 0, updatedAt: 20, deletedAt: 21 }
  ].map(Object.freeze)
);
const ids = entries => entries.map(({ project }) => project.id);

test('index keeps stable recency order, excludes soft deletes and shares draft entries with projects', () => {
  const shelf = indexProjects(rows);
  assert.deepEqual(ids(shelf.projects), ['done', 'alpha', 'beta']);
  assert.deepEqual(ids(shelf.drafts), ['alpha', 'beta']);
  assert.deepEqual(ids(shelf.trash), ['trash']);
  assert.equal(shelf.drafts[0], shelf.projects[1]);
  assert.equal(shelf.drafts[0].project, rows[0]);
});

test('search intersects normalized terms across name and type without reordering or mixing sections', () => {
  const shelf = indexProjects(rows);
  assert.deepEqual(ids(filterProjects(shelf.projects, ' ALPha \t 作品集 ')), ['alpha']);
  assert.deepEqual(ids(filterProjects(shelf.projects, 'Alpha')), ['done', 'alpha']);
  assert.deepEqual(ids(filterProjects(shelf.trash, 'alpha')), ['trash']);
  assert.deepEqual(filterProjects(shelf.drafts, 'handoff'), []);
  assert.equal(filterProjects(shelf.projects, ' \t\u3000'), shelf.projects);
  assert.deepEqual(filterProjects(shelf.examples, '作品集'), []);
});
