/* eslint-env node */
import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import {
  formatPropValue,
  generatePropsString,
  injectPropsIntoUsage,
  samePropValue
} from '../../utils/codeGeneration.js';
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

test('JSX string props safely preserve quotes, entities and line breaks across repeated edits', () => {
  const value = 'She said "ship" & stay\nready';
  const source = ['<Widget', '  label="Default"', '/>'].join('\n');
  const generated = injectPropsIntoCode(source, { label: value }, { label: 'Default' }, 'Widget');

  assert.equal(generated, ['<Widget', '  label="She said &quot;ship&quot; &amp; stay&#10;ready"', '/>'].join('\n'));
  const parsed = ts.createSourceFile('generated.jsx', generated, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
  const compiled = ts.transpileModule(`globalThis.view = ${generated};`, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS }
  }).outputText;
  const context = {
    exports: {},
    Widget: 'Widget',
    require: () => ({ jsx: (type, props) => ({ type, props }) })
  };
  context.globalThis = context;
  vm.runInNewContext(compiled, context);
  assert.equal(context.view.props.label, value);

  const edited = injectPropsIntoCode(generated, { label: 'Plain' }, { label: 'Default' }, 'Widget');
  assert.equal(edited, ['<Widget', '  label="Plain"', '/>'].join('\n'));
});

test('nullish values produce valid JSX and invalid attribute names are ignored', () => {
  assert.equal(formatPropValue(null, 'value'), '{null}');
  assert.equal(formatPropValue(undefined, 'value'), '{undefined}');
  const generated = injectPropsIntoCode('<Widget />', { value: null }, { value: 'previous' }, 'Widget');
  assert.equal(generated, '<Widget\n  value={null}\n/>');

  const parsed = ts.createSourceFile('generated.jsx', generated, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
  assert.equal(injectPropsIntoCode('<Widget />', { 'bad prop': 'unsafe' }, {}, 'Widget'), '<Widget />');
});

test('JSX code generation handles control characters and skips non-serializable values', () => {
  const value = 'nul\0 braces }{ separator\u2028line lone \ud800';
  const generated = injectPropsIntoCode('<Widget />', { value }, {}, 'Widget');
  const parsed = ts.createSourceFile('generated.jsx', generated, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
  assert.deepEqual(parsed.parseDiagnostics, []);

  const compiled = ts.transpileModule(`globalThis.view = ${generated};`, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS }
  }).outputText;
  const context = {
    exports: {},
    Widget: 'Widget',
    require: () => ({ jsx: (type, props) => ({ type, props }) })
  };
  context.globalThis = context;
  vm.runInNewContext(compiled, context);
  assert.equal(context.view.props.value, value);

  const cyclic = {};
  cyclic.self = cyclic;
  assert.equal(formatPropValue(cyclic, 'data'), null);
  assert.equal(generatePropsString({ data: cyclic }), '');
  assert.equal(injectPropsIntoCode('<Widget />', { data: cyclic }, {}, 'Widget'), '<Widget />');
});

