/* eslint-env node */
// End-to-end acceptance uses a fresh browser profile, a loopback server and a temporary projects root.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { createServer, preview } from 'vite';
import { unzipSync } from 'fflate';
import config from '../vite.workspace.config.js';
import { workbenchHistory } from '../local-git-service/vitePlugin.js';
import { staticPreview } from '../src/tools/asset-wizard/delivery.js';
import { exportPackage } from '../src/tools/asset-wizard/archive.js';
import { readPackage } from '../src/tools/asset-wizard/archiveReader.js';
import { assemblyExamples } from '../src/tools/asset-wizard/studioExample.js';
import { initial, update, VERSION } from '../src/tools/asset-wizard/model.js';
import { PROJECT_TYPE_OPTIONS } from '../src/tools/asset-wizard/projectTypes.js';
import { buildInstallPlan, sourceRecordByRegistryId } from '../src/tools/asset-wizard/installPlan.js';
import { installer } from '../src/tools/asset-wizard/installerTemplate.js';
import { sourceRecord } from '../src/tools/asset-wizard/sources.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-acceptance-'));
let vite, browser, delivered, metricsDelivered, dependencyDelivered;
const errors = [];
const run = (args, cwd) =>
  new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd, stdio: 'inherit', windowsHide: true });
    child.on('error', reject);
    child.on('exit', code =>
      code === 0 ? resolve() : reject(Error('Command failed: ' + args[0] + ' (' + code + ')'))
    );
  });

async function verifySavedAssetPagination(browser, url, log) {
  const context = await browser.newContext({
    viewport: { width: 1300, height: 900 },
    reducedMotion: 'reduce'
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(25000);
    const journal = [{ type: 'start', name: '素材分页验收', projectType: '作品集' }];
    for (let index = 0; index < 49; index++) {
      journal.push({
        type: 'saveAsset',
        id: `id-paged-${index}`,
        sourceId: 'local/heading',
        name: `分页资产 ${index + 1}`,
        value: `标题 ${index + 1}`
      });
    }
    const draft = {
      workspaceId: 'wb-01234567-89ab-cdef-0123-456789abcdef',
      name: '素材分页验收',
      projectType: '作品集',
      stage: 1,
      schemaVersion: VERSION,
      journal,
      updatedAt: Date.now(),
      deletedAt: null
    };
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: '我的项目', exact: true }).waitFor();
    await page.evaluate(
      ({ id, value }) =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open('react-bits-design-workbench', 3);
          request.onupgradeneeded = () => {
            const database = request.result;
            if (!database.objectStoreNames.contains('drafts')) database.createObjectStore('drafts');
            if (!database.objectStoreNames.contains('archives')) database.createObjectStore('archives');
          };
          request.onerror = () => reject(request.error || Error('Could not open the workbench database'));
          request.onsuccess = () => {
            const database = request.result;
            const transaction = database.transaction('drafts', 'readwrite');
            transaction.objectStore('drafts').put(value, id);
            transaction.oncomplete = () => {
              database.close();
              resolve();
            };
            const fail = () => {
              database.close();
              reject(transaction.error || Error('Could not seed the workbench draft'));
            };
            transaction.onerror = fail;
            transaction.onabort = fail;
          };
        }),
      { id: draft.workspaceId, value: draft }
    );
    await page.reload({ waitUntil: 'domcontentloaded' });
    const project = page.locator('.wb-project-open').filter({ hasText: '素材分页验收' });
    await project.waitFor();
    await project.click();

    const saved = page.locator('.wb-saved');
    const list = saved.locator('.wb-asset-list');
    const pager = saved.getByRole('navigation', { name: '已保存资产分页' });
    await saved.getByRole('heading', { name: '已保存资产 · 49', exact: true }).waitFor();
    assert.equal(await list.locator('li').count(), 48);
    await pager.getByText('1 / 2 · 共 49 项', { exact: true }).waitFor();
    await pager.getByRole('button', { name: '下一页', exact: true }).click();
    await pager.getByText('2 / 2 · 共 49 项', { exact: true }).waitFor();
    assert.equal(await list.locator('li').count(), 1);

    await list.locator('li').last().getByRole('button', { name: '移除', exact: true }).click();
    await saved.getByRole('heading', { name: '已保存资产 · 48', exact: true }).waitFor();
    assert.equal(await list.locator('li').count(), 48);
    await pager.waitFor({ state: 'detached' });
    assert.equal(await pager.count(), 0);
    log('saved-asset paging shows 48 + 1 items and clamps after deletion');
  } finally {
    await context.close();
  }
}

async function checkDeliveredBoard(page, selector) {
  for (const [width, expected] of [
    [1440, 16 / 10],
    [768, 3 / 4],
    [320, 390 / 844]
  ]) {
    await page.setViewportSize({ width, height: 900 });
    const box = await page.locator(selector).first().boundingBox();
    assert.ok(box && Math.abs(box.width / box.height - expected) < 0.02, `exported ${selector} at ${width}px`);
  }
}

