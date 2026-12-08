/* eslint-env node */
// Usage: npm run test:workbench:preview -- <built site directory> [screenshot directory]
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { verifyProjectShelf } from './workbench-shelf-layout.mjs';
import {
  verifyDraftReopen,
  verifyLegacyChoice,
  verifyLocalOnlyReopen,
  verifyPendingNavigation,
  verifyReadOnlyReopen,
  verifySnapshotOnlyShelf,
  verifyTwoTabDraft,
  verifyUndoToEmpty
} from './workbench-draft-e2e.mjs';
import { previewEntries } from '../src/tools/asset-wizard/previewEntries.generated.js';
import { exportPackage } from '../src/tools/asset-wizard/archive.js';
import { readPackage } from '../src/tools/asset-wizard/archiveReader.js';
import { restore } from '../src/tools/asset-wizard/model.js';
import { galleries } from '../src/tools/asset-wizard/galleryCatalog.js';
import { demoPhotos } from '../src/tools/asset-wizard/workbenchMedia.js';
import { assemblyExamples, createStudioExample } from '../src/tools/asset-wizard/studioExample.js';

const outDir = path.resolve(process.argv[2] || 'dist');
const shots = process.argv[3] && path.resolve(process.argv[3]);
const htmlEntries = (await fs.readdir(outDir)).filter(name => name.endsWith('.html')).sort();
assert.deepEqual(htmlEntries, ['index.html'], 'the standalone workbench build must expose one canonical index.html');
const rootFiles = await fs.readdir(outDir);
for (const name of ['r', 'rbp', 'og', 'center-stage.js', 'pro-manifest.json']) {
  assert.ok(!rootFiles.includes(name), `standalone build must not publish the catalogue's ${name}`);
}
const posters = new Set(
  Object.values(galleries).flatMap(gallery => gallery.entries.map(entry => path.basename(entry.poster)))
);
assert.deepEqual((await fs.readdir(path.join(outDir, 'assets/video'))).sort(), [...posters].sort());
assert.deepEqual(
  (await fs.readdir(path.join(outDir, 'assets/workbench'))).sort(),
  assemblyExamples.map(item => item.cover).sort()
);
assert.deepEqual((await fs.readdir(path.join(outDir, 'assets/demo'))).sort(), demoPhotos.map(([file]) => file).sort());
assert.deepEqual(
  await fs.readFile(path.join(outDir, 'licenses/react-bits.txt')),
  await fs.readFile(new URL('../LICENSE.md', import.meta.url))
);
const manifest = JSON.parse(await fs.readFile(path.join(outDir, 'workbench-previews.json'), 'utf8'));
assert.deepEqual(Object.keys(manifest).sort(), Object.keys(previewEntries).sort());
const files = new Set(Object.values(manifest).flatMap(entry => [entry.file, ...entry.css]));
await Promise.all([...files].map(async name => assert.ok((await fs.stat(path.join(outDir, name))).isFile(), name)));
if (shots) await fs.mkdir(shots, { recursive: true });
const server = await preview({ configFile: false, build: { outDir }, preview: { host: '127.0.0.1', port: 0 } });
const url = `http://127.0.0.1:${server.httpServer.address().port}/asset-wizard`;
const errors = [];
const scriptRequests = new WeakMap();
let browser;

async function freshPage({ openSetup = true } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const scripts = new Set();
  scriptRequests.set(page, scripts);
  page.on('request', request => {
    if (request.resourceType() === 'script') scripts.add(new URL(request.url()).pathname);
  });
  page.setDefaultTimeout(25000);
  page.on('pageerror', error => errors.push(error.message));
  await page.route(
    url => url.hostname !== '127.0.0.1',
    route => route.abort()
  );
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: '我的项目', exact: true }).waitFor();
  await page.waitForFunction(() => document.title === 'Front-Series — 设计素材工作台');
  await page.locator('.wb-brand-mark').waitFor();
  if (openSetup) {
    await page.locator('.wb-dashboard-actions').getByRole('button', { name: '新建项目', exact: true }).click();
    await page.locator('.wb-setup').waitFor();
  }
  return page;
}

