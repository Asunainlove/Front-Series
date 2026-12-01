import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { link, lstat, mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { startWorkspaceSite } from './site.js';
import { defaultDistDir } from './staticSite.js';

const index = '<!doctype html><div id="root"></div><script type="module" src="/assets/main.js"></script>';
const script = 'document.querySelector("#root").textContent = "production workspace";';

async function fixture(t) {
  const tempRoot = await realpath(tmpdir());
  const root = await mkdtemp(path.join(tempRoot, 'front-series-site-'));
  const sites = [];
  t.after(async () => {
    await Promise.all(sites.map(site => site.close()));
    const ownedDirectory = await realpath(root);
    assert.equal(path.dirname(ownedDirectory), tempRoot);
    assert.ok(path.basename(ownedDirectory).startsWith('front-series-site-'));
    await rm(ownedDirectory, { recursive: true, force: true });
  });
  const distDir = path.join(root, 'build');
  const databasePath = path.join(root, 'workspace.sqlite');
  await mkdir(path.join(distDir, 'assets'), { recursive: true });
  await Promise.all([
    writeFile(path.join(distDir, 'index.html'), index),
    writeFile(path.join(distDir, 'assets', 'main.js'), script),
    writeFile(path.join(distDir, 'assets', 'phone.mp4'), '0123456789'),
    writeFile(path.join(distDir, 'workbench-previews.json'), '{}')
  ]);
  return {
    root,
    distDir,
    databasePath,
    async start(options = {}) {
      const site = await startWorkspaceSite({ env: {}, port: 0, distDir, databasePath, ...options });
      sites.push(site);
      return site;
    }
  };
}
function statusAt(origin, pathname, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = request(origin, { path: pathname, headers, agent: false }, res => {
      res.resume();
      res.once('end', () => resolve(res.statusCode));
    });
    req.once('error', reject);
    req.end();
  });
}

