/* eslint-env node */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const executablePath =
  process.env.WORKBENCH_CHROME ||
  [
    path.join(process.env.ProgramFiles || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)', 'Microsoft/Edge/Application/msedge.exe')
  ].find(existsSync);
const heavyChunks = /^(?:TextureLab|three\.module|LanyardDemo|AnnouncementModal)-/;
const dashboard = {
  title: /^Front-Series — 设计素材工作台$/,
  heading: '我的项目',
  ready: '.wb-dashboard-actions .wb-new-project',
  excludes: [heavyChunks, /^(?:WorkbenchEditor|AccountPanel|DraftRecovery|Candidates|Canvas)-/]
};
const catalogue = [
  {
    route: '/',
    title: /React Bits — Free Animated React Components/,
    heading: 'Animated React components for websites people remember.',
    ready: '.landing-wrapper:not([inert]) .lh-art-layer',
    maxBytes: 256 * 1024,
    excludes: [heavyChunks]
  },
  { ...dashboard, route: '/asset-wizard', maxBytes: 256 * 1024 },
  { route: '/tools/texture-lab', title: /^Texture Lab/, ready: '.lab-main', includes: [/^TextureLab-/] },
  {
    route: '/components/lanyard',
    title: /^Lanyard/,
    heading: 'Lanyard',
    ready: '.demo-container',
    includes: [/^three\.module-/, /^LanyardDemo-/]
  }
];

async function checkRoute(page, origin, site, scenario) {
  const label = `${site} ${scenario.route}`;
  const errors = [];
  const requested = [];
  page.setDefaultTimeout(60_000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    const url = new URL(request.url());
    if (url.origin === origin && (request.resourceType() === 'script' || /\.m?js$/.test(url.pathname))) {
      requested.push(url.href);
    }
  });
  await page.route('**/*', route =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort()
  );
  await page.addInitScript(() => performance.setResourceTimingBufferSize(2000));
  await page.goto(origin + scenario.route, { waitUntil: 'domcontentloaded' });
  // The static catalogue already contains real headings. Wait for the mounted app and its initial imports, not a sleep.
  await page.locator(scenario.ready).waitFor();
  if (scenario.heading) await page.getByRole('heading', { level: 1, name: scenario.heading, exact: true }).waitFor();
  await page.waitForLoadState('networkidle');
  const scripts = await page.evaluate(urls => {
    const wanted = new Set(urls);
    return performance
      .getEntriesByType('resource')
      .filter(entry => wanted.has(entry.name))
      .map(entry => ({
        url: entry.name,
        bytes: entry.encodedBodySize
      }));
  }, requested);
  assert.deepEqual(errors, [], `${label}: uncaught page errors`);
  assert.match(await page.title(), scenario.title, `${label}: document title`);
  assert.deepEqual(scripts.map(item => item.url).sort(), [...requested].sort(), `${label}: incomplete script timings`);
  assert.ok(scripts.length && scripts.every(item => item.bytes > 0), `${label}: missing script response bytes`);
  const files = scripts.map(item => new URL(item.url).pathname.split('/').pop());
  for (const pattern of scenario.excludes ?? []) {
    assert.deepEqual(
      files.filter(file => pattern.test(file)),
      [],
      `${label}: unexpected cold-load chunk`
    );
  }
  for (const pattern of scenario.includes ?? []) {
    assert.ok(
      files.some(file => pattern.test(file)),
      `${label}: should load ${pattern}`
    );
  }
  const bytes = scripts.reduce((total, item) => total + item.bytes, 0);
  if (scenario.maxBytes !== undefined) {
    assert.ok(
      bytes <= scenario.maxBytes,
      `${label}: ${bytes} encoded JS bytes exceed ${scenario.maxBytes}: ${files.join(', ')}`
    );
  }
  console.log(
    `PASS ${label}: ${files.length} JS requests, ${bytes} encoded body bytes` +
      (scenario.maxBytes === undefined ? '' : ` (budget ${scenario.maxBytes})`)
  );
}

async function checkBuild(browser, site, directory, scenarios) {
  const server = await preview({
    configFile: false,
    build: { outDir: path.resolve(directory) },
    preview: { host: '127.0.0.1', port: 0, strictPort: true }
  });
  try {
    const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
    for (const scenario of scenarios) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      try {
        await checkRoute(page, origin, site, scenario);
      } finally {
        await page.close();
      }
    }
  } finally {
    await new Promise(resolve => server.httpServer.close(resolve));
  }
}

const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
try {
  await checkBuild(browser, 'catalogue', process.argv[2] || 'dist', catalogue);
  if (process.argv[3]) {
    await checkBuild(browser, 'Front-Series standalone', process.argv[3], [
      { ...dashboard, route: '/', maxBytes: 128 * 1024 }
    ]);
  }
} finally {
  await browser.close();
}
