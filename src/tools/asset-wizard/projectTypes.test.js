import test from 'node:test';
import assert from 'node:assert/strict';
import { assemblyExamples } from './studioExample.js';
import { PROJECT_TYPE_OPTIONS, projectTypeOptions } from './projectTypes.js';

const labels = PROJECT_TYPE_OPTIONS.map(([value]) => value);

test('every assembly example uses a project type available during project setup', () => {
  const uncovered = [...new Set(assemblyExamples.map(example => example.projectType))].filter(type => !labels.includes(type));
  assert.deepEqual(uncovered, []);
});

test('project type options stay unique and preserve a legacy custom type', () => {
  assert.equal(new Set(labels).size, labels.length);
  const options = projectTypeOptions('旧版品牌项目');
  assert.deepEqual(options.at(-1).slice(0, 2), ['旧版品牌项目', '沿用项目已保存的类型']);
  assert.equal(options.filter(([value]) => value === '旧版品牌项目').length, 1);
  assert.equal(projectTypeOptions('教育科技'), PROJECT_TYPE_OPTIONS);
});
