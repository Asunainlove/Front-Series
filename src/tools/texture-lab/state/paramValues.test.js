import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeParamValue } from './paramValues.js';

test('normalizes numeric values to the declared range and rejects non-numbers', () => {
  const param = { type: 'number', min: -2, max: 4 };
  assert.equal(normalizeParamValue(param, -9), -2);
  assert.equal(normalizeParamValue(param, 8), 4);
  assert.equal(normalizeParamValue(param, 2.5), 2.5);
  assert.equal(normalizeParamValue(param, { value: 1 }), undefined);
  assert.equal(normalizeParamValue(param, Infinity), undefined);
});

test('validates enum, boolean and color schema values', () => {
  assert.equal(normalizeParamValue({ type: 'boolean' }, false), false);
  assert.equal(normalizeParamValue({ type: 'boolean' }, 'false'), undefined);
  assert.equal(normalizeParamValue({ type: 'select', options: [{ value: 'a' }] }, 'a'), 'a');
  assert.equal(normalizeParamValue({ type: 'select', options: [{ value: 'a' }] }, 'remote'), undefined);
  assert.equal(normalizeParamValue({ type: 'color' }, '#abc'), '#abc');
  assert.equal(normalizeParamValue({ type: 'color' }, 'red'), undefined);
});

test('caps custom color arrays and rejects arrays outside their declared minimum', () => {
  const param = { type: 'colors', min: 2, max: 3 };
  assert.deepEqual(normalizeParamValue(param, ['#111', '#222', '#333', '#444']), ['#111', '#222', '#333']);
  assert.equal(normalizeParamValue(param, ['#111']), undefined);
  assert.equal(normalizeParamValue(param, ['#111', 'not-a-color']), undefined);
});

test('bounds user-provided text to its declared control size', () => {
  assert.equal(normalizeParamValue({ type: 'text', maxLength: 4 }, 'unbounded'), 'unbo');
  assert.equal(normalizeParamValue({ type: 'text', maxLength: 4 }, { text: 'bad' }), undefined);
});