async function screenshot(page, name, fullPage = false) {
  if (!shots) return;
  await page.evaluate(async () => {
    await document.fonts.ready;
    window.scrollTo({ top: 0, behavior: 'instant' });
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
  await page.screenshot({ path: path.join(shots, `${name}.png`), animations: 'disabled', fullPage });
}

async function enterGallery(page) {
  await page.locator('.wb-project-name input').fill('星野设计');
  await page.getByRole('radio', { name: '选择项目类型：创意工作室', exact: true }).check();
  await page.getByRole('button', { name: '进入组件选择 →', exact: true }).click();
  await page.getByRole('region', { name: '组件画廊', exact: true }).waitFor();
}

async function downloadAndRestore(page, button, filename) {
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
  assert.equal(file.suggestedFilename(), filename);
  return restore(await fs.readFile(await file.path(), 'utf8'), { enforceLibraryLimit: true });
}

async function verifyOfflineBackup(page) {
  // Fail writes in this disposable context only. Read-only storage stays available.
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Storage full', 'QuotaExceededError');
    };
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      if (args[1] === 'readwrite') throw new DOMException('Storage full', 'QuotaExceededError');
      return transaction.apply(this, args);
    };
  });
  await enterGallery(page);
  const backup = page.getByRole('alert').filter({ hasText: '当前更改尚未保存' });
  await backup.waitFor();
  const home = page.getByRole('link', { name: 'Front-Series 设计工作台主页', exact: true });
  const cancelled = page.waitForEvent('dialog').then(dialog => dialog.dismiss());
  await Promise.all([cancelled, home.click()]);
  assert.ok(await backup.isVisible(), 'cancelling navigation keeps the complete backup available');
  await page.context().setOffline(true);
  const saved = await downloadAndRestore(
    page,
    backup.getByRole('button', { name: '下载完整 JSON（含历史）' }),
    'project-backup.json'
  );
  assert.equal(saved.state.project.name, '星野设计');
  assert.equal(saved.state.stage, 1);
  assert.ok(saved.journal.some(action => action.type === 'start'));
  await page.locator('.wb-recovery > summary').click();
  const regular = await downloadAndRestore(
    page,
    page.getByRole('button', { name: '备份当前项目 JSON' }),
    'project.json'
  );
  assert.deepEqual(regular, saved);
}

async function checkCovers(page, width, height, columns, name) {
  await page.setViewportSize({ width, height });
  const grid = page.locator('.wb-gallery-grid');
  assert.equal(await grid.locator('article').count(), 6);
  assert.equal(await grid.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length), columns);
  await grid.locator('article').last().scrollIntoViewIfNeeded();
  const covers = grid.locator('.wb-cover img');
  assert.equal(await covers.count(), 6);
  await covers.evaluateAll(images => Promise.all(images.map(image => image.decode())));
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.mouse.move(1, 1);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (width === 390) {
    const first = await grid.locator('article').first().boundingBox();
    assert.ok(first && first.y + first.height <= height, 'First card should fit on the phone screen');
  }
  await screenshot(page, name);
}

async function verifyRetry(page, file, expectStyleRetry) {
  const target = url => url.pathname === '/' + file;
  await page.route(target, route => route.abort());
  await page.getByRole('button', { name: '预览并配置 Star Border', exact: true }).click();
  await page.getByText('此候选未能加载', { exact: true }).waitFor();
  const left = page
    .locator('.wb-compare .wb-candidate')
    .filter({ has: page.getByRole('heading', { name: 'SpotlightCard', exact: true }) });
  await left.getByLabel('显示文字').fill('保留编辑中的参数');
  await page.unroute(target);
  await Promise.all([
    page.waitForResponse(response => {
      const url = new URL(response.url());
      return target(url) && url.searchParams.has('wb-retry') && response.ok();
    }),
    page.getByRole('button', { name: '单独重试', exact: true }).click()
  ]);
  const right = page
    .locator('.wb-compare .wb-candidate')
    .filter({ has: page.getByRole('heading', { name: 'StarBorder', exact: true }) });
  await right.locator('.star-border').waitFor();
  assert.equal(await left.getByLabel('显示文字').inputValue(), '保留编辑中的参数');
  if (expectStyleRetry) {
    const position = await right.locator('.star-border__light').evaluate(canvas => getComputedStyle(canvas).position);
    assert.equal(position, 'absolute', 'the recovered stylesheet must style the mounted component');
  }
}