async function verifyHighCostPreviewTeardown(url, browser, log) {
  const context = await browser.newContext({
    viewport: { width: 1000, height: 800 },
    reducedMotion: 'no-preference'
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(60000);
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    const cleanupUrl = new URL('/src/tools/asset-wizard/resourceCleanupHarness.html', url).href;
    await page.goto(cleanupUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => true);
    await page.evaluate(async () => {
      window.__resourceCleanupHarness = await import('/src/tools/asset-wizard/resourceCleanupHarness.jsx');
      window.__resourceCleanupHarness.primeResourceCleanupHarness();
      window.__resourceCleanupHarness.installResourceCleanupInstrumentation();
    });
    await page.waitForTimeout(100);

    for (const id of ['Aurora', 'FluidGlass', 'Lanyard']) {
      const before = await page.evaluate(() => window.__resourceCleanupHarness.getResourceCleanupSnapshot());
      await page.evaluate(fixtureId => window.__resourceCleanupHarness.mountResourceCleanupFixture(fixtureId), id);
      await page.waitForFunction(
        ({ fixtureId, programs }) =>
          document.querySelector(`[data-resource-cleanup-host="${fixtureId}"] canvas`) &&
          window.__resourceCleanupHarness.getResourceCleanupSnapshot().gl.createProgram > programs,
        { fixtureId: id, programs: before.gl.createProgram }
      );
      await page.waitForTimeout(120);
      const mounted = await page.evaluate(() => window.__resourceCleanupHarness.getResourceCleanupSnapshot());
      await page.evaluate(fixtureId => window.__resourceCleanupHarness.unmountResourceCleanupFixture(fixtureId), id);
      await page.waitForTimeout(100);
      const after = await page.evaluate(() => window.__resourceCleanupHarness.getResourceCleanupSnapshot());

      let allocations = 0;
      for (const resource of ['Program', 'Shader', 'Buffer', 'VertexArray', 'Texture', 'Framebuffer']) {
        const created = mounted.gl[`create${resource}`] - before.gl[`create${resource}`];
        allocations += created;
        const priorIds = new Set(before.liveResources[resource].map(handle => handle.id));
        const remaining = after.liveResources[resource].filter(handle => !priorIds.has(handle.id));
        const rendererOwned =
          id === 'Lanyard'
            ? {
                Texture: { marker: 'new WebGLState', maximum: 4 },
                Framebuffer: { marker: 'new WebGLRenderer', maximum: 3 }
              }[resource]
            : null;
        if (rendererOwned) {
          const internalHandles = remaining.filter(handle => handle.stack.includes(rendererOwned.marker));
          assert.equal(
            internalHandles.length,
            remaining.length,
            `Lanyard leaves no owned ${resource} undisposed: ${JSON.stringify(remaining)}`
          );
          assert.ok(
            remaining.length <= rendererOwned.maximum,
            `Three.js internal ${resource} count is reviewed (${remaining.length})`
          );
        } else {
          assert.deepEqual(remaining, [], `${id} releases its ${resource} handles`);
        }
      }
      assert.ok(allocations > 0, `${id} allocated observable WebGL resources`);
      assert.equal(after.raf.pending, before.raf.pending, `${id} leaves no animation frame pending`);
      assert.deepEqual(
        after.listeners.activeDetails,
        before.listeners.activeDetails,
        `${id} removes global and canvas listeners`
      );
      assert.equal(
        after.listeners.added - before.listeners.added,
        after.listeners.removed - before.listeners.removed,
        `${id} balances event listener registrations`
      );
      for (const [name, mountedObservers] of Object.entries(mounted.observers)) {
        const prior = before.observers[name] || { created: 0, disconnected: 0 };
        const final = after.observers[name] || { created: 0, disconnected: 0 };
        assert.equal(
          final.disconnected - prior.disconnected,
          mountedObservers.created - prior.created,
          `${id} disconnects every ${name}`
        );
      }
      assert.deepEqual(pageErrors, [], `${id} has no browser runtime errors`);
    }
    log('Aurora, FluidGlass and Lanyard release observed WebGL, frame, observer and listener resources on unmount');
  } finally {
    await context.close();
  }
}

function createDependencyFixture() {
  let state = initial();
  const journal = [];
  const apply = action => {
    const next = update(state, action);
    assert.notEqual(next, state, `dependency fixture action accepted: ${action.type}`);
    state = next;
    journal.push(action);
  };
  const saveRegistryAsset = ({ id, sourceId, name, role, props = {} }) => {
    const source = sourceRecord(sourceId, 'JS-CSS');
    assert.ok(source, `${sourceId} JS-CSS registry record exists`);
    apply({
      type: 'saveReferenceAsset',
      id,
      sourceId,
      name,
      variant: source.sourceVariant,
      sourceVersion: source.sourceVersion,
      integrity: source.integrity,
      sourceSnapshot: source.sourceSnapshot,
      roles: [role],
      props
    });
  };

  apply({ type: 'start', name: '独立依赖验收', projectType: '作品集' });
  saveRegistryAsset({
    id: 'id-matter',
    sourceId: 'TextAnimations/FallingText',
    name: 'Matter 标题',
    role: 'heading',
    props: { text: 'Matter.js 标题' }
  });
  saveRegistryAsset({ id: 'id-three', sourceId: 'Components/Lanyard', name: 'Three 卡片', role: 'card' });
  apply({
    type: 'saveAsset',
    id: 'id-gsap-child',
    sourceId: 'local/heading',
    name: 'GSAP 标题',
    value: 'GSAP wrapper'
  });
  apply({ type: 'continue' });
  saveRegistryAsset({
    id: 'id-gsap-motion',
    sourceId: 'Animations/AnimatedContent',
    name: 'GSAP 入场',
    role: 'heading'
  });
  apply({ type: 'continue' });
  apply({ type: 'addPage', id: 'id-dependency-page', name: '依赖组合' });
  apply({ type: 'addPage', id: 'id-lanyard-page', name: '3D 预览' });

  const slots = [
    {
      pageId: 'id-dependency-page',
      id: 'id-matter-slot',
      name: 'Matter heading',
      role: 'heading',
      componentId: 'id-matter',
      animationIds: []
    },
    {
      pageId: 'id-lanyard-page',
      id: 'id-three-slot',
      name: 'Three card',
      role: 'card',
      componentId: 'id-three',
      animationIds: []
    },
    {
      pageId: 'id-dependency-page',
      id: 'id-gsap-slot',
      name: 'GSAP heading',
      role: 'heading',
      componentId: 'id-gsap-child',
      animationIds: ['id-gsap-motion']
    }
  ];
  for (const slot of slots) {
    apply({ type: 'addSlot', pageId: slot.pageId, id: slot.id, name: slot.name, role: slot.role });
    apply({
      type: 'plan',
      slotId: slot.id,
      id: `id-plan-${slot.id}`,
      name: '依赖验收方案',
      componentId: slot.componentId,
      animationIds: slot.animationIds
    });
  }
  apply({ type: 'continue' });
  assert.equal(state.stage, 4);
  return { state, journal };
}

try {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.WORKBENCH_CHROME ? { executablePath: process.env.WORKBENCH_CHROME } : {})
  });
  const sandboxHistory = workbenchHistory({ root: path.join(temp, 'projects'), deniedRoot: root, tempRoot: temp });
  vite = await createServer({
    ...config,
    configFile: false,
    root,
    cacheDir: path.join(temp, 'vite-cache'),
    logLevel: 'warn',
    plugins: config.plugins
      .filter(p => !['workbench-local-history', 'front-series-workspace-service'].includes(p?.name))
      .concat(sandboxHistory),
    server: { ...config.server, watch: null, preTransformRequests: false, port: 0, host: '127.0.0.1', open: false }
  });
  await vite.listen();
  const context = await browser.newContext({
    viewport: { width: 1300, height: 900 },
    acceptDownloads: true,
    reducedMotion: 'reduce'
  });
  const page = await context.newPage();
  page.setDefaultTimeout(180000);
  page.on('pageerror', e => {
    errors.push(e.message);
    console.error('BROWSER ERROR', e.message);
  });
  page.on('requestfailed', r => {
    if (r.url().includes('/src/content/')) console.error('MODULE REQUEST FAILED', r.url(), r.failure()?.errorText);
  });
  const log = message => console.log('E2E · ' + message);
  const url = 'http://127.0.0.1:' + vite.httpServer.address().port + '/asset-wizard';
  const button = (name, within = page) => within.getByRole('button', { name, exact: true });
  const step = n => page.getByRole('navigation', { name: '主流程' }).getByRole('button').nth(n);
  await verifySavedAssetPagination(browser, url, log);
  const history = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: '项目 Git 历史' }) })
    .first();
  const compare = page.locator('.wb-candidate');
  const board = page.locator('.wb-board');
  const recover = page.locator('summary', { hasText: '本地草稿与恢复' });
  let gitHealthAvailable = false;
  await page.route('**/__workbench/health', route =>
    gitHealthAvailable
      ? route.continue()
      : route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ ok: false }) })
  );
  log('loading isolated workbench');
  await page.goto(new URL('/', url).href, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByRole('heading', { name: '我的项目', exact: true }).waitFor();
  await page.waitForFunction(() => document.title === 'Front-Series — 设计素材工作台');
  await page.locator('.wb-brand-mark').waitFor();
  await verifyHighCostPreviewTeardown(url, browser, log);
  await page.locator('.wb-dashboard-actions').getByRole('button', { name: '新建项目', exact: true }).click();
  await page.locator('.wb-setup').waitFor();
  assert.ok(await step(3).isDisabled());
  log('desktop/mobile layout and initial gates checked');
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: path.join(temp, 'phone.png') });
  await page.setViewportSize({ width: 1300, height: 900 });
  await page.locator('.wb-project-name input').fill('工作台验收');
  const portfolioType = page.getByRole('radio', { name: '选择项目类型：作品集', exact: true });
  await portfolioType.check();
  assert.equal(await portfolioType.isChecked(), true);
  await page.setViewportSize({ width: 320, height: 844 });
  assert.equal(await page.locator('.wb-project-type-card').count(), PROJECT_TYPE_OPTIONS.length);
  const educationType = page.getByRole('radio', { name: '选择项目类型：教育科技', exact: true });
  const eventType = page.getByRole('radio', { name: '选择项目类型：活动策划', exact: true });
  assert.equal(await educationType.isVisible(), true);
  assert.equal(await eventType.isVisible(), true);
  await educationType.check();
  assert.equal(await educationType.isChecked(), true);
  await portfolioType.check();
  assert.equal(await portfolioType.isChecked(), true);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.equal(
    await page
      .locator('.wb-project-type-grid')
      .evaluate(grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length),
    2
  );
  await page.screenshot({ path: path.join(temp, 'project-setup-phone.png') });
  await page.setViewportSize({ width: 1300, height: 900 });
  await button('进入组件选择 →').click();
  const gallery = page.getByRole('region', { name: '组件画廊' });
  const cards = gallery.getByRole('article');
  const columns = () =>
    gallery.locator('.wb-gallery-grid').evaluate(grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length);
  await cards.first().waitFor();
  assert.equal(await cards.count(), 6);
  assert.equal(await compare.count(), 0);
  for (const [width, expectedColumns] of [
    [1300, 3],
    [768, 2],
    [390, 1]
  ]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(await columns(), expectedColumns);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await page.screenshot({ path: path.join(temp, 'gallery-phone.png') });
  await page.setViewportSize({ width: 1300, height: 900 });
  const search = gallery.getByRole('searchbox', { name: '搜索目录' });
  await button('下一页', gallery).click();
  await gallery.getByText('7–12 / 182 件素材', { exact: true }).waitFor();
  await search.fill('Star Border');
  const star = gallery.getByRole('article', { name: 'Star Border', exact: true });
  await button('收藏 Star Border', star).click();
  await gallery.getByRole('button', { name: /我的收藏/ }).click();
  assert.equal(await cards.count(), 1);
  await button('取消收藏 Star Border', star).click();
  await button('查看全部素材', gallery).click();
  assert.equal(await cards.count(), 6);
  log('gallery covers, filters, pagination, favorites and three breakpoints verified');

  let blocked = 0;
  const starRequest = url => url.pathname.endsWith('/StarBorder/StarBorder.jsx');
  await page.route(starRequest, route => {
    blocked++;
    return route.abort();
  });
  await button('预览并配置 Star Border', star).click();
  await page.getByText('此候选未能加载', { exact: true }).waitFor();
  assert.ok(blocked > 0);
  const left = compare.filter({ has: page.getByRole('heading', { name: 'SpotlightCard', exact: true }) });
  await left.getByLabel('显示文字').fill('保留的卡片参数');
  await page.unroute(starRequest);
  await button('单独重试').click();
  await compare
    .filter({ has: page.getByRole('heading', { name: 'StarBorder', exact: true }) })
    .locator('.star-border')
    .waitFor();
  assert.equal(await left.getByLabel('显示文字').inputValue(), '保留的卡片参数');
  log('failed preview retried without losing the other candidate’s draft');

  await search.fill('Gradient Text');
  const gradientCard = gallery.getByRole('article', { name: 'Gradient Text', exact: true });
  await button('预览并配置 Gradient Text', gradientCard).click();
  const gradient = compare.filter({ has: page.getByRole('heading', { name: 'GradientText', exact: true }) });
  const assetName = '标题组件' + 'ResponsiveAsset'.repeat(9).slice(0, 116);
  await gradient.getByLabel('资产名称').fill(assetName);
  await button('保存为独立资产', gradient).click();
  const savedAsset = page
    .getByRole('region', { name: '已保存资产' })
    .getByRole('listitem')
    .filter({ hasText: '标题组件' });
  await button('编辑', savedAsset).click();
  for (const width of [768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const text of [savedAsset.locator('strong'), compare.locator('h3')]) {
      assert.ok(
        await text.evaluate(el => {
          const container = el.closest('li,article');
          const range = document.createRange();
          range.selectNodeContents(el);
          const bounds = range.getBoundingClientRect(),
            frame = container.getBoundingClientRect();
          return bounds.left >= frame.left - 1 && bounds.right <= frame.right + 1;
        }),
        `long asset name stays inside its card at ${width}px`
      );
    }
  }
  await page.setViewportSize({ width: 1300, height: 900 });
  await compare.getByLabel('显示文字').fill('最终的真实标题');
  await button('应用修改').click();
  assert.equal(await savedAsset.count(), 1);
  await gradientCard.getByText('版本和配置', { exact: true }).click();
  await gradientCard.getByLabel('分发版本').selectOption('TS-TW');
  await button('保存资产', gradientCard).click();
  const variantRow = page.getByRole('listitem').filter({ hasText: 'GradientText-TS-TW' });
  await button('编辑', variantRow).click();
  await compare.getByLabel('默认内容', { exact: true }).fill('已绑定的 TS 渐变');
  await compare.getByLabel('angle', { exact: true }).fill('135');
  await button('应用修改').click();
  await search.fill('Circular Text');
  const exportCard = gallery.getByRole('article', { name: 'Circular Text', exact: true });
  await exportCard.getByText('版本和配置', { exact: true }).click();
  await button('保存资产', exportCard).click();
  await button('完成资产选择 →').click();
  await page.locator('.wb-compare > summary').click();
  await compare.first().getByLabel('资产名称').fill('入场');
  await button('保存为独立资产', compare.first()).click();
  const motions = page.getByRole('region', { name: '动效画廊' });
  await motions.getByRole('searchbox').fill('Glare Hover');
  const glare = motions.getByRole('article', { name: 'Glare Hover', exact: true });
  await glare.getByText('版本和配置', { exact: true }).click();
  await button('保存资产', glare).click();
  await button('完成资产选择 →').click();
  log('variant-specific gradient parameters, export-only component and motions saved');

  await page.getByLabel('页面名称', { exact: true }).fill('首页');
  await button('+ 新增页面').click();
  await button('+ 添加槽位').click();
  await button('手机').click();
  await page.getByLabel('x 百分比').fill('7');
  await button('平板').click();
  await page.getByLabel('x 百分比').fill('12');
  await button('桌面').click();
  assert.equal(await page.getByLabel('x 百分比').inputValue(), '5');
  await button('绑定方案…').click();
  const binding = page.getByRole('region', { name: '绑定方案' });
  await binding.getByLabel('方案名', { exact: true }).fill('主方案');
  await binding.getByLabel('组件', { exact: true }).selectOption({ label: assetName });
  await binding.getByLabel('入场', { exact: true }).check();
  await button('保存方案', binding).click();
  await binding.getByLabel('正在编辑', { exact: true }).selectOption('');
  await binding.getByLabel('方案名', { exact: true }).fill('备选方案');
  const pickComponent = binding.getByLabel('组件', { exact: true });
  assert.ok(
    await pickComponent
      .getByRole('option', { name: /Circular Text.*仅可导出/ })
      .evaluate(option => option.matches(':disabled'))
  );
  await pickComponent.selectOption({ label: 'Gradient Text · TS-TW 分发（JS-CSS 本地预览）' });
  await binding.getByLabel('Glare Hover', { exact: true }).check();
  await button('保存方案', binding).click();
  await button('关闭', binding).click();
  assert.match(await page.locator('.wb-slot').first().locator('small').innerText(), /可直接预览/);
  await button('复制当前页').click();
  await page.getByLabel('槽位角色').selectOption('search');
  await button('+ 添加槽位').click();
  await page.getByLabel('槽位角色').selectOption('heading');
  await button('+ 添加槽位').click();
  await button('首页').click();
  await button('进入最终装配 →').click();
  const renderedPreview = board.locator('.gradient-text__content').filter({ hasText: '已绑定的 TS 渐变' });
  await renderedPreview.waitFor();
  assert.equal(await renderedPreview.innerText(), '已绑定的 TS 渐变', 'saving the scheme is sufficient to preview it');
  await button('首页 副本').click();
  const assembledText = board.locator('.glare-hover .gradient-text__content');
  await assembledText.waitFor();
  assert.equal(await assembledText.innerText(), '已绑定的 TS 渐变');
  const paint = await assembledText.evaluate(el => getComputedStyle(el).backgroundImage);
  assert.match(paint, /gradient\(135deg/);
  assert.equal(await board.locator('.glare-hover__glare > .glare-hover__band').count(), 1);
  assert.equal(await board.locator('.wb-install-preview').count(), 0);
  assert.deepEqual((await board.locator('.wb-output.wb-placeholder').allInnerTexts()).sort(), [
    '搜索框\n暂不可预览：尚未保存组件方案',
    '标题\n暂不可预览：尚未保存组件方案'
  ]);
  await button('首页').click();
  log('saved plans render directly and unbound slots remain explicit placeholders');

  await step(3).click();
  const longPageName = 'W'.repeat(120);
  await page.getByLabel('页面名称', { exact: true }).fill(longPageName);
  await button('+ 新增页面').click();
  await button('+ 添加槽位').click();
  await button('手机').click();
  await page.getByLabel('w 百分比').fill('12');
  await page.getByLabel('h 百分比').fill('8');
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [device, expectedRatio] of [
      ['桌面', 16 / 10],
      ['平板', 3 / 4],
      ['手机', 390 / 844]
    ]) {
      await button(device).click();
      const ratio = await page.locator('.wb-board').evaluate(element => {
        const bounds = element.getBoundingClientRect();
        return bounds.width / bounds.height;
      });
      assert.ok(Math.abs(ratio - expectedRatio) < 0.02, `${device} preview keeps its device ratio at ${width}px`);
    }
    await button('手机').click();
    const layout = await page.evaluate(() => {
      const list = document.querySelector('.wb-page-list');
      const name = [...list.querySelectorAll('button')].find(item => item.textContent === 'W'.repeat(120));
      const box = document.querySelector('.wb-slot');
      const drag = box?.querySelector('.wb-drag');
      return {
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: innerWidth,
        listWidth: list.getBoundingClientRect().width,
        pageNameWidth: name?.getBoundingClientRect().width || 0,
        pageNameOverflow: name ? getComputedStyle(name).textOverflow : '',
        slotCompact: box?.classList.contains('is-compact') || false,
        slotStatusHidden: drag ? getComputedStyle(drag.querySelector('small')).display === 'none' : false,
        boardBounds: document.querySelector('.wb-board').getBoundingClientRect().toJSON(),
        slotBounds: drag?.getBoundingClientRect().toJSON()
      };
    });
    assert.ok(layout.documentWidth <= layout.viewportWidth, `canvas horizontally overflows at ${width}px`);
    assert.ok(layout.pageNameWidth <= layout.listWidth, `long page title exceeds its list at ${width}px`);
    assert.equal(layout.pageNameOverflow, 'ellipsis');
    assert.equal(layout.slotCompact, true, 'minimum-sized phone slot should use compact content');
    assert.equal(layout.slotStatusHidden, true, 'compact slots should hide secondary status text');
    assert.ok(
      Math.abs(layout.boardBounds.width / layout.boardBounds.height - 390 / 844) < 0.02,
      'phone preview keeps a 390:844 device ratio'
    );
    const slot = page.locator('.wb-slot').first();
    const smallName = await slot.locator('.wb-drag b').boundingBox();
    const drag = layout.slotBounds;
    assert.ok(smallName && drag && smallName.x >= drag.x && smallName.x + smallName.width <= drag.x + drag.width + 1);
  }
  page.once('dialog', dialog => dialog.accept());
  await button('删除当前页').click();
  await button('首页').click();
  await page.setViewportSize({ width: 1300, height: 900 });
  await button('进入最终装配 →').click();

  if ((await history.getAttribute('open')) === null) await history.locator('summary').click();
  await history.getByRole('status').filter({ hasText: '本机 Git 服务未就绪' }).waitFor();
  gitHealthAvailable = true;
  await button('重新连接', history).click();
  await history.getByRole('status').filter({ hasText: '项目 Git 已连接' }).waitFor();
  log('local Git helper health failure and retry recovery verified');
  await history.getByLabel('检查点名称').fill('成品');
  await button('查看设计差异', history).click();
  await history.locator('pre').filter({ hasText: 'project.json' }).waitFor();
  await button('保存检查点', history).click();
  await history.locator('li').filter({ hasText: '成品' }).waitFor();
  log('Git baseline, optimistic sync and checkpoint verified');
  const dl = page.waitForEvent('download');
  await button('导出完整 ZIP 素材包').click();
  const file = path.join(temp, 'project.zip');
  await (await dl).saveAs(file);
  const bytes = await fs.readFile(file);
  const saved = await readPackage(bytes);
  assert.equal(saved.state.pages.length, 2);
  assert.equal(Object.values(saved.state.layouts)[0].phone.x, 7);
  log('ZIP archive round-trip verified');
  await step(1).click();
  await button('编辑', page.locator('.wb-asset-list li').filter({ hasText: '标题组件' })).click();
  await compare.getByLabel('显示文字').fill('恢复前的修改');
  await button('应用修改').click();
  await button('保护并恢复', history.locator('li').filter({ hasText: '成品' })).click();
  await history.getByText('已保护当前设计并恢复所选版本', { exact: true }).waitFor();
  await board.locator('.gradient-text__content').filter({ hasText: '已绑定的 TS 渐变' }).waitFor();
  await page.reload();
  await page.getByRole('heading', { name: '我的项目', exact: true }).waitFor();
  await page.locator('.wb-project-open').filter({ hasText: '工作台验收' }).click();
  await board.locator('.gradient-text__content').filter({ hasText: '已绑定的 TS 渐变' }).waitFor();
  await recover.click();
  await page.locator('input[type=file]').setInputFiles(file);
  await page.getByText('已作为独立草稿导入', { exact: true }).waitFor();
  await board.locator('.gradient-text__content').filter({ hasText: '已绑定的 TS 渐变' }).waitFor();
  await page.locator('input[type=file]').setInputFiles({
    name: 'malformed.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"schemaVersion":2,')
  });
  await page.getByText('无法读取项目 JSON，请检查文件格式。', { exact: true }).waitFor();
  await board.locator('.gradient-text__content').filter({ hasText: '已绑定的 TS 渐变' }).waitFor();
  assert.equal(
    await page.locator('details').filter({ has: page.locator('summary', { hasText: /只读原始版本归档/ }) }).count(),
    0,
    'a malformed import does not create an archive or replace the current project'
  );
  log('malformed JSON import preserves the active draft and archive state');
  const v1 = JSON.stringify({ schemaVersion: 1, journal: [{ type: 'start', name: '旧项目', projectType: '作品集' }] });
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'legacy.json', mimeType: 'application/json', buffer: Buffer.from(v1) });
  await button('迁移为新副本').click();
  if ((await recover.evaluate(e => e.parentElement.open)) === false) await recover.click();
  await page.getByText('已归档原始 JSON，并创建使用当前 registry revision 的独立迁移副本。').waitFor();
  const archivePanel = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: /只读原始版本归档/ }) })
    .last();
  await archivePanel.locator('summary').click();
  await archivePanel.getByRole('button', { name: /下载原始 JSON/ }).waitFor();
  log('JSON/ZIP import and deliberate v1 migration verified');
  const archivedSource = sourceRecord('TextAnimations/GradientText', 'JS-TW');
  const archivedRevision = 'e'.repeat(40);
  const archivedSnapshot = {
    ...archivedSource.sourceSnapshot,
    sourceVersion: archivedRevision,
    integrity: 'a'.repeat(64)
  };
  const archivedProject = JSON.stringify({
    schemaVersion: 2,
    journal: [
      { type: 'start', name: '历史 registry 项目', projectType: '作品集' },
      {
        type: 'saveReferenceAsset',
        id: 'id-archived-gradient',
        sourceId: archivedSource.sourceId,
        name: '历史渐变资产',
        variant: archivedSource.sourceVariant,
        sourceVersion: archivedRevision,
        integrity: archivedSnapshot.integrity,
        sourceSnapshot: archivedSnapshot,
        roles: ['heading']
      }
    ]
  });
  if (!(await recover.evaluate(element => element.parentElement.open))) await recover.click();
  await page.locator('input[type=file]').setInputFiles({
    name: 'archived-registry.json',
    mimeType: 'application/json',
    buffer: Buffer.from(archivedProject)
  });
  await page.getByText('已作为独立草稿导入', { exact: true }).waitFor();
  const historicalRow = page.locator('.wb-saved .wb-asset-list li').filter({ hasText: '历史渐变资产' });
  await button('编辑', historicalRow).click();
  const historicalEditor = page.locator('.wb-saved .wb-candidate');
  await historicalEditor.getByText('这是保留的旧 registry 版本', { exact: false }).waitFor();
  assert.equal(await historicalEditor.locator('.wb-props-form').count(), 0);
  await button('查看当前版本并另存', historicalEditor).click();
  const currentCard = gallery.locator('[data-source="TextAnimations/GradientText"]');
  await currentCard.waitFor();
  await currentCard.getByRole('button', { name: '保存资产', exact: true }).click();
  await currentCard.locator('.wb-tile-notice').filter({ hasText: '已保存 GradientText-JS-CSS' }).waitFor();
  assert.equal(await page.locator('.wb-saved .wb-asset-list li').count(), 2);
  await page
    .locator('.wb-saved .wb-asset-list li')
    .filter({ hasText: '历史渐变资产' })
    .getByRole('button', { name: '编辑' })
    .click();
  assert.equal(await page.locator('.wb-saved .wb-candidate .wb-props-form').count(), 0);
  log('archived registry asset stays read-only and current version saves separately');
  console.log(
    'PASS browser: desktop + phone, pair/edit, two-page layout, explicit plans, protected Git restore, ZIP import and migration'
  );
  const app = path.join(temp, 'app');
  for (const [name, content] of Object.entries(unzipSync(bytes))) {
    if (!name.startsWith('app/')) continue;
    const target = path.join(temp, name);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content);
  }
  const npm = process.env.npm_execpath;
  if (!npm) throw Error('Run via npm run test:workbench:e2e');
  await run(['install-assets.mjs', path.join(root, 'public', 'r')], app);
  await run([npm, 'install', '--ignore-scripts', '--no-audit', '--no-fund'], app);
  await run([npm, 'run', 'build'], app);
  const site = JSON.parse(await fs.readFile(path.join(app, 'src/site.json'), 'utf8'));
  assert.equal(site.assets[site.pages[1].slots[0].render.component].registryId, 'GradientText-TS-TW');
  assert.equal(site.pages[1].slots[1].render, null);
  const gradientChunk = (await fs.readdir(path.join(app, 'dist', 'assets'))).find(
    name => name.startsWith('GradientText-') && name.endsWith('.js')
  );
  assert.ok(gradientChunk, 'registry implementation has a standalone production chunk');
  await page.route('**/assets/' + gradientChunk, route => route.abort());
  delivered = await preview({ configFile: false, root: app, preview: { host: '127.0.0.1', port: 0 } });
  await page.goto('http://127.0.0.1:' + delivered.httpServer.address().port);
  const assetFailure = page.getByRole('alert').filter({ hasText: '加载失败' }).first();
  await assetFailure.waitFor();
  const retryFailedAsset = assetFailure.getByRole('button', { name: '刷新后重试', exact: true });
  await retryFailedAsset.waitFor();
  await page.unroute('**/assets/' + gradientChunk);
  const reloaded = page.waitForLoadState('domcontentloaded');
  await retryFailedAsset.click();
  await reloaded;
  await page.locator('.board .node:not(.empty)').getByText('已绑定的 TS 渐变', { exact: true }).first().waitFor();
  await button('首页 副本').click();
  await page.getByRole('heading', { name: '首页 副本', exact: true }).waitFor();
  await page.locator('.board .node:not(.empty)').getByText('已绑定的 TS 渐变', { exact: true }).first().waitFor();
  assert.deepEqual((await page.locator('.board .node.empty').allInnerTexts()).sort(), [
    '搜索框 · 未绑定',
    '标题 · 未绑定'
  ]);
  await checkDeliveredBoard(page, 'section.board');
  await page.setContent(staticPreview(saved.state));
  await checkDeliveredBoard(page, 'section > main');
  assert.deepEqual(errors, []);
  console.log('PASS standalone ZIP: JS-CSS, TS-TW and explicit empty slot rendered');

  const metricsExample = assemblyExamples.find(example => example.id === 'metrics');
  assert.ok(metricsExample, '经营看板 example is registered');
  const metricsDraft = metricsExample.create();
  const metricsBytes = exportPackage(metricsDraft.state, metricsDraft.journal);
  assert.deepEqual((await readPackage(metricsBytes)).state, metricsDraft.state);
  const metricsApp = path.join(temp, 'metrics-app');
  for (const [name, content] of Object.entries(unzipSync(metricsBytes))) {
    if (!name.startsWith('app/')) continue;
    const target = path.join(metricsApp, name.slice('app/'.length));
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content);
  }
  await run(['install-assets.mjs', path.join(root, 'public', 'r')], metricsApp);
  await run([npm, 'install', '--ignore-scripts', '--no-audit', '--no-fund'], metricsApp);
  await run([npm, 'run', 'build'], metricsApp);
  const metricsSite = JSON.parse(await fs.readFile(path.join(metricsApp, 'src/site.json'), 'utf8'));
  assert.deepEqual(
    metricsSite.pages.map(item => item.name),
    ['经营总览', '渠道表现']
  );
  assert.equal(Object.keys(metricsSite.assets).length, metricsExample.assetCount);
  const metricsBundleNames = (await fs.readdir(path.join(metricsApp, 'dist', 'assets'))).filter(
    name => name.endsWith('.js') && !name.startsWith('index-')
  );
  assert.ok(metricsBundleNames.some(name => name.startsWith('ShinyText-')));
  assert.ok(metricsBundleNames.some(name => name.startsWith('SquishSwitch-')));
  const loadedMetricsBundles = new Set();
  page.on('request', request => {
    const name = path.basename(new URL(request.url()).pathname);
    if (metricsBundleNames.includes(name)) loadedMetricsBundles.add(name);
  });
  metricsDelivered = await preview({ configFile: false, root: metricsApp, preview: { host: '127.0.0.1', port: 0 } });
  await page.goto('http://127.0.0.1:' + metricsDelivered.httpServer.address().port);
  await page.getByRole('heading', { name: '经营总览', exact: true }).waitFor();
  await page.locator('.board .node:not(.empty)').getByText('本周经营总览', { exact: true }).first().waitFor();
  const overviewBundles = new Set(loadedMetricsBundles);
  assert.ok(overviewBundles.size < metricsBundleNames.length, 'inactive page assets are not loaded on the overview');
  assert.equal(
    [...overviewBundles].some(name => name.startsWith('ShinyText-') || name.startsWith('SquishSwitch-')),
    false
  );
  const metricsSearch = page.getByRole('searchbox', { name: '搜索内容' });
  await metricsSearch.fill('渠道表现');
  await metricsSearch.press('Enter');
  const metricsResults = page.getByRole('region', { name: '页面搜索结果' });
  await metricsResults.getByRole('button', { name: '渠道表现', exact: true }).click();
  await page.getByRole('heading', { name: '渠道表现', exact: true }).waitFor();
  await page.getByText('自然搜索 · 41.2% · 访问占比 +6.8%', { exact: true }).waitFor();
  const channelSwitch = page.getByRole('switch', { name: '显示渠道对比' });
  await channelSwitch.click();
  assert.equal(await channelSwitch.getAttribute('aria-checked'), 'true');
  assert.ok([...loadedMetricsBundles].some(name => name.startsWith('ShinyText-')));
  assert.ok([...loadedMetricsBundles].some(name => name.startsWith('SquishSwitch-')));
  assert.ok(loadedMetricsBundles.size > overviewBundles.size, 'navigating loads the second page implementations');
  assert.equal(await page.locator('.board .node.empty').count(), 0);
  await checkDeliveredBoard(page, 'section.board');
  assert.deepEqual(errors, []);
  console.log('PASS metrics ZIP: install, Vite build, search navigation and interactive channel switch');

  await browser.close();
  browser = undefined;
  const dependencyFixture = createDependencyFixture();
  const dependencyBytes = exportPackage(dependencyFixture.state, dependencyFixture.journal);
  assert.deepEqual((await readPackage(dependencyBytes)).state, dependencyFixture.state);
  const dependencyApp = path.join(temp, 'registry-dependency-app');
  for (const [name, content] of Object.entries(unzipSync(dependencyBytes))) {
    if (!name.startsWith('app/')) continue;
    const target = path.join(dependencyApp, name.slice('app/'.length));
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, content);
  }
  const dependencyPackage = JSON.parse(await fs.readFile(path.join(dependencyApp, 'package.json'), 'utf8'));
  assert.equal(dependencyPackage.dependencies['matter-js'], '^0.20.0');
  assert.equal(dependencyPackage.dependencies.three, '^0.180.0');
  assert.equal(dependencyPackage.dependencies.gsap, '^3.13.0');
  assert.equal(Object.hasOwn(dependencyPackage.devDependencies, '@tailwindcss/vite'), false);
  assert.equal(Object.hasOwn(dependencyPackage.devDependencies, 'tailwindcss'), false);
  const dependencySite = JSON.parse(await fs.readFile(path.join(dependencyApp, 'src/site.json'), 'utf8'));
  assert.deepEqual(
    dependencySite.pages.map(item => item.name),
    ['依赖组合', '3D 预览']
  );
  assert.deepEqual(
    dependencySite.pages.map(page => page.slots.some(slot => slot.render.component === 'id-three')),
    [false, true]
  );
  assert.deepEqual(
    Object.values(dependencySite.assets)
      .filter(asset => asset.registryId)
      .map(asset => asset.registryId)
      .sort(),
    ['AnimatedContent-JS-CSS', 'FallingText-JS-CSS', 'Lanyard-JS-CSS']
  );
  assert.equal(dependencySite.assets['id-gsap-motion'].kind, 'animation');
  assert.equal(dependencySite.assets['id-gsap-motion'].wraps, true);
  await run(['install-assets.mjs', path.join(root, 'public', 'r')], dependencyApp);
  for (const file of [
    'FallingText-JS-CSS/FallingText.css',
    'Lanyard-JS-CSS/Lanyard.css',
    'AnimatedContent-JS-CSS/AnimatedContent/AnimatedContent.jsx'
  ]) {
    await fs.access(path.join(dependencyApp, 'src', 'vendor', file));
  }
  await run([npm, 'install', '--ignore-scripts', '--no-audit', '--no-fund'], dependencyApp);
  await run([npm, 'run', 'build'], dependencyApp);
  const dependencyDist = path.join(dependencyApp, 'dist');
  const bundleNames = await fs.readdir(path.join(dependencyDist, 'assets'));
  const jsBundles = bundleNames.filter(name => name.endsWith('.js'));
  const html = await fs.readFile(path.join(dependencyDist, 'index.html'), 'utf8');
  const entrySrc = html.match(/<script[^>]+src="([^"]+)"/)?.[1];
  assert.ok(entrySrc, 'production HTML references its entry bundle');
  const entryFile = path.join(dependencyDist, entrySrc.replace(/^\.\//, '').replace(/^\//, ''));
  const entrySize = (await fs.stat(entryFile)).size;
  assert.ok(entrySize < 500_000, `initial JS entry is below 500 kB (${entrySize} bytes)`);
  assert.ok(jsBundles.length >= 4, `registry implementations split into lazy chunks (${jsBundles.length} JS bundles)`);
  const lanyardBundle = jsBundles.find(name => name.startsWith('Lanyard-'));
  assert.ok(lanyardBundle, 'the Three-backed registry implementation has its own chunk');
  console.log(
    `PASS standalone ZIP: CSS targets, Matter, Three and GSAP production-built; entry ${entrySize} bytes, ${jsBundles.length - 1} lazy JS chunks`
  );

  dependencyDelivered = await preview({
    configFile: false,
    root: dependencyApp,
    preview: { host: '127.0.0.1', port: 0 }
  });
  browser = await chromium.launch({
    headless: true,
    ...(process.env.WORKBENCH_CHROME ? { executablePath: process.env.WORKBENCH_CHROME } : {})
  });
  const dependencyPage = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const dependencyPageErrors = [];
  const loadedLanyardBundles = new Set();
  dependencyPage.on('pageerror', error => dependencyPageErrors.push(error.message));
  dependencyPage.on('request', request => {
    if (path.basename(new URL(request.url()).pathname) === lanyardBundle) loadedLanyardBundles.add(lanyardBundle);
  });
  await dependencyPage.goto('http://127.0.0.1:' + dependencyDelivered.httpServer.address().port);
  await dependencyPage.getByRole('heading', { name: '依赖组合', exact: true }).waitFor();
  await dependencyPage.locator('.board .node:not(.empty)').first().waitFor();
  assert.equal(loadedLanyardBundles.size, 0, 'the initial page does not download the Three-backed implementation');
  const lanyardRequest = dependencyPage.waitForRequest(
    request => path.basename(new URL(request.url()).pathname) === lanyardBundle
  );
  await dependencyPage.getByRole('button', { name: '3D 预览', exact: true }).click();
  await dependencyPage.getByRole('heading', { name: '3D 预览', exact: true }).waitFor();
  await lanyardRequest;
  await dependencyPage.locator('.board .node canvas').waitFor();
  assert.equal(loadedLanyardBundles.size, 1, 'navigating to the 3D page downloads Lanyard');
  assert.deepEqual(dependencyPageErrors, []);
  await browser.close();
  browser = undefined;
  console.log('PASS production export: Three/Lanyard stays unloaded until its page is opened, then renders');

  const soundRoot = path.join(temp, 'registry-dependency-install');
  await fs.mkdir(soundRoot, { recursive: true });
  const soundPlan = buildInstallPlan([sourceRecordByRegistryId('SoundPebble-JS')]);
  assert.deepEqual(
    soundPlan.map(record => record.registryId),
    ['SoundPebble-JS', 'SoundEngine-JS']
  );
  await fs.writeFile(
    path.join(soundRoot, 'install-assets.mjs'),
    `await (${installer})(${JSON.stringify(soundPlan)});\n`
  );
  await run(['install-assets.mjs', path.join(root, 'public', 'r')], soundRoot);
  for (const record of soundPlan) {
    await fs.access(path.join(soundRoot, 'src', 'vendor', record.registryId, ...record.entry.split('/')));
  }
  console.log('PASS registry dependency: SoundPebble recursively installed its pinned SoundEngine');
} finally {
  await browser?.close();
  if (metricsDelivered) await new Promise(r => metricsDelivered.httpServer.close(r));
  if (dependencyDelivered) await new Promise(r => dependencyDelivered.httpServer.close(r));
  if (delivered) await new Promise(r => delivered.httpServer.close(r));
  await vite?.close();
  console.log('Isolated acceptance artifacts:', temp);
}