function writeApi(origin, route, body, headers = {}) {
  return fetch(`${origin}/api/workspace/${route}`, {
    method: 'POST',
    headers: { Origin: origin, 'X-Front-Series-Request': '1', 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });
}
test('creates a fresh database and retains the account on restart', async t => {
  const f = await fixture(t);
  await assert.rejects(lstat(f.databasePath), { code: 'ENOENT' });
  const first = await f.start();
  assert.equal(first.address.address, '127.0.0.1');
  assert.ok(first.address.port > 0);
  assert.deepEqual(first.lanOrigins, []);
  assert.ok((await stat(f.databasePath)).isFile());
  const account = { email: 'first-start@example.test', password: randomUUID() };
  const registration = await writeApi(first.origin, 'register', account);
  assert.equal(registration.status, 200);
  const { user } = await registration.json();
  assert.equal(user.email, account.email);
  await Promise.all([first.close(), first.close()]);
  const second = await f.start();
  const login = await writeApi(second.origin, 'login', account);
  assert.equal(login.status, 200);
  assert.deepEqual((await login.json()).user, user);
  assert.ok(login.headers.get('set-cookie')?.includes('HttpOnly'));
  assert.equal(
    (await writeApi(second.origin, 'login', account, { Origin: 'https://unrelated.example.test' })).status,
    403
  );
});

test('creates missing database parents and accepts WORKSPACE_* settings', async t => {
  const f = await fixture(t);
  const database = path.join(f.root, 'private', 'first-launch', 'accounts.sqlite');
  await assert.rejects(lstat(path.dirname(database)), { code: 'ENOENT' });
  const site = await f.start({
    port: undefined,
    databasePath: undefined,
    distDir: undefined,
    env: {
      WORKSPACE_PORT: '0',
      WORKSPACE_DIST_DIR: f.distDir,
      WORKSPACE_DB_PATH: database,
      WORKSPACE_SHARE_ORIGIN: 'https://phone.example.test/'
    }
  });
  assert.ok((await stat(database)).isFile());
  assert.equal(site.distDir, f.distDir);
  assert.deepEqual(await (await fetch(`${site.origin}/api/workspace/info`)).json(), {
    shareOrigin: 'https://phone.example.test'
  });
  assert.equal(await statusAt(site.origin, '/asset-wizard', { Host: 'phone.example.test' }), 200);
  assert.equal(await statusAt(site.origin, '/api/workspace/info', { Host: 'elsewhere.example.test' }), 403);
  await assert.rejects(f.start({ port: 65536 }), /端口/);
});

test('serves the workbench, lazy modules, recovery manifest and mobile byte ranges from one origin', async t => {
  const f = await fixture(t);
  const { origin } = await f.start();
  const redirect = await fetch(`${origin}/?view=phone`, { redirect: 'manual' });
  assert.equal(redirect.status, 302);
  assert.equal(redirect.headers.get('location'), '/asset-wizard?view=phone');
  for (const route of ['/asset-wizard', '/asset-wizard/']) {
    const page = await fetch(origin + route);
    assert.match(page.headers.get('content-type'), /^text\/html/);
    assert.equal(page.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(await page.text(), index);
  }
  const module = await fetch(`${origin}/assets/main.js?wb-retry=1`);
  assert.match(module.headers.get('content-type'), /javascript/);
  assert.equal(module.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(await module.text(), script);
  const head = await fetch(`${origin}/assets/main.js`, { method: 'HEAD' });
  assert.equal(head.headers.get('content-length'), String(script.length));
  assert.equal(await head.text(), '');
  assert.deepEqual(await (await fetch(`${origin}/workbench-previews.json`)).json(), {});
  for (const [range, result] of [
    ['bytes=2-5', '2345'],
    ['bytes=-3', '789'],
    ['bytes=7-', '789']
  ]) {
    const media = await fetch(`${origin}/assets/phone.mp4`, { headers: { Range: range } });
    assert.equal(media.status, 206);
    assert.equal(media.headers.get('content-type'), 'video/mp4');
    assert.equal(await media.text(), result);
  }
  const beyondEnd = await fetch(`${origin}/assets/phone.mp4`, { headers: { Range: 'bytes=10-' } });
  assert.equal(beyondEnd.status, 416);
  assert.equal(beyondEnd.headers.get('content-range'), 'bytes */10');
  assert.equal((await fetch(`${origin}/asset-wizard`, { method: 'POST' })).status, 405);
  assert.equal((await fetch(`${origin}/assets/missing.js`)).status, 404);
  const unknown = await fetch(`${origin}/api/workspace/nonexistent`);
  assert.equal(unknown.status, 404);
  assert.match(unknown.headers.get('content-type'), /json/);
});

test('LAN is opt-in and every displayed address uses the actual bound port', async t => {
  const f = await fixture(t);
  await assert.rejects(f.start({ host: '0.0.0.0' }), /lan/);
  const site = await f.start({ args: ['--lan'] });
  assert.equal(site.address.address, '0.0.0.0');
  assert.deepEqual(await (await fetch(`${site.origin}/api/workspace/info`)).json(), { shareOrigin: null });
  let reachableLanOrigin = null;
  for (const origin of site.lanOrigins) {
    try {
      const response = await fetch(`${origin}/api/workspace/info`);
      if (response.ok) {
        reachableLanOrigin = origin;
        break;
      }
    } catch {
      // Some machines enumerate disconnected VPN or virtual interfaces.
    }
  }
  if (reachableLanOrigin) {
    const remoteSession = await fetch(`${reachableLanOrigin}/api/workspace/session`);
    assert.equal(remoteSession.status, 403);
    const remoteRegister = await writeApi(reachableLanOrigin, 'register', {
      email: 'lan@example.test',
      password: randomUUID()
    });
    assert.equal(remoteRegister.status, 403);
    const anonymousShare = await fetch(`${reachableLanOrigin}/api/workspace/share/${'a'.repeat(43)}`);
    assert.equal(anonymousShare.status, 404, 'anonymous share reads remain reachable without exposing account routes');
    assert.equal(await statusAt(reachableLanOrigin, '/asset-wizard'), 200);
  } else {
    t.diagnostic('No reachable LAN interface; pure route-policy tests cover the local-only API gate.');
  }
  for (const origin of site.lanOrigins) {
    assert.notEqual(new URL(origin).hostname, '0.0.0.0');
    assert.equal(Number(new URL(origin).port), site.address.port);
  }
  const configured = await f.start({ lan: true, shareOrigin: 'https://design.example.test' });
  assert.deepEqual(await (await fetch(`${configured.origin}/api/workspace/info`)).json(), {
    shareOrigin: 'https://design.example.test'
  });
});

test('only public build files are readable and invalid path forms are rejected', async t => {
  const f = await fixture(t);
  await mkdir(path.join(f.distDir, 'src'));
  await Promise.all(
    ['.env', 'package.json', 'workspace.sqlite', 'assets/main.js.map', 'src/main.js'].map(name =>
      writeFile(path.join(f.distDir, name), 'private fixture')
    )
  );
  const site = await f.start();
  for (const route of [
    '/../workspace.sqlite',
    '/%2e%2e/workspace.sqlite',
    '/assets%2fmain.js',
    '/assets%5cmain.js',
    '/assets/%252e/file.js',
    '//invalid.test/a',
    '/assets/%00.js',
    '/assets/main.js:stream',
    '/%FF'
  ]) {
    assert.equal(await statusAt(site.origin, route), 400, route);
  }
  for (const route of [
    '/assets/',
    '/package.json',
    '/workspace.sqlite',
    '/assets/main.js.map',
    '/src/main.js',
    '/__workbench/pair',
    '/@fs/file'
  ]) {
    assert.equal(await statusAt(site.origin, route), 404, route);
  }
  assert.equal(await statusAt(site.origin, '/.env'), 400);
  await assert.rejects(f.start({ databasePath: path.join(f.distDir, 'assets', 'new.json') }), /WORKSPACE_DB_PATH/);
  await assert.rejects(f.start({ distDir: fileURLToPath(new URL('../', import.meta.url)) }), /WORKSPACE_DIST_DIR/);
  await assert.rejects(f.start({ distDir: path.join(f.root, 'missing-build') }), /build:workspace/);
  assert.equal(defaultDistDir, fileURLToPath(new URL('../dist-workspace', import.meta.url)));
});

test('rejects directory links, multiply linked files and database paths leading into the build', async t => {
  const f = await fixture(t);
  const privateDir = path.join(f.root, 'private');
  await mkdir(privateDir);
  const privateFile = path.join(privateDir, 'private.js');
  await writeFile(privateFile, 'private');
  const directoryLink = process.platform === 'win32' ? 'junction' : 'dir';
  await symlink(privateDir, path.join(f.distDir, 'assets', 'alias'), directoryLink);
  await link(privateFile, path.join(f.distDir, 'assets', 'copy.js'));
  await symlink(f.distDir, path.join(f.root, 'build-alias'), directoryLink);
  const site = await f.start();
  assert.equal(await statusAt(site.origin, '/assets/alias/private.js'), 404);
  assert.equal(await statusAt(site.origin, '/assets/copy.js'), 404);
  await assert.rejects(f.start({ distDir: path.join(f.root, 'build-alias') }), /WORKSPACE_DIST_DIR/);
  await assert.rejects(
    f.start({ databasePath: path.join(f.root, 'build-alias', 'new-dir', 'workspace.sqlite') }),
    /WORKSPACE_DB_PATH/
  );
  await assert.rejects(lstat(path.join(f.distDir, 'new-dir')), { code: 'ENOENT' });
  assert.equal(await readFile(privateFile, 'utf8'), 'private');
});

test('a file symlink inside the build is never served as a module', async t => {
  const f = await fixture(t);
  const assets = path.join(f.distDir, 'assets');
  try {
    await symlink(path.join(assets, 'main.js'), path.join(assets, 'alias.js'), 'file');
  } catch (error) {
    if (process.platform !== 'win32' || error.code !== 'EPERM') throw error;
    t.skip('The Windows account cannot create file symlinks. Directory junctions are covered separately.');
    return;
  }
  const { origin } = await f.start();
  assert.equal(await statusAt(origin, '/assets/alias.js'), 404);
  assert.equal(await statusAt(origin, '/assets/main.js'), 200);
});