test('updates only the configured component tags, including inline and repeated instances', () => {
  const source = [
    'const decoy = "<Widget label=\\"not code\\" />";',
    '// <Widget label="comment" />',
    'const tree = (',
    '  <section>',
    '    <Widget label="old" />',
    '    <Other label="leave alone" />',
    '    <Widget>',
    '      <span>child</span>',
    '    </Widget>',
    '  </section>',
    ');'
  ].join('\n');
  const result = injectPropsIntoCode(source, { label: 'new' }, { label: 'old' }, 'Widget');

  assert.match(result, /<Widget label="new" \/>/);
  assert.match(result, /<Other label="leave alone" \/>/);
  assert.match(result, /<Widget label="new">/);
  assert.match(result, /const decoy = "<Widget label=\\"not code\\" \/>";/);
  assert.match(result, /\/\/ <Widget label="comment" \/>/);
  const parsed = ts.createSourceFile('generated.jsx', result, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
});

test('updates inline and nested-expression attributes without disturbing sibling props', () => {
  const source = [
    'const tree = <Widget value={{',
    '  nested: { enabled: false },',
    '  text: ">"',
    '}} label="keep" />;'
  ].join('\n');
  const result = injectPropsIntoCode(
    source,
    { value: { nested: { enabled: true }, text: '>' } },
    { value: null },
    'Widget'
  );

  assert.match(result, /value=\{\{"nested":\{"enabled":true\},"text":">"\}\}/);
  assert.match(result, /label="keep"/);
  const parsed = ts.createSourceFile('generated.jsx', result, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
});

test('compares callback and special numeric values without JSON serialization collisions', () => {
  const handler = () => {};
  assert.equal(samePropValue(handler, handler), true);
  assert.equal(
    samePropValue(() => {}, undefined),
    false
  );
  assert.equal(samePropValue(NaN, NaN), true);
  assert.equal(samePropValue(-0, 0), false);
  assert.equal(formatPropValue(-0, 'value'), '{-0}');
  assert.equal(formatPropValue(Infinity, 'value'), '{Number.POSITIVE_INFINITY}');
  assert.equal(formatPropValue(123n, 'value'), '{123n}');
  assert.equal(formatPropValue(Symbol('not serializable'), 'value'), null);
});

test('filters invalid JSX prop names and safely references non-identifier callback names', () => {
  const props = Object.create(null);
  props['bad prop'] = 'ignored';
  props['on-save'] = Object.defineProperty(() => {}, 'name', { value: 'bad } />' });

  assert.equal(generatePropsString(props), '  on-save={handleOnSave}');
  const generated = injectPropsIntoCode('<Widget />', props, {}, 'Widget');
  assert.equal(generated, '<Widget\n  on-save={handleOnSave}\n/>');
  const parsed = ts.createSourceFile('generated.jsx', generated, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
});

test('object props with own __proto__ keys retain data semantics in generated JSX', () => {
  const value = Object.create(null);
  value.__proto__ = { retained: true };
  const generated = injectPropsIntoCode('<Widget value={null} />', { value }, { value: null }, 'Widget');
  assert.match(generated, /Object\.fromEntries\(/);

  const parsed = ts.createSourceFile('generated.jsx', generated, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
  const compiled = ts.transpileModule(`globalThis.view = ${generated};`, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS }
  }).outputText;
  const context = {
    exports: {},
    Widget: 'Widget',
    require: () => ({ jsx: (type, props) => ({ type, props }) })
  };
  context.globalThis = context;
  vm.runInNewContext(compiled, context);
  assert.equal(Object.hasOwn(context.view.props.value, '__proto__'), true);
  assert.equal(Object.getPrototypeOf(Object.getPrototypeOf(context.view.props.value)), null);
  assert.equal(context.view.props.value.__proto__.retained, true);
});

test('updates a matching JSX component nested inside another tag attribute expression', () => {
  const source = 'const tree = <Wrapper render={condition ? <Widget label="old" /> : null} check={1 > 0} />;';
  const result = injectPropsIntoCode(source, { label: 'new' }, { label: 'old' }, 'Widget');

  assert.match(result, /<Widget label="new" \/>/);
  assert.match(result, /check=\{1 > 0\}/);
  const parsed = ts.createSourceFile('generated.jsx', result, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
});

test('the shared JSX injector updates existing values without replacement-string expansion', () => {
  const source = '<Wrapper><Widget label="old" count={1} /><Other label="keep" /></Wrapper>';
  const result = injectPropsIntoUsage(source, 'Widget', { label: '$&', count: 2 }, { label: 'old', count: 1 });

  assert.equal(result, '<Wrapper><Widget label="$&amp;" count={2} /><Other label="keep" /></Wrapper>');
  assert.equal(injectPropsIntoUsage(source, 'Widget.*', { label: 'new' }, {}), source);
  const parsed = ts.createSourceFile('generated.jsx', result, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
});

test('updates nested instances of the same component without losing either tag', () => {
  const source = '<Widget render={<Widget label="inner" />} label="outer" />';
  const result = injectPropsIntoCode(source, { label: 'new' }, { label: 'old' }, 'Widget');

  assert.equal(result, '<Widget render={<Widget label="new" />} label="new" />');
  const parsed = ts.createSourceFile('generated.jsx', result, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
});

test('does not mistake apostrophes or comment markers in JSX child text for JavaScript syntax', () => {
  const source = '<section>Don\'t skip this! // still text: <Widget label="old" /></section>';
  const result = injectPropsIntoCode(source, { label: 'new' }, { label: 'old' }, 'Widget');
  assert.equal(result, '<section>Don\'t skip this! // still text: <Widget label="new" /></section>');
  const parsed = ts.createSourceFile('generated.jsx', result, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
});

test('rewrites JSX inside fragment children and child expressions while preserving text', () => {
  const source = [
    'const view = <>',
    '  <section>Don\'t parse // this as a comment: <Widget label="first" /></section>',
    '  {/* JSX comments stay untouched: <Widget label="comment" /> */}',
    '  {visible && <Widget label="second" />}',
    '</>;'
  ].join('\n');
  const result = injectPropsIntoCode(source, { label: 'new' }, { label: 'old' }, 'Widget');

  assert.equal(
    result,
    [
      'const view = <>',
      '  <section>Don\'t parse // this as a comment: <Widget label="new" /></section>',
      '  {/* JSX comments stay untouched: <Widget label="comment" /> */}',
      '  {visible && <Widget label="new" />}',
      '</>;'
    ].join('\n')
  );
  const parsed = ts.createSourceFile('generated.tsx', result, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
});

test('nested JavaScript values keep their meaning in generated object props', () => {
  const value = {
    notANumber: Number.NaN,
    positiveInfinity: Number.POSITIVE_INFINITY,
    negativeInfinity: Number.NEGATIVE_INFINITY,
    negativeZero: -0,
    missing: undefined,
    count: 123n,
    timestamp: new Date('2025-01-02T03:04:05.000Z')
  };
  const sparse = Array(3);
  sparse[1] = 'tail';
  value.sparse = sparse;
  const defaults = {
    sparse: [],
    notANumber: null,
    positiveInfinity: null,
    negativeInfinity: null,
    negativeZero: 0,
    missing: null,
    count: '123',
    timestamp: '2025-01-02T03:04:05.000Z'
  };
  assert.equal(samePropValue(value, defaults), false);

  const generated = injectPropsIntoCode('<Widget value={null} />', { value }, { value: defaults }, 'Widget');
  const parsed = ts.createSourceFile('generated.jsx', generated, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
  const compiled = ts.transpileModule('globalThis.view = ' + generated + ';', {
    compilerOptions: { target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS }
  }).outputText;
  const context = {
    exports: {},
    Widget: 'Widget',
    require: () => ({ jsx: (type, props) => ({ type, props }) })
  };
  context.globalThis = context;
  vm.runInNewContext(compiled, context);
  assert.equal(Number.isNaN(context.view.props.value.notANumber), true);
  assert.equal(context.view.props.value.positiveInfinity, Infinity);
  assert.equal(context.view.props.value.negativeInfinity, -Infinity);
  assert.equal(Object.is(context.view.props.value.negativeZero, -0), true);
  assert.equal(Object.hasOwn(context.view.props.value, 'missing'), true);
  assert.equal(context.view.props.value.missing, undefined);
  assert.equal(context.view.props.value.count, 123n);
  assert.equal(context.view.props.value.timestamp.toISOString(), '2025-01-02T03:04:05.000Z');
  assert.equal(context.view.props.value.sparse.length, 3);
  assert.equal(Object.hasOwn(context.view.props.value.sparse, 0), false);
  assert.equal(context.view.props.value.sparse[1], 'tail');
  assert.equal(Object.hasOwn(context.view.props.value.sparse, 2), false);
  assert.equal(samePropValue([], Array(1)), false);
});

test('rewrites JSX inside template interpolations without changing template text', () => {
  const source = 'const label = `before ${<Widget label="old" />} after`;';
  const result = injectPropsIntoCode(source, { label: 'new' }, { label: 'old' }, 'Widget');
  assert.equal(result, 'const label = `before ${<Widget label="new" />} after`;');
  const parsed = ts.createSourceFile('generated.tsx', result, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
});

test('rewrites nested JSX inside template expressions and preserves escaped interpolations', () => {
  const source = [
    'const label = `outer ${`inner ${<Widget label="old" />}`}`;',
    'const literal = `not an expression: \\${<Widget label="old" />}`;'
  ].join('\n');
  const result = injectPropsIntoCode(source, { label: 'new' }, { label: 'old' }, 'Widget');
  assert.equal(
    result,
    [
      'const label = `outer ${`inner ${<Widget label="new" />}`}`;',
      'const literal = `not an expression: \\${<Widget label="old" />}`;'
    ].join('\n')
  );
  const parsed = ts.createSourceFile('generated.tsx', result, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
});

test('does not rewrite JSX-looking text inside regular-expression literals', () => {
  const source = [
    String.raw`const matcher = /<Widget label="old" \/>/;`,
    String.raw`const braceMatcher = /[}\\/]/;`,
    String.raw`if (ready) /}/.test(value);`,
    String.raw`const ratio = width / height;`,
    String.raw`const objectRatio = ({}) / 2 / 3;`,
    String.raw`const quotient = value / /<Widget label="old" \/>/.test(text);`,
    String.raw`const view = <Widget label="old" />;`
  ].join('\n');
  const result = injectPropsIntoCode(source, { label: 'new' }, { label: 'old' }, 'Widget');

  assert.equal(
    result,
    [
      String.raw`const matcher = /<Widget label="old" \/>/;`,
      String.raw`const braceMatcher = /[}\\/]/;`,
      String.raw`if (ready) /}/.test(value);`,
      String.raw`const ratio = width / height;`,
      String.raw`const objectRatio = ({}) / 2 / 3;`,
      String.raw`const quotient = value / /<Widget label="old" \/>/.test(text);`,
      String.raw`const view = <Widget label="new" />;`
    ].join('\n')
  );
  const parsed = ts.createSourceFile('generated.tsx', result, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
});

test('regex braces inside JSX expressions do not hide nested component tags', () => {
  const source = String.raw`const view = <Wrapper matches={/}/.test(value)} pattern={/<Widget label="old" \/>/} child={<Widget label="old" />} />;`;
  const result = injectPropsIntoCode(source, { label: 'new' }, { label: 'old' }, 'Widget');

  assert.equal(
    result,
    String.raw`const view = <Wrapper matches={/}/.test(value)} pattern={/<Widget label="old" \/>/} child={<Widget label="new" />} />;`
  );
  const parsed = ts.createSourceFile('generated.tsx', result, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
});

test('keeps regex literals after control and function blocks intact', () => {
  const source = [
    'if (ready) {',
    String.raw`  const label = '}';`,
    String.raw`  const closesBrace = /}/;`,
    '  // }',
    '  run();',
    String.raw`} /<Widget label="old" \/>/.test(source);`,
    String.raw`function begin() { run(); } /<Widget label="old" \/>/.test(source);`,
    String.raw`const view = <Widget label="old" />;`
  ].join('\n');
  const result = injectPropsIntoCode(source, { label: 'new' }, { label: 'old' }, 'Widget');

  assert.equal(
    result,
    [
      'if (ready) {',
      String.raw`  const label = '}';`,
      String.raw`  const closesBrace = /}/;`,
      '  // }',
      '  run();',
      String.raw`} /<Widget label="old" \/>/.test(source);`,
      String.raw`function begin() { run(); } /<Widget label="old" \/>/.test(source);`,
      String.raw`const view = <Widget label="new" />;`
    ].join('\n')
  );
  const parsed = ts.createSourceFile('generated.tsx', result, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
});

test('resolves block boundaries across strings, comments, regexes and JSX children', () => {
  const source = [
    'function render() {',
    String.raw`  const value = '}';`,
    String.raw`  const matcher = /}/;`,
    '  return <div>{value}</div>; // }',
    String.raw`} /<Widget label="old" \/>/.test(source);`,
    String.raw`const view = <Widget label="old" />;`
  ].join('\n');
  const result = injectPropsIntoCode(source, { label: 'new' }, { label: 'old' }, 'Widget');

  assert.equal(
    result,
    [
      'function render() {',
      String.raw`  const value = '}';`,
      String.raw`  const matcher = /}/;`,
      '  return <div>{value}</div>; // }',
      String.raw`} /<Widget label="old" \/>/.test(source);`,
      String.raw`const view = <Widget label="new" />;`
    ].join('\n')
  );
  const parsed = ts.createSourceFile('generated.tsx', result, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
});

test('handles many block-followed regexes without rescanning earlier source', () => {
  const prefix =
    Array.from({ length: 128 }, (_, index) => `if (ready) { run(${index}); } /x/.test(text);`).join('\n') + '\n';
  const source = prefix + '<Widget label="old" />';
  const result = injectPropsIntoCode(source, { label: 'new' }, { label: 'old' }, 'Widget');
  assert.equal(result, prefix + '<Widget label="new" />');
});

test('recognizes class and method blocks without treating object division as regex', () => {
  const source = [
    String.raw`class Example { render() {} } /<Widget label="old" \/>/.test(text);`,
    String.raw`const object = { method() {} }; /<Widget label="old" \/>/.test(text);`,
    String.raw`const ratio = ({}) / 2 / 3;`,
    String.raw`const view = <Widget label="old" />;`
  ].join('\n');
  const result = injectPropsIntoCode(source, { label: 'new' }, { label: 'old' }, 'Widget');
  assert.equal(
    result,
    [
      String.raw`class Example { render() {} } /<Widget label="old" \/>/.test(text);`,
      String.raw`const object = { method() {} }; /<Widget label="old" \/>/.test(text);`,
      String.raw`const ratio = ({}) / 2 / 3;`,
      String.raw`const view = <Widget label="new" />;`
    ].join('\n')
  );
  const parsed = ts.createSourceFile('generated.tsx', result, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  assert.deepEqual(parsed.parseDiagnostics, []);
});
