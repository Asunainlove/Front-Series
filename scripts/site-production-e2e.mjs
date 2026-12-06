/* eslint-env node */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const outDir = path.resolve(process.argv[2] || 'dist');
const executablePath =
  process.env.WORKBENCH_CHROME ||
  [
    path.join(process.env.ProgramFiles || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:/Program Files (x86)', 'Microsoft/Edge/Application/msedge.exe')
  ].find(existsSync);
const server = await preview({
  configFile: false,
  root: process.cwd(),
  build: { outDir },
  preview: { host: '127.0.0.1', port: 0, strictPort: true }
});
let browser;

try {
  browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const cases = [
    {
      name: 'home',
      route: '/',
      title: /React Bits — Free Animated React Components/,
      maxEncodedJsBytes: 256 * 1024,
      heading: 'Animated React components for websites people remember.',
      excludes: /^(?:TextureLab-|three\.module-|LanyardDemo-)/
    },
    {
      name: 'workbench',
      route: '/asset-wizard',
      title: /Front-Series — 设计素材工作台/,
      maxEncodedJsBytes: 256 * 1024,
      heading: '我的项目',
      excludes: /^(?:TextureLab-|three\.module-|LanyardDemo-)/
    },
    {
      name: 'texture-lab',
      route: '/tools/texture-lab',
      title: /^Texture Lab/,
      includes: /^TextureLab-/
    },
    {
      name: 'lanyard',
      route: '/components/lanyard',
      title: /^Lanyard/,
      heading: 'Lanyard',
      includes: /^(?:three\.module-|LanyardDemo-)/,
      includesAll: [/^three\.module-/, /^LanyardDemo-/]
    }
  ];

  for (const scenario of cases) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route =>
      new URL(route.request().url()).origin === origin ? route.continue() : route.abort()
    );
    await page.mouse.move(1430, 890);
    await page.goto(origin + scenario.route, { waitUntil: 'networkidle', timeout: 60_000 });
    await page.waitForTimeout(250);

    const pageData = await page.evaluate(() => {
      const scripts = performance.getEntriesByType('resource').flatMap(resource => {
        const url = new URL(resource.name);
        if (url.origin !== location.origin || !url.pathname.endsWith('.js')) return [];
        return [{ file: url.pathname.split('/').pop(), bytes: resource.encodedBodySize }];
      });
      return {
        title: document.title,
        headings: [...document.querySelectorAll('h1')].map(node => node.textContent.trim()),
        scripts,
        encodedJsBytes: scripts.reduce((total, script) => total + script.bytes, 0)
      };
    });
    const scriptNames = pageData.scripts.map(script => script.file);
    assert.match(pageData.title, scenario.title, `${scenario.name} title`);
    if (scenario.heading) assert.ok(pageData.headings.includes(scenario.heading), `${scenario.name} heading`);
    if (scenario.excludes) {
      assert.equal(
        scriptNames.some(file => scenario.excludes.test(file)),
        false,
        `${scenario.name} keeps route-specific heavy chunks unloaded`
      );
    }
    if (scenario.includes) {
      assert.ok(
        scriptNames.some(file => scenario.includes.test(file)),
        `${scenario.name} loads its route chunk`
      );
    }
    if (scenario.maxEncodedJsBytes !== undefined) {
      assert.ok(
        pageData.encodedJsBytes <= scenario.maxEncodedJsBytes,
        `${scenario.name} initial-route JavaScript exceeds ${scenario.maxEncodedJsBytes} encoded bytes (${pageData.encodedJsBytes})`
      );
    }
    for (const pattern of scenario.includesAll || []) {
      assert.ok(
        scriptNames.some(file => pattern.test(file)),
        `${scenario.name} loads ${pattern}`
      );
    }
    assert.deepEqual(errors, [], `${scenario.name} has no page errors`);
    console.log(
      `PASS ${scenario.name}: ${pageData.scripts.length} JS requests, ${pageData.encodedJsBytes} encoded body bytes` +
        (scenario.maxEncodedJsBytes === undefined ? '' : ` (budget ${scenario.maxEncodedJsBytes})`)
    );
    await context.close();
  }
  console.log('PASS production routes keep Texture Lab and Three/Lanyard chunks off the homepage and workbench');
} finally {
  await browser?.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
