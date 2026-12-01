import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { galleries, galleryPage, PAGE_SIZE } from './galleryCatalog.js';
import { references } from './catalog.js';

test('every public visual entry has a local WebP cover and is reachable exactly once by paging', async () => {
  for (const [kind, { entries }] of Object.entries(galleries)) {
    const visited = [];
    for (let page = 0; page < Math.ceil(entries.length / PAGE_SIZE); page++) {
      visited.push(...galleryPage(entries, { page }).items.map(item => item.sourceId));
    }
    const ids = references.filter(item => item.kind === kind).map(item => item.sourceId);
    assert.deepEqual(visited.toSorted(), ids.toSorted());
    assert.equal(new Set(visited).size, ids.length);
    await Promise.all(
      entries.map(async item => {
        assert.match(item.poster, /^\/assets\/video\/[\w-]+\.webp$/);
        const file = new URL('../../../public' + item.poster, import.meta.url);
        assert.ok((await fs.stat(file)).size > 0, item.poster);
      })
    );
  }
});

test('gallery combines search, category and favorites and clamps pages after filtering', () => {
  const { entries } = galleries.component;
  const favorites = new Set(['TextAnimations/GradientText', 'Backgrounds/Aurora']);
  const result = galleryPage(entries, {
    query: '  GradIent   文字  ',
    category: 'TextAnimations',
    favorites,
    page: 100
  });
  assert.deepEqual(
    result.items.map(item => item.sourceId),
    ['TextAnimations/GradientText']
  );
  assert.equal(result.current, 0);
  assert.equal(galleryPage(entries, { page: NaN }).items.length, PAGE_SIZE);
  assert.deepEqual(galleryPage(entries, { favorites: new Set(), page: 4 }), {
    items: [],
    total: 0,
    pages: 0,
    current: 0,
    start: 0
  });
});
