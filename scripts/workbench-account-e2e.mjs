/* eslint-env node */
// Run against the actual production build, with an isolated account store and two independent browser sessions.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { startWorkspaceSite } from '../workspace-service/site.js';
import { readPackage } from '../src/tools/asset-wizard/archiveReader.js';
import { prepareJournalDocument } from '../src/tools/asset-wizard/documentCodec.js';
import { largeHeadingJournal } from './fixtures/largeHeadingJournal.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const distDir = path.resolve(process.argv[2] || path.join(root, 'dist-workspace'));
const temp = await mkdtemp(path.join(os.tmpdir(), 'front-series-acceptance-'));
const artifacts = process.argv[3] ? path.resolve(process.argv[3]) : temp;
await mkdir(artifacts, { recursive: true });
const site = await startWorkspaceSite({ port: 0, distDir, databasePath: path.join(temp, 'workspace.sqlite') });
const executablePath =
  process.env.WORKBENCH_CHROME ||
  [
    path.join(process.env.ProgramFiles || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)', 'Microsoft/Edge/Application/msedge.exe')
  ].find(existsSync);
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const errors = [];
let browser;
try {
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const owner = await browser.newContext({ viewport: { width: 1360, height: 940 }, reducedMotion: 'reduce' });
  const page = await owner.newPage();
  page.setDefaultTimeout(15_000);
  const initialResources = [];
  page.on('request', request => initialResources.push(request.url()));
  page.on('pageerror', e => errors.push(e.message));
  const ownerUrl = `${site.origin}/asset-wizard`;
  const archiveFailureContext = await browser.newContext({
    viewport: { width: 1360, height: 940 },
    reducedMotion: 'reduce'
  });
  await archiveFailureContext.addInitScript(() => {
    const openTransaction = IDBDatabase.prototype.transaction;
    let abortArchiveRead = true;
    IDBDatabase.prototype.transaction = function (...args) {
      const transaction = openTransaction.apply(this, args);
      if (abortArchiveRead && args[0] === 'archives' && args[1] === 'readonly') {
        abortArchiveRead = false;
        setTimeout(() => {
          try {
            transaction.abort();
          } catch {}
        }, 0);
      }
      return transaction;
    };
  });
  const archiveFailurePage = await archiveFailureContext.newPage();
  await archiveFailurePage.goto(ownerUrl);
  await archiveFailurePage.getByRole('heading', { name: '我的项目' }).waitFor();
  await button(archiveFailurePage, '导入项目').click();
  const importDialog = archiveFailurePage.getByRole('dialog', { name: '导入项目' });
  await importDialog.getByRole('alert').getByText('无法读取已归档的原始版本；你仍可继续导入项目文件。').waitFor();
  await importDialog.getByLabel('导入项目 JSON 或 ZIP').setInputFiles({
    name: 'archive-failure-smoke.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ schemaVersion: 2, journal: [] }))
  });
  await archiveFailurePage.getByRole('heading', { name: '项目设置', exact: true }).waitFor();
  await archiveFailureContext.close();
  console.log('PASS archive-read failures are surfaced without blocking JSON import');

  await page.goto(ownerUrl);
  await page.getByRole('heading', { name: '我的项目' }).waitFor();
  const dashboardResources = [...initialResources];
  assert.equal(
    initialResources.some(url => /\/assets\/account-[^/]+\.(?:js|css)(?:\?|$)/.test(url)),
    false,
    'account implementation stays out of the initial workbench request graph'
  );
  assert.equal(
    initialResources.some(url => /\/assets\/Canvas-[^/]+\.js(?:\?|$)/.test(url)),
    false,
    'responsive canvas implementation stays out of the project dashboard request graph'
  );
  assert.equal(
    dashboardResources.some(url => /\/assets\/(?:model|WorkbenchEditor)-[^/]+\.js(?:\?|$)/.test(url)),
    false,
    'registry-backed editor implementation stays out of the project dashboard request graph'
  );
  const search = page.getByRole('searchbox', { name: '搜索项目' });
  await page.keyboard.press('Control+k');
  assert.ok(await search.evaluate(el => el === document.activeElement && !!el.closest('.spotlight-card')));
  await search.fill('试试搜索');
  await page.getByText('没有匹配的项目', { exact: true }).waitFor();
  await search.press('Escape');
  assert.equal(await search.inputValue(), '');
  const dialog = page.getByRole('dialog', { name: '账号与云端项目' });
  const account = () => button(page, '账号与云端').click();
  const email = `studio-${randomUUID()}@example.test`;
  const password = `Example-${randomUUID()}`;
  await account();
  await dialog.getByLabel('邮箱', { exact: true }).waitFor();
  assert.ok(
    initialResources.some(url => /\/assets\/account-[^/]+\.js(?:\?|$)/.test(url)),
    'account implementation loads after the account trigger is used'
  );
  const initialAccountLayout = await page.evaluate(() => {
    const rect = selector => document.querySelector(selector).getBoundingClientRect();
    const header = rect('.fs-account-header'),
      form = rect('.fs-auth-panel');
    return { headerHeight: header.height, introTop: form.top, gap: form.top - header.bottom };
  });
  assert.ok(initialAccountLayout.headerHeight < 90, 'desktop account heading should use its intrinsic height');
  assert.ok(initialAccountLayout.introTop < 170, 'desktop login fields should sit near the drawer top');
  assert.ok(initialAccountLayout.gap < 30, 'account section spacing should not stretch to fill the drawer');
  await button(dialog, '创建账号').click();
  const credentials = async () => {
    await dialog.getByLabel('邮箱', { exact: true }).fill(email);
    await dialog.getByLabel('密码', { exact: true }).fill(password);
  };
  await credentials();
  await button(dialog, '注册并登录').click();
  await dialog.getByText(email, { exact: true }).waitFor();
  await button(dialog, '退出').click();
  await dialog.getByLabel('密码', { exact: true }).waitFor();
  if (await button(dialog, '注册并登录').count()) await button(dialog, '登录').click();
  await credentials();
  await button(dialog, '登录').click();
  await dialog.getByText(email, { exact: true }).waitFor();
  await button(dialog, '关闭').click();
  console.log('PASS authenticated browser registration, logout, login and Spotlight search');

  const historyPage = await owner.newPage();
  historyPage.on('pageerror', e => errors.push(e.message));
  await historyPage.goto(ownerUrl);
  await button(historyPage, '导入项目').click();
  const { serialized } = prepareJournalDocument({ schemaVersion: 2, journal: largeHeadingJournal() });
  await historyPage.getByLabel('导入项目 JSON 或 ZIP').setInputFiles({
    name: 'long-history.json',
    mimeType: 'application/json',
    buffer: Buffer.from(serialized)
  });
  await historyPage.getByRole('heading', { name: '组件画廊', exact: true }).waitFor();
  await button(historyPage, '账号与云端').click();
  const historyDialog = historyPage.getByRole('dialog', { name: '账号与云端项目' });
  await button(historyDialog, '保存到云端').click();
  await historyDialog.getByText('已同步', { exact: true }).waitFor();
  await historyDialog.getByText('云端版本 1', { exact: true }).waitFor();
  await button(historyDialog, '更新云端版本').click();
  await historyDialog.getByText('设计已同步到云端版本 1。', { exact: true }).waitFor();
  await button(historyDialog, '关闭').click();
  await button(historyPage, '撤销').click();
  await button(historyPage, '账号与云端').click();
  await historyDialog.getByText('有未同步更改', { exact: true }).waitFor();
  await historyPage.close();
  console.log('PASS long history import, compact cloud save, no-op revision and unsynced undo');

  const accountPhone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true
  });
  const phonePage = await accountPhone.newPage();
  await phonePage.goto(ownerUrl);
  const phoneDialog = phonePage.getByRole('dialog', { name: '账号与云端项目' });
  await button(phonePage, '账号与云端').click();
  await phoneDialog.getByLabel('邮箱', { exact: true }).waitFor();
  const phoneAccountLayout = await phonePage.evaluate(() => {
    const rect = selector => document.querySelector(selector).getBoundingClientRect();
    const dialog = rect('.fs-account-dialog'),
      header = rect('.fs-account-header'),
      form = rect('.fs-auth-panel');
    return {
      topInset: header.top - dialog.top,
      headerHeight: header.height,
      introTop: form.top - dialog.top,
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: innerWidth
    };
  });
  assert.ok(
    phoneAccountLayout.topInset < 28 && phoneAccountLayout.headerHeight < 75 && phoneAccountLayout.introTop < 185
  );
  assert.ok(phoneAccountLayout.documentWidth <= phoneAccountLayout.viewportWidth);
  await phonePage.screenshot({ path: path.join(artifacts, 'account-phone.png'), fullPage: true });
  await accountPhone.close();

  await button(page.locator('.wb-examples'), '打开装配示例').click();
  const board = page.locator('.wb-final');
  const previewDevices = page.getByRole('group', { name: '预览设备' });
  await board.locator('.gradient-text__content').filter({ hasText: '灵感索引' }).waitFor();
  assert.equal(await button(previewDevices, '自动').getAttribute('aria-pressed'), 'true');
  assert.equal(await board.getAttribute('data-device'), 'desktop');
  await page.setViewportSize({ width: 768, height: 940 });
  await page.locator('.wb-final[data-device="tablet"]').waitFor();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await page.locator('.wb-final[data-device="phone"]').waitFor();
    const searchSlot = board.locator('[data-role="search"]');
    const bounds = await searchSlot.boundingBox();
    for (const control of [searchSlot.getByRole('searchbox'), button(searchSlot, '搜索')]) {
      const box = await control.boundingBox();
      assert.ok(box && bounds && box.y + box.height <= bounds.y + bounds.height, `search control fits at ${width}px`);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await button(previewDevices, '平板').click();
  await page.setViewportSize({ width: 1360, height: 940 });
  assert.equal(await board.getAttribute('data-device'), 'tablet');
  await button(previewDevices, '自动').click();
  await page.locator('.wb-final[data-device="desktop"]').waitFor();
  const input = board.getByRole('searchbox', { name: '搜索内容' });
  await input.fill('交互');
  await input.press('Enter');
  const found = board.getByRole('region', { name: '页面搜索结果' });
  await button(found, '交互实验').click();
  await board.getByRole('switch').waitFor();
  await button(page.locator('.wb-page-list'), '索引首页').click();
  await input.waitFor();
  await board.locator('.spotlight-card').filter({ hasText: '聚光卡片' }).waitFor();
  assert.equal(await board.locator('.wb-placeholder,.wb-install-preview').count(), 0);
  const download = page.waitForEvent('download');
  await button(page, '导出完整 ZIP 素材包').click();
  const zipPath = path.join(artifacts, 'front-series-studio.zip');
  await (await download).saveAs(zipPath);
  const { state } = await readPackage(new Uint8Array(await readFile(zipPath)));
  assert.equal(state.pages.length, 2);
  await board.screenshot({ path: path.join(artifacts, 'assembly-desktop.png') });
  await account();
  const waitWrite = (method, targetPage = page) =>
    targetPage.waitForResponse(
      r => r.request().method() === method && /\/api\/workspace\/projects\/[^/]+$/.test(r.url())
    );
  const saving = waitWrite('PUT');
  await button(dialog, '保存到云端').click();
  const saved = await saving;
  assert.ok(saved.ok(), `save status ${saved.status()}`);
  await button(dialog, '分享只读预览').click();
  await button(dialog, '确认并继续').click();
  const url = await dialog.getByLabel('只读分享链接').inputValue();
  assert.equal(new URL(url).origin, site.origin);
  assert.ok(new URL(url).hash.startsWith('#preview='));
  console.log('PASS authored final assembly, ZIP round-trip, cloud save and share');

  const phone = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce'
  });
  const mobile = await phone.newPage();
  mobile.setDefaultTimeout(18_000);
  mobile.on('pageerror', e => errors.push(e.message));
  await mobile.goto(url);
  const preview = mobile.getByRole('main', { name: '只读项目预览' });
  const mobileBoard = preview.locator('.wb-final');
  await mobileBoard.locator('.gradient-text__content').waitFor();
  await mobileBoard.locator('.spotlight-card').filter({ hasText: '聚光卡片' }).waitFor();
  await mobileBoard.getByRole('searchbox', { name: '搜索内容' }).waitFor();
  assert.equal(await mobile.locator('.wb-dashboard-shell,.fs-account-trigger,.wb-size').count(), 0);
  assert.equal(await mobile.getByRole('group', { name: '预览设备' }).count(), 0);
  const rect = await mobileBoard.boundingBox();
  assert.ok(Math.abs(rect.width / rect.height - 390 / 844) < 0.02);
  assert.equal(await mobileBoard.locator('[data-role="search"]').evaluate(el => el.style.top), '26%');
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const pageTabs = preview.locator('.wb-pages.is-final .wb-page-list');
  assert.equal(await pageTabs.evaluate(el => getComputedStyle(el).flexDirection), 'row');
  await mobile.setViewportSize({ width: 320, height: 844 });
  assert.ok(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.screenshot({ path: path.join(artifacts, 'assembly-phone.png') });
  await button(preview, '交互实验').click();
  const toggle = mobileBoard.getByRole('switch');
  assert.equal(await toggle.getAttribute('aria-checked'), 'true');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  assert.deepEqual(await phone.cookies(), []);

  await button(dialog, '关闭').click();
  const steps = page.getByRole('navigation', { name: '主流程' });
  await button(steps, '页面布局').click();
  await button(page.locator('.wb-page-list'), '交互实验').click();
  await page.getByLabel('页面名称').fill('交互实验修订版');
  await button(page, '重命名当前页').click();
  await button(page, '+ 添加槽位').click();
  await button(page, '进入最终装配 →').click();
  assert.equal(await button(page.locator('.wb-page-list'), '交互实验修订版').getAttribute('aria-pressed'), 'true');
  assert.ok(await page.getByRole('heading', { name: '装配与交付' }).evaluate(el => el === document.activeElement));
  await account();
  const update = waitWrite('PUT');
  await button(dialog, '更新云端版本').click();
  assert.ok((await update).ok());
  await button(preview, '交互实验修订版').waitFor({ timeout: 30_000 });
  await mobileBoard.locator('.wb-placeholder').getByText('标题', { exact: true }).waitFor();
  assert.equal(await preview.getByRole('region', { name: '预览检查' }).count(), 0);
  assert.equal(
    await toggle.getAttribute('aria-checked'),
    'false',
    'polling retained the selected page and interactive state'
  );
  await button(dialog, '撤销链接').click();
  await dialog
    .getByText(/链接已撤销/)
    .first()
    .waitFor();
  await button(preview, '立即刷新预览').click();
  await preview.getByRole('alert').waitFor();
  assert.equal(await mobileBoard.count(), 0);
  await button(dialog, '关闭').click();

  // Remove the ordinary browser revision cache and make revision writes unavailable. Reopening
  // from the dashboard must seed the fresh editor from the fetched cloud record itself.
  const cloudProjectId = await page.evaluate(() => {
    const mirror = JSON.parse(localStorage.getItem('front-series:draft:mirror'));
    const prefix = 'front-series:revision:v1:';
    for (const storage of [localStorage, sessionStorage]) {
      for (let index = storage.length - 1; index >= 0; index--) {
        const key = storage.key(index);
        if (key?.startsWith(prefix)) storage.removeItem(key);
      }
    }
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith(prefix)) throw new DOMException('Revision storage unavailable', 'QuotaExceededError');
      return setItem.call(this, key, value);
    };
    return mirror.workspaceId;
  });
  await page.getByRole('link', { name: 'Front-Series 设计工作台主页' }).click();
  await account();
  const remote = dialog.locator('.fs-cloud-item').filter({ hasText: '光栈 · 灵感索引' });
  await button(remote, '打开').click();
  await page.getByRole('heading', { name: '装配与交付', exact: true }).waitFor();
  await page.locator('.wb-final .gradient-text__content').waitFor();
  await button(page.getByRole('navigation', { name: '主流程' }), '页面布局').click();
  await page.getByLabel('页面名称').fill('云端重开后继续编辑');
  await button(page, '重命名当前页').click();
  await button(page, '进入最终装配 →').click();
  await page.getByRole('heading', { name: '装配与交付', exact: true }).waitFor();
  await account();
  const resumedCloudWrite = waitWrite('PUT');
  await button(dialog, '更新云端版本').click();
  assert.ok((await resumedCloudWrite).ok(), 'a dashboard-opened cloud revision remains a valid save baseline');
  await dialog.getByText('设计已同步到云端版本 3。', { exact: true }).waitFor();
  assert.equal(cloudProjectId.length > 0, true);
  await button(dialog, '关闭').click();

  await page.getByRole('link', { name: 'Front-Series 设计工作台主页' }).click();
  await account();
  const currentRemote = dialog.locator('.fs-cloud-item').filter({ hasText: '光栈 · 灵感索引' });
  assert.match(await currentRemote.innerText(), /版本 3/);
  await button(currentRemote, '打开').click();
  await page.getByRole('heading', { name: '装配与交付', exact: true }).waitFor();
  await page.locator('.wb-final .gradient-text__content').waitFor();

  // A second tab must open its own copy and must be able to publish that copy under its new ID.
  // This also verifies that dashboard navigation does not acknowledge the cloud revision too early.
  const concurrent = await owner.newPage();
  concurrent.on('pageerror', error => errors.push(error.message));
  concurrent.setDefaultTimeout(20_000);
  await concurrent.goto(ownerUrl);
  await concurrent.getByRole('heading', { name: '我的项目' }).waitFor();
  await button(concurrent, '账号与云端').click();
  const concurrentDialog = concurrent.getByRole('dialog', { name: '账号与云端项目' });
  const sameCloudProject = concurrentDialog.locator('.fs-cloud-item').filter({ hasText: '光栈 · 灵感索引' });
  const waitingForCopyChoice = concurrent.waitForEvent('dialog');
  const openingCopy = button(sameCloudProject, '打开').click();
  const copyChoice = await waitingForCopyChoice;
  assert.match(copyChoice.message(), /另一个标签页正在编辑/);
  await copyChoice.accept();
  await openingCopy;
  await concurrent.getByText('正在编辑独立副本；后续保存不会修改原草稿。', { exact: true }).waitFor();
  await button(concurrent, '账号与云端').click();
  const copyDialog = concurrent.getByRole('dialog', { name: '账号与云端项目' });
  const createdCloudCopy = waitWrite('PUT', concurrent);
  await button(copyDialog, '保存到云端').click();
  assert.ok((await createdCloudCopy).ok(), 'an independently opened copy starts a new cloud project');
  await copyDialog.getByText('设计已同步到云端版本 1。', { exact: true }).waitFor();
  await button(copyDialog, '关闭').click();
  const copyId = await concurrent.evaluate(
    () => JSON.parse(localStorage.getItem('front-series:draft:mirror')).workspaceId
  );
  const removedCopy = await page.evaluate(
    async id =>
      (
        await fetch('/api/workspace/projects/' + encodeURIComponent(id), {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            'x-front-series-request': '1'
          },
          body: JSON.stringify({ expectedRevision: 1 })
        })
      ).status,
    copyId
  );
  assert.equal(removedCopy, 204, 'remove the temporary cloud copy created by this acceptance check');
  await concurrent.close();

  // Start a blank project through normal controls, with a real search form and an explicitly unbound slot.
  await page.getByRole('link', { name: 'Front-Series 设计工作台主页' }).click();
  await button(page.locator('.wb-dashboard-actions'), '新建项目').click();
  await page.getByLabel('项目名称').fill('从空白装配');
  await page.getByRole('radio', { name: '选择项目类型：作品集', exact: true }).check();
  await button(page, '进入组件选择 →').click();
  await button(page, '试用搜索框').click();
  const candidate = page
    .locator('.wb-candidate')
    .filter({ has: page.getByRole('heading', { name: '基础搜索框', exact: true }) });
  await button(candidate, '保存为独立资产').click();
  await button(page, '完成资产选择 →').click();
  await button(page, '明确跳过此阶段 →').click();
  await button(page, '+ 新增页面').click();
  await page.getByLabel('槽位角色').selectOption('search');
  await button(page, '+ 添加槽位').click();
  await button(page, '绑定方案…').click();
  const binding = page.getByRole('region', { name: '绑定方案' });
  await binding.getByLabel('组件', { exact: true }).selectOption({ label: '基础搜索框' });
  await button(binding, '保存方案').click();
  await button(binding, '关闭').click();
  await page.getByLabel('槽位角色').selectOption('heading');
  await button(page, '+ 添加槽位').click();
  await page.getByLabel('槽位角色').selectOption('search');
  await button(page, '+ 添加槽位').click();
  await button(page, '绑定方案…').click();
  await binding.getByLabel('方案名').fill('待补的搜索方案');
  await button(binding, '保存方案').click();
  await button(binding, '关闭').click();
  assert.equal(await page.locator('.wb-board').getByRole('searchbox').count(), 0);
  await button(page, '进入最终装配 →').click();
  await board.getByRole('searchbox', { name: '搜索内容' }).waitFor();
  assert.ok(
    initialResources.some(url => /\/assets\/Canvas-[^/]+\.js(?:\?|$)/.test(url)),
    'responsive canvas implementation loads only after entering final assembly'
  );
  assert.equal(await board.locator('.wb-placeholder').count(), 2);
  await board.locator('.wb-placeholder').getByText('标题', { exact: true }).waitFor();
  await board.locator('.wb-placeholder').getByText('搜索框', { exact: true }).waitFor();
  await board
    .locator('.wb-placeholder')
    .getByText(/暂不可预览：尚未保存组件方案/)
    .waitFor();
  await board
    .locator('.wb-placeholder')
    .getByText(/暂不可预览：最新方案没有选择组件/)
    .waitFor();
  await page.setViewportSize({ width: 320, height: 844 });
  const check = page.getByRole('region', { name: '预览检查' });
  await check.getByRole('heading', { name: '2 个槽位待配置' }).waitFor();
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: path.join(artifacts, 'assembly-check-phone.png') });
  await button(check, '配置「搜索框」的绑定方案').click();
  await page.getByRole('heading', { name: '页面布局', exact: true }).waitFor();
  assert.equal(await binding.getByLabel('方案名').inputValue(), '待补的搜索方案');
  const component = binding.getByLabel('组件', { exact: true });
  await component.selectOption({ label: '基础搜索框' });
  await button(binding, '保存方案').click();
  await button(page, '进入最终装配 →').click();
  await board.getByRole('searchbox', { name: '搜索内容' }).nth(1).waitFor();
  await check.getByRole('heading', { name: '1 个槽位待配置' }).waitFor();
  assert.equal(await board.locator('.wb-placeholder').count(), 1);
  assert.deepEqual(errors, []);
  console.log('PASS anonymous phone rendering, live refresh, revocation and blank-project assembly');
  console.log('Delivery artifacts:', artifacts);
} catch (e) {
  // Report screen state without logging any private link or browser cookie.
  await writeFile(path.join(temp, 'failure.txt'), String(e.message).replace(/#preview=[\w-]+/g, '#preview=[redacted]'));
  throw e;
} finally {
  await browser?.close();
  await site.close();
}