async function verifyNewExamples(page) {
  const button = (scope, name) => scope.getByRole('button', { name, exact: true });
  const board = page.locator('.wb-final');
  const home = page.getByRole('link', { name: 'Front-Series 设计工作台主页', exact: true });
  const examples = page.getByRole('region', { name: '装配示例' });

  await button(examples, '打开订阅示例').click();
  await board.getByText('晴屿周报', { exact: true }).first().waitFor();
  const email = board.getByRole('textbox', { name: '电子邮箱' });
  await email.fill('not-an-email');
  await button(board, '订阅周报').click();
  assert.equal(await email.evaluate(input => input.validity.typeMismatch), true);
  await email.fill('reader@example.test');
  await button(board, '订阅周报').click();
  await board.getByText('预览：未发送订阅请求', { exact: true }).waitFor();
  const tabs = page.getByRole('group', { name: '预览页面' });
  await button(tabs, '本期更新').click();
  const cards = board.locator('[data-role="card"]');
  await cards.last().locator('.spotlight-card').waitFor();
  const left = await cards.first().boundingBox();
  const right = await cards.last().boundingBox();
  assert.ok(left && right && left.x + left.width <= right.x);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.wb-final[data-device="phone"]').waitFor();
  const top = await cards.first().boundingBox();
  const bottom = await cards.last().boundingBox();
  assert.ok(top && bottom && top.y + top.height <= bottom.y);
  await home.click();
  await page.locator('.wb-project-open').filter({ hasText: '晴屿 · 更新订阅' }).waitFor();

  await button(examples, '打开交互示例').click();
  const toggle = board.getByRole('switch', { name: '触控反馈' });
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  const hold = board.getByRole('button', { name: /^按住确认/ });
  await hold.focus();
  await page.keyboard.down('Space');
  try {
    await board.getByRole('button', { name: /^确认完成/ }).waitFor({ timeout: 5000 });
  } finally {
    await page.keyboard.up('Space');
  }
  const controlsPages = page.getByRole('group', { name: '预览页面' });
  await button(controlsPages, '触控偏好').click();
  await board.getByText('触控偏好', { exact: true }).first().waitFor();
  const haptics = board.getByRole('switch', { name: '触觉反馈' });
  await haptics.click();
  assert.equal(await haptics.getAttribute('aria-checked'), 'false');
  const preferenceFocus = board.getByRole('switch', { name: '专注模式' });
  await preferenceFocus.click();
  assert.equal(await preferenceFocus.getAttribute('aria-checked'), 'true');
  const sensitivity = board.getByRole('slider', { name: '触控灵敏度' });
  const initialSensitivity = Number(await sensitivity.getAttribute('aria-valuenow'));
  await sensitivity.focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(Number(await sensitivity.getAttribute('aria-valuenow')), initialSensitivity + 5);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.locator('.wb-final[data-device="phone"]').waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const preferenceCard = board.locator('.wb-output[data-role="card"]');
  await screenshot(page, 'controls-preferences-320', true);
  const preferenceCardMetrics = await preferenceCard.evaluate(card => ({
    scrollHeight: card.scrollHeight,
    clientHeight: card.clientHeight,
    childHeight: card.firstElementChild?.getBoundingClientRect().height
  }));
  assert.ok(
    preferenceCardMetrics.scrollHeight <= preferenceCardMetrics.clientHeight + 1,
    `mobile preference copy fits without clipping at 320px: ${JSON.stringify(preferenceCardMetrics)}`
  );
  await board.getByText('不改系统设置', { exact: false }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.wb-final[data-device="phone"]').waitFor();
  await screenshot(page, 'controls-preferences-phone', true);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator('.wb-final[data-device="desktop"]').waitFor();
  await screenshot(page, 'controls-preferences-desktop', true);
  const savePreferences = board.getByRole('button', { name: /^按住保存偏好/ });
  await savePreferences.focus();
  await page.keyboard.down('Space');
  try {
    await board.getByRole('button', { name: /^偏好已保存/ }).waitFor({ timeout: 5000 });
  } finally {
    await page.keyboard.up('Space');
  }
  await button(controlsPages, '控制台').click();
  assert.equal(await board.locator('.wb-placeholder').count(), 0);
  await home.click();
  const saved = page.locator('.wb-project-open').filter({ hasText: '序列 · 交互控制台' });
  await saved.waitFor();
  await button(examples, '打开交互示例').click();
  await board.getByText('本地预览已就绪', { exact: true }).waitFor();
  await home.click();
  await page.waitForFunction(
    () =>
      [...document.querySelectorAll('.wb-project-card-title')].filter(
        title => title.textContent === '序列 · 交互控制台'
      ).length === 2
  );
  await saved.first().click();
  await board.getByRole('switch', { name: '触控反馈' }).waitFor();
  await home.click();
  await page.setViewportSize({ width: 1440, height: 1000 });

  const categories = page.getByRole('navigation', { name: '项目分类' });
  await categories.getByRole('button', { name: '装配示例' }).click();
  const gallery = page.getByRole('region', { name: '装配示例', exact: true });
  await page.getByRole('heading', { level: 1, name: '装配示例' }).waitFor();
  const exampleCards = gallery.locator('.wb-example');
  const exampleFlow = gallery.locator('.wb-example-flow');
  const exampleCovers = gallery.locator('.wb-example-cover');
  assert.equal(await exampleCards.count(), assemblyExamples.length);
  assert.equal(await exampleCovers.count(), assemblyExamples.length);
  await exampleCovers.evaluateAll(images => Promise.all(images.map(image => image.decode())));
  assert.equal(await exampleFlow.locator('li').count(), 3);
  assert.equal(await exampleFlow.getByText('示例会带你走完一遍工作流').count(), 1);
  assert.equal(await page.getByRole('button', { name: '打开动效示例' }).count(), 1);
  assert.equal(await page.getByRole('button', { name: '打开选品示例' }).count(), 1);
  assert.equal(await page.getByRole('button', { name: '打开阅读示例' }).count(), 1);
  assert.equal(await page.getByRole('button', { name: '打开活动示例' }).count(), 1);
  assert.equal(await page.getByRole('button', { name: '打开学习示例' }).count(), 1);
  const filterGroup = gallery.getByRole('group', { name: '按项目类型筛选' });
  assert.equal(
    await filterGroup.getByRole('button').count(),
    new Set(assemblyExamples.map(example => example.projectType)).size + 1
  );
  await filterGroup.getByRole('button', { name: '电商品牌', exact: true }).click();
  assert.equal(await exampleCards.count(), 1);
  await gallery.getByRole('heading', { name: '木白 · 日用选品', exact: true }).waitFor();
  const centeredCard = await exampleCards.first().boundingBox();
  const centeredGrid = await exampleCards.first().evaluate(el => el.parentElement.getBoundingClientRect().toJSON());
  assert.ok(
    centeredCard && Math.abs(centeredCard.x + centeredCard.width / 2 - centeredGrid.x - centeredGrid.width / 2) <= 1,
    'a single desktop example should sit on the gallery centerline'
  );
  await filterGroup.getByRole('button', { name: '全部', exact: true }).click();
  assert.equal(await exampleCards.count(), assemblyExamples.length);
  if (assemblyExamples.length % 3 === 2) {
    const pair = await exampleCards.evaluateAll(items =>
      items.slice(-2).map(item => item.getBoundingClientRect().toJSON())
    );
    assert.equal(pair[0].top, pair[1].top, 'the final pair of desktop examples shares a row');
    const pairCenter = (pair[0].left + pair[0].width / 2 + pair[1].left + pair[1].width / 2) / 2;
    assert.ok(
      Math.abs(pairCenter - centeredGrid.x - centeredGrid.width / 2) <= 1,
      'the final pair of desktop examples is centered as a group'
    );
  }
  await page.getByRole('searchbox', { name: '搜索示例' }).fill('动效');
  assert.equal(await exampleCards.count(), 1);
  assert.equal(
    await filterGroup.getByRole('button').count(),
    new Set(assemblyExamples.map(example => example.projectType)).size + 1,
    'category facets remain complete while searching'
  );
  await gallery
    .getByRole('status')
    .filter({ hasText: `1 / ${assemblyExamples.length} 个示例` })
    .waitFor();
  await filterGroup.getByRole('button', { name: '电商品牌', exact: true }).click();
  assert.equal(await exampleCards.count(), 0);
  await gallery.getByRole('button', { name: '清除搜索和筛选', exact: true }).click();
  assert.equal(await exampleCards.count(), assemblyExamples.length);
  for (const [width, expected, expectedFlowColumns] of [
    [1440, 3, 3],
    [1024, 2, 2],
    [768, 2, 2],
    [390, 1, 1],
    [320, 1, 1]
  ]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    assert.equal(
      await exampleCards.evaluateAll(
        items => getComputedStyle(items[0].parentElement).gridTemplateColumns.split(' ').length
      ),
      expected
    );
    assert.equal(
      await exampleFlow.locator('ol').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length),
      expectedFlowColumns,
      'workflow columns at ' + width + 'px'
    );
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `example library fits ${width}px`
    );
    if (width === 320) {
      const frames = await exampleCards.evaluateAll(items =>
        items.map(card => {
          const bounds = selector => {
            const rect = card.querySelector(selector).getBoundingClientRect();
            return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width };
          };
          return {
            visual: bounds('.wb-example-visual'),
            copy: bounds('.wb-example-copy'),
            action: bounds('.wb-example-button'),
            frame: (() => {
              const rect = card.getBoundingClientRect();
              return { left: rect.left, right: rect.right, bottom: rect.bottom };
            })()
          };
        })
      );
      assert.ok(
        frames.every(
          ({ visual, copy, action, frame }) =>
            Math.abs(visual.left - frame.left) <= 1 &&
            Math.abs(visual.width - (frame.right - frame.left - 2)) <= 1 &&
            Math.abs(copy.left - frame.left - 1) <= 1 &&
            visual.bottom <= copy.top &&
            copy.bottom <= action.top &&
            action.bottom <= frame.bottom + 1
        ),
        '320px example cards stack their visuals, copy and action without overlap'
      );
    }
    if ([1440, 768, 390, 320].includes(width)) {
      const names = {
        1440: 'examples-nine-desktop',
        768: 'examples-nine-tablet',
        390: 'examples-nine-phone',
        320: 'examples-nine-320'
      };
      await screenshot(page, names[width], true);
    }
  }
  await page.getByRole('searchbox', { name: '搜索示例' }).fill('动效');
  assert.equal(await exampleCards.count(), 1);
  await page.getByRole('button', { name: '清除搜索词', exact: true }).click();
  assert.equal(await exampleCards.count(), assemblyExamples.length);
  await button(gallery, '打开动效示例').click();
  await board.locator('.gradient-text__content').getByText('余波动效实验室', { exact: true }).waitFor();
  await board.locator('.shape-grid-canvas').waitFor();
  const labPages = page.getByRole('group', { name: '预览页面' });
  await button(labPages, '点击反馈').click();
  await button(board, '点亮火花').click();
  await board.locator('.star-border').waitFor();
  await button(labPages, '波形控件').click();

  const slider = board.getByRole('slider', { name: '波形强度' });
  const start = Number(await slider.getAttribute('aria-valuenow'));
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  assert.equal(Number(await slider.getAttribute('aria-valuenow')), start + 5);
  const rating = board.getByRole('radio', { name: '3 of 5' });
  await rating.click();
  assert.equal(await rating.getAttribute('aria-checked'), 'true');
  assert.equal(await board.locator('.wb-placeholder').count(), 0);
  await home.click();
  await page.locator('.wb-project-open').filter({ hasText: '余波 · 动效实验室' }).waitFor();

  await page.setViewportSize({ width: 1440, height: 1000 });
  await button(examples, '打开选品示例').click();
  await board.getByText('日常所用，留一点余白', { exact: true }).first().waitFor();
  const shopPages = page.getByRole('group', { name: '预览页面' });
  const favorite = board.getByRole('switch', { name: '收藏这一组' });
  await favorite.click();
  assert.equal(await favorite.getAttribute('aria-checked'), 'true');
  await button(shopPages, '单品笔记').click();
  const shopRating = board.getByRole('radio', { name: '3 of 5' });
  await shopRating.click();
  assert.equal(await shopRating.getAttribute('aria-checked'), 'true');
  await button(board, '加入心愿清单').click();
  await home.click();
  await page.locator('.wb-project-open').filter({ hasText: '木白 · 日用选品' }).waitFor();

  await button(examples, '打开阅读示例').click();
  await board.getByText('把注意力，留给一页书', { exact: true }).first().waitFor();
  const readingSearch = board.getByRole('searchbox', { name: '搜索内容' });
  await readingSearch.fill('阅读片段');
  await readingSearch.press('Enter');
  const results = board.getByRole('region', { name: '页面搜索结果' });
  await button(results, '阅读片段').click();
  await board.getByText('窗边的慢时间', { exact: true }).first().waitFor();
  const focusMode = board.getByRole('switch', { name: '专注模式' });
  await focusMode.click();
  assert.equal(await focusMode.getAttribute('aria-checked'), 'false');
  await home.click();
  await page.locator('.wb-project-open').filter({ hasText: '临页 · 慢读书目' }).waitFor();

  await button(examples, '打开数据示例').click();
  await board.getByText('本周经营总览', { exact: true }).first().waitFor();
  const dashboardSearch = board.getByRole('searchbox', { name: '搜索内容' });
  await dashboardSearch.fill('渠道表现');
  await dashboardSearch.press('Enter');
  const dashboardResults = board.getByRole('region', { name: '页面搜索结果' });
  await button(dashboardResults, '渠道表现').click();
  await board.getByText('自然搜索 · 41.2% · 访问占比 +6.8%', { exact: true }).waitFor();
  const compareChannels = board.getByRole('switch', { name: '显示渠道对比' });
  await compareChannels.click();
  assert.equal(await compareChannels.getAttribute('aria-checked'), 'true');
  await home.click();
  await page.locator('.wb-project-open').filter({ hasText: '微澜 · 经营看板' }).waitFor();

  await button(examples, '打开活动示例').click();
  await board.getByText('周末，去城市里走走', { exact: true }).first().waitFor();
  const eventPages = page.getByRole('group', { name: '预览页面' });
  await button(eventPages, '活动日程').click();
  await board.getByText('周日 · 11:00 — 18:00', { exact: false }).first().waitFor();
  const freeSessions = board.getByRole('switch', { name: '只看免费场次' });
  await freeSessions.click();
  assert.equal(await freeSessions.getAttribute('aria-checked'), 'true');
  await button(eventPages, '周末活动').click();
  await board.getByRole('textbox', { name: '电子邮箱' }).fill('guest@example.com');
  await button(board, '预约活动名额').click();
  await board.getByText('预览：未发送订阅请求', { exact: true }).waitFor();
  await home.click();
  await page.locator('.wb-project-open').filter({ hasText: '拾光 · 城市周末节' }).waitFor();

  await button(examples, '打开学习示例').click();
  await board.getByText('为学习留一条清晰路径', { exact: true }).first().waitFor();
  const learningSearch = board.getByRole('searchbox', { name: '搜索内容' });
  await learningSearch.fill('Grid 布局练习');
  await learningSearch.press('Enter');
  const learningResults = board.getByRole('region', { name: '页面搜索结果' });
  await button(learningResults, 'Grid 布局').click();
  await board.getByText('十二分钟练习：定义列轨道', { exact: false }).waitFor();
  const completedLesson = board.getByRole('switch', { name: '本课已完成' });
  await completedLesson.click();
  assert.equal(await completedLesson.getAttribute('aria-checked'), 'true');
  const courseRating = board.getByRole('radio', { name: '3 of 5' });
  await courseRating.click();
  assert.equal(await courseRating.getAttribute('aria-checked'), 'true');
  await board.getByRole('textbox', { name: '电子邮箱' }).fill('learner@example.com');
  await button(board, '订阅学习提醒').click();
  await board.getByText('预览：未发送订阅请求', { exact: true }).waitFor();
  await home.click();
  await page.locator('.wb-project-open').filter({ hasText: '知序 · 学习路径' }).waitFor();
  assert.deepEqual(errors, []);
}

