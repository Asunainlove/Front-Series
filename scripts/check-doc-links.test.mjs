import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkDocumentation, extractAnchors, extractReferences } from './check-doc-links.mjs';

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'front-series-docs-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return {
    root,
    write(file, content) {
      const target = path.join(root, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content);
      return target;
    }
  };
}

test('extracts Markdown links and embedded image sources', () => {
  assert.deepEqual(
    extractReferences('[guide](CONTRIBUTING.md) ![mark](assets/mark.svg) <img src="assets/phone.png">').map(
      item => item.value
    ),
    ['CONTRIBUTING.md', 'assets/mark.svg', 'assets/phone.png']
  );
});

test('checks relative file links and existing heading anchors while ignoring external URLs', t => {
  const { root, write } = fixture(t);
  write('README.md', '[guide](docs/guide.md#setup) undefined');
  write('docs/guide.md', '# Setup\n\n## Preview');
  assert.deepEqual(checkDocumentation(root, ['README.md']), []);
});

test('validates duplicate heading slugs and explicit HTML anchor ids', t => {
  const markdown = '# Repeated heading\n\n# Repeated heading\n\n<a id="简体中文"></a>\n\n## 简体中文';
  const anchors = extractAnchors(markdown);
  assert.ok(anchors.has('repeated-heading'));
  assert.ok(anchors.has('repeated-heading-1'));
  assert.ok(anchors.has('简体中文'));
});

test('reports missing local heading fragments', t => {
  const { root, write } = fixture(t);
  write('README.md', '[missing target heading](guide.md#not-here) [missing local heading](#unknown)');
  write('guide.md', '# Present');
  assert.deepEqual(checkDocumentation(root, ['README.md']), [
    { source: 'README.md', reference: 'guide.md#not-here', reason: 'target anchor does not exist' },
    { source: 'README.md', reference: '#unknown', reason: 'target anchor does not exist' }
  ]);
});

test('reports missing local links and embedded assets with their source', t => {
  const { root, write } = fixture(t);
  write('README.md', '[missing](docs/missing.md) <img src="assets/missing.svg">');
  assert.deepEqual(checkDocumentation(root, ['README.md']), [
    { source: 'README.md', reference: 'docs/missing.md', reason: 'target file does not exist' },
    { source: 'README.md', reference: 'assets/missing.svg', reason: 'target file does not exist' }
  ]);
});
