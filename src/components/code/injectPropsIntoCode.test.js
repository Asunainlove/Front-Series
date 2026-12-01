/* eslint-env node */
import assert from 'node:assert/strict';
import test from 'node:test';
import { injectPropsIntoCode } from './injectPropsIntoCode.js';

test('updates changed JSX props while preserving untouched source', () => {
  const source = ['<Button', '  label="Default"', '  count={1}', '  enabled={false}', '/>'].join('\n');
  const result = injectPropsIntoCode(
    source,
    { label: 'Updated', count: 2, enabled: true },
    { label: 'Default', count: 1, enabled: false },
    'Button'
  );

  assert.equal(result, ['<Button', '  label="Updated"', '  count={2}', '  enabled', '/>'].join('\n'));
});

test('leaves source unchanged when values are defaults or demo-only props', () => {
  const source = '<Button />';
  assert.equal(injectPropsIntoCode(source, { label: 'same' }, { label: 'same' }, 'Button'), source);
  assert.equal(injectPropsIntoCode(source, { demoState: 'open' }, {}, 'Button', ['demoState']), source);
});

test('adds a newly configured prop to a self-closing JSX element', () => {
  assert.equal(injectPropsIntoCode('<Widget />', { size: 2 }, {}, 'Widget'), '<Widget\n  size={2}\n/>');
});
