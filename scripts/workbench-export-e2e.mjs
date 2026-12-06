/* eslint-env node */
// Render the files from the actual ZIP. The fixture shares this checkout's build toolchain, not its app code.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';
import { exportPackage } from '../src/tools/asset-wizard/archive.js';
import { restore } from '../src/tools/asset-wizard/model.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const cache = path.join(root, 'node_modules', '.cache');
await fs.mkdir(cache, { recursive: true });
const out = await fs.mkdtemp(path.join(await fs.realpath(cache), 'front-series-export-'));
const app = path.join(out, 'app');
const journal = [
  { type: 'start', name: '交付校验', projectType: '作品集' },
  {
    type: 'saveReferenceAsset',
    id: 'id-cards',
    sourceId: 'Components/CardSwap',
    name: '卡片',
    props: { children: '作者的卡片标题', intro: false }
  },
  {
    type: 'saveReferenceAsset',
    id: 'id-folder',
    sourceId: 'Components/Folder',
    variant: 'TS-CSS',
    name: '文件夹',
    props: { children: '作者的文件夹标题', defaultOpen: true, intro: false }
  },
  { type: 'saveAsset', id: 'id-search', sourceId: 'local/search', name: '索引', value: '搜索页面' },
  { type: 'continue' },
  { type: 'continue', skip: true },
  { type: 'addPage', id: 'id-home', name: '首页' },
  { type: 'addPage', id: 'id-notes', name: '交付清单' }
];
for (const [i, [id, role]] of [
  ['cards', 'card'],
  ['folder', 'card'],
  ['search', 'search']
].entries()) {
  const slotId = `id-slot-${id}`;
  journal.push({ type: 'addSlot', id: slotId, pageId: 'id-home', role });
  journal.push({ type: 'layout', slotId, device: 'desktop', box: { x: 0, y: i * 32, w: 95, h: 31 } });
  journal.push({
    type: 'plan',
    id: `id-plan-${id}`,
    slotId,
    componentId: `id-${id}`,
    animationIds: [],
    name: '当前版本'
  });
}
const { state } = restore(JSON.stringify({ schemaVersion: 2, journal }));
let server, browser;
try {
  for (const [name, bytes] of Object.entries(unzipSync(exportPackage(state, journal)))) {
    if (!name.startsWith('app/')) continue;
    const target = path.join(out, name);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, bytes);
  }
  execFileSync(process.execPath, ['install-assets.mjs', path.join(root, 'public/r')], { cwd: app });
  await build({ root: app, logLevel: 'warn' });
  server = await preview({ root: app, configFile: false, preview: { host: '127.0.0.1', port: 0 } });
  browser = await chromium.launch({ executablePath: process.env.WORKBENCH_CHROME, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route(
    url => url.hostname !== '127.0.0.1',
    route => route.abort()
  );
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}`, { waitUntil: 'networkidle' });
  const search = page.getByRole('searchbox', { name: '搜索内容' });
  const results = page.getByRole('region', { name: '页面搜索结果' });
  await search.fill('清单');
  await search.press('Enter');
  await results.getByRole('button', { name: '交付清单' }).waitFor();
  await search.fill('不存在');
  assert.deepEqual(
    {
      authoredCard: await page.getByText('作者的卡片标题', { exact: true }).count(),
      authoredFolder: await page.getByText('作者的文件夹标题', { exact: true }).count(),
      staleResults: await results.count()
    },
    { authoredCard: 1, authoredFolder: 1, staleResults: 0 }
  );
  await search.press('Enter');
  await results.getByText('没有匹配的页面').waitFor();
  await search.fill('清单');
  await search.press('Enter');
  await results.getByRole('button', { name: '交付清单' }).click();
  await page.getByRole('heading', { name: '交付清单', exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS production ZIP: authored CardSwap and Folder content, search invalidation and navigation');
} finally {
  await browser?.close();
  if (server) await new Promise(resolve => server.httpServer.close(resolve));
  const dir = await fs.realpath(out);
  if (dir !== out || path.dirname(dir) !== (await fs.realpath(cache))) {
    console.error(`Refusing to remove an unexpected temporary export path: ${dir}`);
    process.exitCode = 1;
  } else {
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}
