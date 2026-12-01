import test from 'node:test';
import assert from 'node:assert/strict';
import { assemblyExamples, createStudioExample } from './studioExample.js';
import { readPackage, exportPackage } from './archive.js';
import { appFiles } from './exportApp.js';
import { transformWithOxc } from 'vite';
import { resolvePreview } from './assemblyRuntime.js';
import { uuid } from './uuid.js';

for (const example of assemblyExamples) {
  test(`${example.name} replays, renders on every device, exports, and survives ZIP round-trip`, async () => {
    const { state, journal } = example.create();
    assert.equal(state.stage, 4);
    assert.equal(state.pages.length, example.pageCount);
    assert.equal(example.assetCount, state.componentAssets.length + state.animationAssets.length);
    const slots = state.pages.flatMap(page => page.slots);
    assert.equal(new Set(slots.map(slot => slot.id)).size, slots.length, 'slot IDs stay unique across all pages');
    if (['city-weekend', 'learning-path', 'controls'].includes(example.id)) {
      for (const page of state.pages) {
        for (const device of ['desktop', 'tablet', 'phone']) {
          const boxes = page.slots.map(slot => state.layouts[slot.id][device]);
          for (let left = 0; left < boxes.length; left++) {
            for (let right = left + 1; right < boxes.length; right++) {
              const a = boxes[left];
              const b = boxes[right];
              const separated = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
              assert.ok(
                separated,
                page.name + ' ' + device + ' slots ' + (left + 1) + ' and ' + (right + 1) + ' do not overlap'
              );
            }
          }
        }
      }
    }
    for (const slot of slots) {
      assert.ok(state.layouts[slot.id].desktop);
      assert.ok(state.layouts[slot.id].tablet);
      assert.ok(state.layouts[slot.id].phone);
      const preview = resolvePreview(state, slot);
      assert.ok(preview && !preview.previewIssue, `${slot.name}: ${preview?.previewIssue || 'missing binding'}`);
      const { desktop, tablet, phone } = state.layouts[slot.id];
      assert.ok(tablet && phone);
      assert.notDeepEqual(phone, desktop);
    }
    const exported = appFiles(state);
    const site = JSON.parse(exported['app/src/site.json']);
    assert.deepEqual(
      site.pages.map(page => page.name),
      state.pages.map(page => page.name)
    );
    assert.equal(Object.keys(site.assets).length, state.componentAssets.length + state.animationAssets.length);
    const compiled = await transformWithOxc(exported['app/src/main.jsx'], 'src/main.jsx', { lang: 'jsx' });
    assert.match(compiled.code, /className: "board"/);

    const imported = await readPackage(exportPackage(state, journal));
    assert.deepEqual(imported.state, state);
  });
}

test('移动应用交互示例覆盖控制台与触控偏好两个页面', () => {
  const example = assemblyExamples.find(item => item.id === 'controls');
  const { state } = example.create();
  assert.deepEqual(state.pages.map(page => page.name), ['控制台', '触控偏好']);
  assert.deepEqual(
    state.pages[1].slots.map(slot => slot.name),
    ['触控偏好标题', '偏好状态', '偏好说明', '触觉反馈', '专注模式', '触控灵敏度', '保存偏好']
  );
});

test('灵感索引的导出应用把匹配结果作为可操作的页面导航', async () => {
  const studio = createStudioExample();
  const files = appFiles(studio.state);
  const site = JSON.parse(files['app/src/site.json']);
  const main = files['app/src/main.jsx'];
  assert.ok(site.pages.some(page => page.name === '索引首页'));
  assert.ok(site.pages.some(page => page.name === '交互实验'));
  assert.match(main, /const matches=search&&submitted\?pages\.filter/);
  assert.match(main, /aria-label="页面搜索结果"/);
  assert.match(main, /onNavigate\(result\.id\)/);
  const compiled = await transformWithOxc(main, 'src/main.jsx', { lang: 'jsx' });
  assert.match(compiled.code, /search-results/);
  assert.match(compiled.code, /onNavigate/);
});

test('an HTTP LAN origin with getRandomValues but no randomUUID can create and reopen draft IDs', () => {
  const httpCrypto = { getRandomValues: bytes => globalThis.crypto.getRandomValues(bytes) };
  const id = uuid(httpCrypto);
  assert.match(id, /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
  assert.notEqual(id, uuid(httpCrypto));
});
