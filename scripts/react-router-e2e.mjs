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
    plugins: config.plugins.filter(plugin =>
      !['workbench-local-history', 'front-series-workspace-service'].includes(plugin?.name)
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
  await page.route('https://api.github.com/repos/DavidHDev/react-bits', route =>
    route.fulfill({ json: { stargazers_count: 43_500 } })
  );
  const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;

  // An invalid cached quality tier must not leave the live catalogue root blank.
  await page.addInitScript(() => {
    if (location.pathname === '/') sessionStorage.setItem('rb-landing-quality', '1.5');
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.mouse.move(1430, 890);
  await page.goto(origin, { waitUntil: 'domcontentloaded' });
  await page.locator('.landing-wrapper:not([inert]) .lh-title').waitFor();
  assert.match(await page.evaluate(() => sessionStorage.getItem('rb-landing-quality')), /^\d+$/, 'repairs the cached tier');
  assert.deepEqual(workbenchRequests, [], 'the landing route does not request workbench modules');

  await page.goto(`${origin}/asset-wizard`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: '我的项目', exact: true }).waitFor();
  assert.ok(workbenchRequests.includes('/src/pages/AssetWizard.jsx'));
  assert.ok(workbenchRequests.includes('/src/tools/asset-wizard/Workbench.jsx'));

  await page.goto(`${origin}/text-animations/gradient-text?routerSmoke=kept`, { waitUntil: 'domcontentloaded' });
  await page.getByRole('heading', { name: 'Gradient Text', exact: true }).waitFor();
  assert.equal(new URL(page.url()).search, '?routerSmoke=kept');
  assert.equal(await page.title(), 'Gradient Text — React Text Animation | React Bits');
  assert.deepEqual(errors, []);
  console.log('PASS full-site Router v7 direct routes, lazy workbench boundary, query preservation, Nuqs adapter and page metadata');
} finally {
  await browser?.close();
  await vite?.close();
}
