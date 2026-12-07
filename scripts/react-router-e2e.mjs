/* eslint-env node */
// Full-site smoke test for the React Router runtime, distinct from the standalone workspace entry.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import config from '../vite.config.js';

let vite;
let browser;
const errors = [];
try {
  vite = await createServer({
    ...config,
    configFile: false,
    cacheDir: 'node_modules/.vite-router-smoke',
    logLevel: 'warn',
    plugins: config.plugins.filter(
      plugin => !['workbench-local-history', 'front-series-workspace-service'].includes(plugin?.name)
    ),
    server: { ...config.server, watch: null, port: 0, host: '127.0.0.1', open: false }
  });
  await vite.listen();
  browser = await chromium.launch({
    headless: true,
    ...(process.env.WORKBENCH_CHROME ? { executablePath: process.env.WORKBENCH_CHROME } : {})
  });
  const page = await browser.newPage();
  const workbenchRequests = [];
  page.setDefaultTimeout(60_000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const pathname = new URL(request.url()).pathname;
    if (pathname === '/src/pages/AssetWizard.jsx' || pathname.startsWith('/src/tools/asset-wizard/')) {
      workbenchRequests.push(pathname);
    }
  });
  let starRequests = 0;
  await page.route('https://api.github.com/repos/DavidHDev/react-bits', route => {
    starRequests++;
    return route.fulfill({ json: { stargazers_count: 43_500 } });
  });
  const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;

  // An invalid cached quality tier must not leave the live catalogue root blank.
  await page.addInitScript(() => {
    if (location.pathname === '/') {
      sessionStorage.setItem('rb-landing-quality', '1.5');
      localStorage.setItem('github_stars_cache', '{broken');
    }
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.mouse.move(1430, 890);
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.locator('.landing-wrapper:not([inert]) .lh-title').waitFor();
  assert.match(
    await page.evaluate(() => sessionStorage.getItem('rb-landing-quality')),
    /^\d+$/,
    'repairs the cached tier'
  );
  await page.waitForFunction(() => {
    try {
      return JSON.parse(localStorage.getItem('github_stars_cache'))?.count === '43.5K';
    } catch {
      return false;
    }
  });
  assert.equal(starRequests, 1, 'concurrent star widgets refresh one malformed cache once');
  assert.deepEqual(workbenchRequests, [], 'the landing route does not request workbench modules');

  await page.goto(`${origin}/asset-wizard`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: '我的项目', exact: true }).waitFor();
  assert.ok(workbenchRequests.includes('/src/pages/AssetWizard.jsx'));
  assert.ok(workbenchRequests.includes('/src/tools/asset-wizard/Workbench.jsx'));

  await page.goto(`${origin}/text-animations/gradient-text?routerSmoke=kept`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Gradient Text', exact: true }).waitFor();
  assert.equal(new URL(page.url()).search, '?routerSmoke=kept');
  assert.equal(await page.title(), 'Gradient Text — React Text Animation | React Bits');
  const restricted = await browser.newPage();
  restricted.on('pageerror', error => errors.push(error.message));
  await restricted.route(
    url => url.origin !== origin,
    route => route.abort()
  );
  await restricted.addInitScript(() => {
    for (const area of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, area, {
        get() {
          throw new DOMException('Storage unavailable', 'SecurityError');
        }
      });
    }
  });
  const offlineStars = restricted.waitForEvent(
    'requestfailed',
    request => request.url() === 'https://api.github.com/repos/DavidHDev/react-bits'
  );
  await restricted.goto(origin + '/get-started/index', { waitUntil: 'domcontentloaded' });
  await restricted.getByRole('heading', { name: 'Components', exact: true, level: 1 }).waitFor();
  await offlineStars;
  assert.equal(
    (await restricted.getByRole('link', { name: 'React Bits on GitHub', exact: true }).textContent()).trim(),
    '—',
    'no fabricated count offline'
  );
  await restricted.goto(origin + '/asset-wizard', { waitUntil: 'domcontentloaded' });
  await restricted.getByRole('heading', { name: '我的项目', exact: true }).waitFor();
  await restricted.getByRole('button', { name: '新建空白项目', exact: true }).waitFor();
  await restricted.close();
  assert.deepEqual(errors, []);
  console.log(
    'PASS full-site Router v7 direct routes, lazy workbench boundary, query preservation, Nuqs adapter, page metadata and optional storage fallbacks'
  );
} finally {
  await browser?.close();
  await vite?.close();
}