async function verifyShelfImport(page) {
  const trigger = page.getByRole('button', { name: '导入项目', exact: true });
  const dialog = page.getByRole('dialog', { name: '导入项目', exact: true });
  const input = dialog.getByLabel('导入项目 JSON 或 ZIP');
  const home = page.getByRole('link', { name: 'Front-Series 设计工作台主页', exact: true });
  const studio = createStudioExample();
  const zip = {
    name: 'studio.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(exportPackage(studio.state, studio.journal))
  };

  await page.setViewportSize({ width: 320, height: 780 });
  await trigger.click();
  assert.ok(await dialog.evaluate(el => el.getBoundingClientRect().width <= innerWidth));
  await screenshot(page, 'project-import-phone');
  await input.setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{') });
  await dialog.getByRole('alert').filter({ hasText: '无法读取项目 JSON' }).waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.ok(await trigger.evaluate(el => el === document.activeElement));
  assert.equal(await page.locator('.wb-project-card').count(), 0);

  await trigger.click();
  await input.setInputFiles(zip);
  await page.getByRole('heading', { name: '装配与交付', exact: true }).waitFor();
  await page.getByText('已作为独立草稿导入', { exact: true }).waitFor();
  await page.locator('.wb-final[data-device="phone"]').getByRole('searchbox', { name: '搜索内容' }).waitFor();
  await page.waitForLoadState('networkidle');
  const requested = scriptRequests.get(page);
  const exportChunk = /\/archive-[^/]+\.js$/;
  assert.ok([...requested].some(file => /\/archiveReader-[^/]+\.js$/.test(file)));
  assert.ok(![...requested].some(file => exportChunk.test(file)), 'ZIP import does not load the ZIP exporter');

  const [exported] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '导出完整 ZIP 素材包', exact: true }).click()
  ]);
  assert.equal(exported.suggestedFilename(), 'workbench.zip');
  assert.ok([...requested].some(file => exportChunk.test(file)), 'ZIP export loads its own module');
  const restored = await readPackage(new Uint8Array(await fs.readFile(await exported.path())));
  assert.deepEqual(restored.journal, studio.journal);

  await home.click();
  const imported = page.locator('.wb-project-open').filter({ hasText: studio.state.project.name });
  await imported.waitFor();

  await trigger.click();
  await input.setInputFiles({
    name: 'legacy.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({ schemaVersion: 1, journal: [{ type: 'start', name: '导入的旧草稿', projectType: '作品集' }] })
    )
  });
  await dialog.getByRole('region', { name: '版本差异' }).waitFor();
  await dialog.getByRole('button', { name: '迁移为新副本' }).click();
  await page.getByRole('region', { name: '组件画廊', exact: true }).waitFor();
  await page.getByRole('status').filter({ hasText: '已归档原始 JSON，并创建' }).waitFor();
  await home.click();
  await page.locator('.wb-project-open').filter({ hasText: '导入的旧草稿' }).waitFor();
  assert.equal(await imported.count(), 1);
  await trigger.click();
  await dialog.getByText(/只读原始版本归档 · 1/).waitFor();
}

