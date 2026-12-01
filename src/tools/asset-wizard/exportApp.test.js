import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import semver from 'semver';
import { initial, update } from './model.js';
import { sourceRecord } from './sources.js';
import { appFiles } from './exportApp.js';

function savedLinkedProject(variant = 'JS-TW') {
  const sourceId = 'TextAnimations/FallingText',
    source = sourceRecord(sourceId, variant);
  let state = initial();
  for (const action of [
    { type: 'start', name: 'Export smoke', projectType: '作品集' },
    {
      type: 'saveReferenceAsset',
      id: 'id-linked',
      sourceId,
      name: 'Falling text',
      variant,
      sourceVersion: source.sourceVersion,
      integrity: source.integrity,
      sourceSnapshot: source.sourceSnapshot,
      roles: ['heading']
    },
    { type: 'continue' },
    { type: 'continue', skip: true },
    { type: 'addPage', id: 'id-page', name: '首页' },
    { type: 'addSlot', id: 'id-slot', pageId: 'id-page', role: 'heading' },
    { type: 'plan', slotId: 'id-slot', id: 'id-plan', name: '公开链接', componentId: 'id-linked', animationIds: [] }
  ])
    state = update(state, action);
  return state;
}

test('导出应用使用已转义的项目名作为页面标题', () => {
  const state = savedLinkedProject();
  state.project.name = 'Studio & <Friends> "Preview"';
  const html = appFiles(state)['app/index.html'];
  assert.match(html, /<title>Studio &amp; &lt;Friends&gt; &quot;Preview&quot; · Front-Series<\/title>/);
  assert.doesNotMatch(html, /<title>Studio & <Friends>/);
});

test('独立 app 安装并真实导入已保存的 registry link', () => {
  const files = appFiles(savedLinkedProject());
  const pkg = JSON.parse(files['app/package.json']);
  const rootPackage = JSON.parse(readFileSync(fileURLToPath(new URL('../../../package.json', import.meta.url)), 'utf8'));
  assert.ok(pkg.dependencies.react);
  assert.equal(pkg.devDependencies.vite, rootPackage.devDependencies.vite);
  assert.equal(pkg.devDependencies['@vitejs/plugin-react'], rootPackage.devDependencies['@vitejs/plugin-react']);
  assert.equal(pkg.devDependencies['@tailwindcss/vite'], rootPackage.devDependencies['@tailwindcss/vite']);
  assert.ok(semver.satisfies(pkg.devDependencies.tailwindcss, rootPackage.dependencies.tailwindcss));
  assert.equal(pkg.devDependencies.vite, '8.4.0');
  assert.equal(pkg.devDependencies['@vitejs/plugin-react'], '6.3.0');
  assert.equal(pkg.devDependencies['@tailwindcss/vite'], '4.3.5');
  assert.match(files['app/src/adapters.js'], /import\("\.\/vendor\/FallingText-JS-TW\/FallingText\/FallingText\.jsx"\)/);
  assert.match(files['app/src/adapters.js'], /"id-linked":\(\)=>import/);
  assert.match(files['app/src/main.jsx'], /lazy\(implementations\[id\]\)/);
  assert.match(files['app/src/main.jsx'], /AssetErrorBoundary/);
  assert.match(files['app/install-assets.mjs'], /FallingText-JS-TW/);
  const site = JSON.parse(files['app/src/site.json']);
  assert.deepEqual(site.pages[0].slots[0].render, { component: 'id-linked', animations: [] });
  assert.match(files['app/src/main.jsx'], /asset\.previewStatus==='installable-link'/);
  assert.doesNotMatch(files['app/src/main.jsx'], /return <div className="empty">.*fallback/s);
});


test('CSS-only exported apps do not install the Tailwind plugin or its compiler', () => {
  const files = appFiles(savedLinkedProject('JS-CSS'));
  const pkg = JSON.parse(files['app/package.json']);
  assert.equal(pkg.devDependencies.vite, '8.4.0');
  assert.equal(pkg.devDependencies['@vitejs/plugin-react'], '6.3.0');
  assert.equal(Object.hasOwn(pkg.devDependencies, '@tailwindcss/vite'), false);
  assert.equal(Object.hasOwn(pkg.devDependencies, 'tailwindcss'), false);
  assert.doesNotMatch(files['app/vite.config.js'], /@tailwindcss\/vite/);
});

test('独立 app 直接渲染最新保存方案；删除方案后保持明确占位', () => {
  const state = savedLinkedProject();
  state.bindings['id-slot'].plans = [];
  state.bindings['id-slot'].activeBindingPlanId = null;
  const files = appFiles(state),
    site = JSON.parse(files['app/src/site.json']);
  assert.deepEqual(site.assets, {});
  assert.equal(site.pages[0].slots[0].render, null);
  assert.match(files['app/src/main.jsx'], /slot\.name\+' · 未绑定'/);
  assert.doesNotMatch(files['app/install-assets.mjs'], /FallingText-JS-TW/);
});

test('不完整 schema 的公开资产保留链接，但不进入可执行 import', () => {
  const sourceId = 'TextAnimations/CircularText',
    source = sourceRecord(sourceId, 'JS-CSS');
  assert.equal(source.schema.complete, false);
  let state = initial();
  for (const action of [
    { type: 'start', name: 'Incomplete props smoke', projectType: '作品集' },
    {
      type: 'saveReferenceAsset',
      id: 'id-incomplete',
      sourceId,
      name: 'Circular Text',
      variant: 'JS-CSS',
      sourceVersion: source.sourceVersion,
      integrity: source.integrity,
      sourceSnapshot: source.sourceSnapshot,
      roles: ['heading']
    },
    { type: 'continue' },
    { type: 'continue', skip: true },
    { type: 'addPage', id: 'id-page', name: '首页' },
    { type: 'addSlot', id: 'id-slot', pageId: 'id-page', role: 'heading' },
    { type: 'plan', slotId: 'id-slot', id: 'id-plan', name: '链接占位', componentId: 'id-incomplete', animationIds: [] }
  ])
    state = update(state, action);
  const files = appFiles(state),
    site = JSON.parse(files['app/src/site.json']);
  assert.deepEqual(site.pages[0].slots[0].render, { component: 'id-incomplete', animations: [] });
  assert.equal(site.assets['id-incomplete'].renderable, false);
  assert.doesNotMatch(files['app/src/adapters.js'], /CircularText/);
  assert.match(files['app/src/main.jsx'], /缺少完整的安全 props schema/);
  assert.doesNotMatch(files['app/install-assets.mjs'], /CircularText-JS-CSS/);
});
