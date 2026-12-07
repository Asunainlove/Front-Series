/* eslint-env node */
// Run with `node scripts/workbench-account-regression.mjs [workspace build directory]`.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { createWorkspaceServer } from '../workspace-service/server.js';
import { createWorkspaceStore } from '../workspace-service/store.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const outDir = path.resolve(process.argv[2] || path.join(root, 'dist-workspace'));
assert.ok(existsSync(path.join(outDir, 'index.html')), 'Build the workspace before running the account regression.');
const store = createWorkspaceStore({ filename: ':memory:' });
const api = createWorkspaceServer({ store });
const id = 'wb-01234567-89ab-cdef-0123-456789abcdef';
const email = 'owner@example.test';
const password = 'workspace-test-password';
const design = name => ({
  schemaVersion: 2,
  name,
  stage: 4,
  journal: [
    { type: 'start', name, projectType: '作品集' },
    { type: 'continue', skip: true },
    { type: 'continue', skip: true },
    { type: 'addPage', id: 'id-test-page', name: '首页' },
    { type: 'continue' }
  ]
});
const button = (scope, name) => scope.getByRole('button', { name, exact: true });
const openPanel = async page => {
  await button(page, '账号与云端').click();
  return page.getByRole('dialog', { name: '账号与云端项目' });
};
async function chooseCloud(page, dialog, accept) {
  const confirmation = page.waitForEvent('dialog').then(async prompt => {
    assert.match(prompt.message(), /替换本地草稿/);
    await (accept ? prompt.accept() : prompt.dismiss());
  });
  await Promise.all([confirmation, button(dialog, '打开').click()]);
}
const close = server => new Promise(resolve => server.close(resolve));
let site;
let browser;
try {
  await new Promise((resolve, reject) => api.once('error', reject).listen(0, '127.0.0.1', resolve));
  site = await preview({
    configFile: false,
    root,
    logLevel: 'error',
    build: { outDir },
    preview: {
      host: '127.0.0.1',
      port: 0,
      proxy: {
        '/api/workspace': { target: `http://127.0.0.1:${api.address().port}`, changeOrigin: false }
      }
    }
  });
  const origin = `http://127.0.0.1:${site.httpServer.address().port}`;
  const executablePath =
    process.env.WORKBENCH_CHROME ||
    [
      path.join(process.env.ProgramFiles || '', 'Google/Chrome/Application/chrome.exe'),
      path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft/Edge/Application/msedge.exe')
    ].find(existsSync);
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const context = await browser.newContext({ baseURL: origin });
  const device = await browser.newContext({ baseURL: origin });
  for (const ctx of [context, device]) ctx.setDefaultTimeout(12000);
  const headers = { Origin: origin, 'x-front-series-request': '1' };
  const seed = async (ctx, method, route, data) => {
    const response = await ctx.request.fetch(`/api/workspace${route}`, { method, headers, data });
    assert.ok(response.ok(), `${method} ${route}: ${response.status()}`);
  };
  await seed(context, 'POST', '/register', { email, password });
  await seed(device, 'POST', '/login', { email, password });
  await seed(device, 'PUT', `/projects/${id}`, { document: design('云端第一版'), expectedRevision: 0 });

  const page = await context.newPage();
  const errors = [];
  const writes = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', r => {
    if (r.method() === 'PUT') writes.push(r.url());
  });
  await page.goto('/asset-wizard');
  await page.getByRole('heading', { name: '我的项目' }).waitFor();
  // This draft exists only in IndexedDB, and is not the current editor or the localStorage draft.
  await page.evaluate(
    async ({ id, draft }) => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('react-bits-design-workbench', 3);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const tx = db.transaction('drafts', 'readwrite');
      tx.objectStore('drafts').put({ ...draft, workspaceId: id, updatedAt: Date.now() }, id);
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
      db.close();
    },
    { id, draft: design('本地草稿') }
  );
  let dialog = await openPanel(page);
  await chooseCloud(page, dialog, false);
  assert.equal(
    await page.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('front-series:revision:'))),
    false
  );
  await page.reload();
  await page.locator('.wb-project-open').filter({ hasText: '本地草稿' }).click();
  dialog = await openPanel(page);
  await button(dialog, '更新云端版本').click();
  await dialog.locator('.fs-inline-warning').waitFor();
  assert.equal(writes.length, 0);
  await chooseCloud(page, dialog, true);
  await dialog.getByRole('heading', { name: '云端第一版' }).waitFor();
  await button(dialog, '分享只读预览').click();
  await button(dialog, '确认并继续').click();
  const link = new URL(await dialog.getByLabel('只读分享链接').inputValue());
  const sharePath = '/api/workspace/share/' + new URLSearchParams(link.hash.slice(1)).get('preview');
  assert.equal((await device.request.get(sharePath)).status(), 200);
  await page.reload();
  dialog = await openPanel(page);
  assert.equal(await dialog.getByLabel('只读分享链接').count(), 0);
  await button(dialog, '撤销「云端第一版」的分享链接').click();
  await dialog.getByText(/链接已撤销/).waitFor();
  assert.equal((await device.request.get(sharePath)).status(), 404);

  await seed(device, 'PUT', `/projects/${id}`, { document: design('云端第二版'), expectedRevision: 1 });
  await page.reload();
  await page.locator('.wb-project-open').filter({ hasText: '云端第一版' }).click();
  dialog = await openPanel(page);
  await dialog.locator('.fs-inline-warning').waitFor();
  assert.equal(await button(dialog, '更新云端版本').isDisabled(), true);
  assert.equal(writes.length, 0);
  await chooseCloud(page, dialog, true);
  await dialog.getByRole('heading', { name: '云端第二版' }).waitFor();

  // Hold a *successful* deployment-info response. It must not publish the old
  // account's freshly issued share URL after a real cross-tab session switch.
  await page.evaluate(() => {
    const fetchOriginal = window.fetch.bind(window);
    window.fetch = async (...args) => {
      const res = await fetchOriginal(...args);
      if (!String(args[0]).endsWith('/api/workspace/info')) return res;
      const data = await res.json();
      await new Promise(resolve => {
        window.releaseOldAccountInfo = resolve;
      });
      return Response.json(data);
    };
  });
  await dialog.getByRole('searchbox', { name: '搜索云端项目' }).fill('第二版');
  await button(dialog, '分享只读预览').click();
  await button(dialog, '确认并继续').click();
  await page.waitForFunction(() => typeof window.releaseOldAccountInfo === 'function');
  const peer = await context.newPage();
  await peer.goto('/asset-wizard');
  const other = await openPanel(peer);
  await button(other, '退出').click();
  await dialog.getByLabel('邮箱', { exact: true }).waitFor();
  await button(other, '创建账号').click();
  await other.getByLabel('邮箱', { exact: true }).fill('second@example.test');
  await other.getByLabel('密码', { exact: true }).fill(password);
  await button(other, '注册并登录').click();
  await dialog.getByText('second@example.test', { exact: true }).waitFor();
  await page.evaluate(() => window.releaseOldAccountInfo());
  await dialog.getByText(/还没有云端项目/).waitFor();
  assert.equal(await dialog.getByRole('searchbox', { name: '搜索云端项目' }).inputValue(), '');
  assert.equal(await dialog.getByLabel('只读分享链接').count(), 0);
  assert.equal(await dialog.locator('.fs-cloud-item').count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    'PASS local draft confirmation and cancellation, pinned CAS on reload, tokenless revoke, cross-tab account isolation and late response'
  );
} finally {
  await browser?.close();
  if (site) await close(site.httpServer);
  if (api.listening) await close(api);
  store.close();
}