try {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.WORKBENCH_CHROME ? { executablePath: process.env.WORKBENCH_CHROME } : {})
  });
  for (const check of [
    verifyDraftReopen,
    verifyUndoToEmpty,
    verifyLocalOnlyReopen,
    verifySnapshotOnlyShelf,
    verifyPendingNavigation,
    verifyLegacyChoice,
    verifyReadOnlyReopen,
    verifyTwoTabDraft
  ]) {
    const draftPage = await freshPage();
    await check(draftPage);
    await draftPage.context().close();
  }
  const backupPage = await freshPage();
  await verifyOfflineBackup(backupPage);
  await backupPage.context().close();
  const boardPage = await freshPage({ openSetup: false });
  await verifyProjectShelf(boardPage, screenshot);
  await boardPage.context().close();
  const examplesPage = await freshPage({ openSetup: false });
  await verifyNewExamples(examplesPage);
  await examplesPage.context().close();
  const importPage = await freshPage({ openSetup: false });
  await verifyShelfImport(importPage);
  await importPage.context().close();
  const page = await freshPage();
  const editorScripts = scriptRequests.get(page);
  assert.ok([...editorScripts].some(file => /\/WorkbenchEditor-[^/]+\.js$/.test(file)));
  assert.equal(
    [...editorScripts].some(file => /\/(?:assemblyRuntime|previewRenderers)-[^/]+\.js$/.test(file)),
    false,
    'candidate and assembly renderers should stay unloaded during project setup'
  );
  await enterGallery(page);
  await checkCovers(page, 1440, 1000, 3, 'components-desktop');
  await checkCovers(page, 768, 900, 2, 'components-tablet');
  await checkCovers(page, 390, 844, 1, 'components-phone');
  await page.setViewportSize({ width: 1440, height: 1000 });
  const entry = manifest['Animations/StarBorder'];
  await verifyRetry(page, entry.file, false);
  await page.getByRole('button', { name: '明确跳过此阶段 →' }).click();
  await page.getByRole('region', { name: '动效画廊', exact: true }).waitFor();
  await checkCovers(page, 1440, 1000, 3, 'motion-desktop');
  await page.getByRole('button', { name: '明确跳过此阶段 →', exact: true }).click();
  await page.getByRole('heading', { name: '页面布局', exact: true }).waitFor();
  await page.getByRole('button', { name: '+ 新增页面', exact: true }).click();
  await page.getByRole('button', { name: '+ 添加槽位', exact: true }).click();
  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [device, expectedRatio] of [
      ['桌面', 16 / 10],
      ['平板', 3 / 4],
      ['手机', 390 / 844]
    ]) {
      await page.getByRole('button', { name: device, exact: true }).click();
      const canvas = await page.locator('.wb-board').evaluate(element => {
        const { width, height } = element.getBoundingClientRect();
        return {
          ratio: width / height,
          documentWidth: document.documentElement.scrollWidth,
          viewportWidth: innerWidth
        };
      });
      assert.ok(Math.abs(canvas.ratio - expectedRatio) < 0.02, `${device} preview ratio is stable at ${width}px`);
      assert.ok(canvas.documentWidth <= canvas.viewportWidth, `${device} preview does not overflow at ${width}px`);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: '手机', exact: true }).click();
  const inspector = page.getByRole('region', { name: '槽位检查器' });
  const slots = inspector.getByRole('combobox', { name: '当前页槽位' });
  const bind = inspector.getByRole('button', { name: '绑定方案…', exact: true });
  await page.getByRole('button', { name: '+ 添加槽位', exact: true }).click();
  await inspector.getByRole('spinbutton', { name: 'y 百分比' }).fill('5');
  const boxes = await page
    .locator('.wb-slot')
    .evaluateAll(elements => elements.map(el => el.getBoundingClientRect().toJSON()));
  assert.deepEqual(boxes[0], boxes[1], 'the slots overlap in the phone layout');
  await slots.selectOption({ label: '1. 标题' });
  assert.equal(
    await page
      .locator('.wb-slot')
      .first()
      .getByRole('button', { name: /^标题，/ })
      .getAttribute('aria-pressed'),
    'true'
  );
  const x = inspector.getByRole('spinbutton', { name: 'x 百分比' });
  await x.fill('7');
  const y = inspector.getByRole('spinbutton', { name: 'y 百分比' });
  await y.fill('9');
  await page.getByRole('button', { name: '垂直居中', exact: true }).click();
  assert.equal(await y.inputValue(), '42');
  await page.getByRole('button', { name: '桌面', exact: true }).click();
  assert.equal(await x.inputValue(), '5', 'editing phone positioning leaves desktop coordinates intact');
  await page.getByRole('button', { name: '手机', exact: true }).click();
  assert.equal(await x.inputValue(), '7');
  assert.equal(await y.inputValue(), '42');
  await bind.click();
  await page.getByRole('region', { name: '绑定方案' }).waitFor();
  await page.keyboard.press('Escape');
  assert.ok(await bind.evaluate(el => el === document.activeElement));
  await slots.selectOption('');
  assert.ok(await bind.isDisabled());
  await slots.selectOption({ label: '1. 标题' });
  await screenshot(page, 'project-canvas-phone', true);
  await page.getByRole('button', { name: '进入最终装配 →', exact: true }).click();
  await page.getByRole('heading', { name: '装配与交付', exact: true }).waitFor();
  const { state: restored } = await downloadAndRestore(
    page,
    page.getByRole('button', { name: '导出项目 JSON', exact: true }),
    'project.json'
  );
  assert.equal(restored.stage, 4);
  assert.equal(restored.pages[0].slots.length, 2);
  const layout = restored.layouts[restored.pages[0].slots[0].id];
  assert.deepEqual([layout.phone.x, layout.phone.y, layout.desktop.x], [7, 42, 5]);
  assert.ok([...scriptRequests.get(page)].some(file => /\/assemblyRuntime-[^/]+\.js$/.test(file)));
  await page.context().close();
  const stylePage = await freshPage();
  await enterGallery(stylePage);
  assert.ok(entry.css.length);
  await verifyRetry(stylePage, entry.css.at(-1), true);
  await stylePage.context().close();
  assert.deepEqual(errors, []);
  console.log(
    `PASS standalone workbench: ${Object.keys(manifest).length} preview entries, ${posters.size} gallery covers, JS/CSS retries, responsive examples, offline backup and export replay`
  );
  if (shots) console.log('Screenshots:', shots);
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
