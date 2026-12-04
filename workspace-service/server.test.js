import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { request as createHttpRequest, createServer as createHttpServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { manifest } from '../src/tools/asset-wizard/projectManifest.js';
import { resolve, restore } from '../src/tools/asset-wizard/model.js';
import { createWorkspaceStore } from './store.js';
import { createWorkspaceServer, isLanRequestAllowed, parseWorkspaceServiceConfig } from './server.js';
import { workspaceService } from './vitePlugin.js';

const PASSWORD = 'correct horse battery staple';
const PROJECT_ID = 'wb-test-project-1';
const start = { type: 'start', name: '城市展厅', projectType: '作品集' };

// A real editor export, including old copy, a deleted page/asset and a formerly active alternative.
function editorDocument() {
  const journal = [
    { ...start, note: 'PRIVATE author note' },
    { type: 'reference', sourceId: 'TextAnimations/BlurText' },
    { type: 'saveAsset', id: 'id-PRIVATE-deleted', name: 'PRIVATE removed', sourceId: 'local/search', value: 'PRIVATE deleted copy' },
    { type: 'deleteAsset', id: 'id-PRIVATE-deleted' },
    { type: 'saveAsset', id: 'id-PRIVATE-alt', name: 'PRIVATE alternate', sourceId: 'local/heading', value: 'PRIVATE unused copy' },
    { type: 'saveReferenceAsset', id: 'id-title', name: 'PRIVATE early title', sourceId: 'TextAnimations/GradientText',
      variant: 'TS-TW', roles: ['heading'], props: { children: 'PRIVATE first draft', angle: 45 } },
    { type: 'editAsset', id: 'id-title', name: '渐变标题', props: { children: '展览开幕', angle: 135 } },
    { type: 'continue' },
    { type: 'saveAsset', id: 'id-rise', name: '标题入场', sourceId: 'local/rise', value: 450 },
    { type: 'saveAsset', id: 'id-PRIVATE-fade', name: 'PRIVATE unused motion', sourceId: 'local/fade', value: 725 },
    { type: 'continue' },
    { type: 'addPage', id: 'id-PRIVATE-page', name: 'PRIVATE old page name' },
    { type: 'renamePage', pageId: 'id-PRIVATE-page', name: '展厅首页' },
    { type: 'addSlot', id: 'id-hero', pageId: 'id-PRIVATE-page', role: 'heading', name: '展览入口' },
    { type: 'plan', id: 'id-PRIVATE-old-plan', slotId: 'id-hero', name: 'PRIVATE alternate plan', componentId: 'id-PRIVATE-alt', animationIds: ['id-PRIVATE-fade'] },
    { type: 'activate', id: 'id-PRIVATE-old-plan', slotId: 'id-hero' },
    { type: 'plan', id: 'id-final', slotId: 'id-hero', name: 'PRIVATE internal plan label', componentId: 'id-title', animationIds: ['id-rise'] },
    { type: 'activate', id: 'id-final', slotId: 'id-hero' },
    { type: 'addSlot', id: 'id-empty', pageId: 'id-PRIVATE-page', role: 'heading', name: '展厅导览' },
    { type: 'plan', id: 'id-pending', slotId: 'id-empty', name: 'PRIVATE unselected', componentId: null, animationIds: [] },
    { type: 'addPage', id: 'id-discard', name: 'PRIVATE deleted page' },
    { type: 'deletePage', pageId: 'id-discard' },
    { type: 'continue' },
    { type: 'visit', stage: 2 }
  ];
  const { state } = restore(JSON.stringify({ schemaVersion: 2, journal }));
  const document = JSON.parse(manifest(state, journal));
  document.componentLibrary.find(asset => asset.assetId === 'id-title').props.children = 'PRIVATE stale manifest copy';
  document.favorites = ['PRIVATE starred item'];
  return document;
}

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  return `http://127.0.0.1:${address.port}`;
}

async function close(server) {
  if (!server?.listening) return;
  await new Promise((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
}

async function startApi(t, { now, ...options } = {}) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'react-bits-workspace-http-'));
  const store = createWorkspaceStore({ filename: path.join(directory, 'workspace.sqlite'), now });
  const server = createWorkspaceServer({ store, ...options });
  const origin = await listen(server);
  t.after(async () => {
    await close(server);
    store.close();
    await rm(directory, { recursive: true, force: true });
  });
  return { server, store, origin };
}

function request(origin, route, { method = 'GET', body, cookie, headers = {}, csrf = true, requestOrigin = origin } = {}) {
  const requestHeaders = { Accept: 'application/json', ...headers };
  if (method !== 'GET' && method !== 'HEAD' && csrf) {
    requestHeaders['x-front-series-request'] = '1';
    if (requestOrigin !== null) requestHeaders.Origin = requestOrigin;
  }
  if (body !== undefined && !Object.hasOwn(requestHeaders, 'Content-Type') && !Object.hasOwn(requestHeaders, 'content-type')) {
    requestHeaders['Content-Type'] = 'application/json';
  }
  if (cookie) requestHeaders.Cookie = cookie;
  const encodedBody = body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body);
  return fetch(`${origin}${route}`, { method, headers: requestHeaders, body: encodedBody, redirect: 'manual' });
}

async function json(response) {
  return response.status === 204 ? null : response.json();
}

function cookiePair(response) {
  const value = response.headers.get('set-cookie');
  assert.ok(value, 'expected a session cookie');
  return value.split(';', 1)[0];
}

function attachPlugin(plugin, { onClose } = {}) {
  let middleware;
  const vite = {
    middlewares: { use(handler) { middleware = handler; } },
    httpServer: { once(event, callback) { if (event === 'close' && onClose) onClose.value = callback; } },
    config: { logger: { warn(message) { throw new Error(message); } } }
  };
  return Promise.resolve(plugin.configureServer(vite)).then(() => {
    assert.equal(typeof middleware, 'function');
    return middleware;
  });
}

function proxyServerFor(middleware) {
  return createHttpServer((req, res) => {
    middleware(req, res, () => {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('not proxied');
    });
  });
}

test('LAN mode keeps account and project APIs local while allowing anonymous sharing reads', () => {
  assert.equal(isLanRequestAllowed(false, '192.168.1.44', 'projects'), true);
  assert.equal(isLanRequestAllowed(true, '127.0.0.1', 'projects'), true);
  assert.equal(isLanRequestAllowed(true, '::1', 'session'), true);
  assert.equal(isLanRequestAllowed(true, '192.168.1.44', 'info'), true);
  assert.equal(isLanRequestAllowed(true, '192.168.1.44', 'shared-project'), true);
  assert.equal(isLanRequestAllowed(true, '192.168.1.44', 'session'), false);
  assert.equal(isLanRequestAllowed(true, '192.168.1.44', 'projects'), false);
});

test('service config defaults to loopback and only exposes LAN binding through --lan', () => {
  const local = parseWorkspaceServiceConfig([], {});
  assert.equal(local.host, '127.0.0.1');
  assert.equal(local.port, 8787);
  assert.equal(local.shareOrigin, null);

  const lan = parseWorkspaceServiceConfig(['--lan'], {
    WORKSPACE_PORT: '9100',
    WORKSPACE_SHARE_ORIGIN: 'https://design.example.test/'
  });
  assert.equal(lan.host, '0.0.0.0');
  assert.equal(lan.lan, true);
  assert.equal(lan.port, 9100);
  assert.equal(lan.shareOrigin, 'https://design.example.test');
  assert.throws(() => parseWorkspaceServiceConfig(['--host', '0.0.0.0'], {}), /仅支持/);
  assert.throws(() => parseWorkspaceServiceConfig([], { WORKSPACE_SHARE_ORIGIN: 'https://example.test/path' }), /origin/);
  assert.throws(() => parseWorkspaceServiceConfig([], { WORKSPACE_MAX_BODY_BYTES: '999999999' }), /字节/);
});

test('account, project CAS, deletion, and read-only sharing routes honor the frontend contract', async t => {
  const { origin } = await startApi(t, { shareOrigin: 'https://share.example.test/' });
  const infoResponse = await request(origin, '/api/workspace/info');
  assert.equal(infoResponse.status, 200);
  assert.deepEqual(await json(infoResponse), { shareOrigin: 'https://share.example.test' });
  assert.match(infoResponse.headers.get('cache-control'), /no-store/);
  assert.equal(infoResponse.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(infoResponse.headers.get('referrer-policy'), 'no-referrer');

  const emptySession = await request(origin, '/api/workspace/session');
  assert.deepEqual(await json(emptySession), { user: null });
  assert.equal(emptySession.headers.get('content-type'), 'application/json; charset=utf-8');

  const registeredResponse = await request(origin, '/api/workspace/register', {
    method: 'POST',
    body: { email: '  Designer@example.com ', password: PASSWORD }
  });
  assert.equal(registeredResponse.status, 200);
  const registered = await json(registeredResponse);
  assert.equal(registered.user.email, 'designer@example.com');
  assert.equal(Object.hasOwn(registered, 'token'), false);
  const ownerCookie = cookiePair(registeredResponse);
  assert.match(registeredResponse.headers.get('set-cookie'), /HttpOnly/);
  assert.match(registeredResponse.headers.get('set-cookie'), /SameSite=Strict/);
  assert.match(registeredResponse.headers.get('set-cookie'), /Path=\//);
  assert.doesNotMatch(registeredResponse.headers.get('set-cookie'), /Secure/);

  const session = await request(origin, '/api/workspace/session', { cookie: ownerCookie });
  assert.deepEqual(await json(session), { user: registered.user });

  const initialDocument = { schemaVersion: 2, journal: [start] };
  const createdResponse = await request(origin, '/api/workspace/projects', {
    method: 'POST',
    cookie: ownerCookie,
    body: { id: PROJECT_ID, name: '我的装配', stage: 1, expectedRevision: 0, document: initialDocument }
  });
  assert.equal(createdResponse.status, 201);
  const created = (await json(createdResponse)).project;
  assert.equal(created.revision, 1);
  assert.deepEqual(created.document, initialDocument);

  const list = await request(origin, '/api/workspace/projects', { cookie: ownerCookie });
  assert.deepEqual((await json(list)).projects.map(project => project.id), [PROJECT_ID]);
  const read = await request(origin, `/api/workspace/projects/${PROJECT_ID}`, { cookie: ownerCookie });
  assert.deepEqual((await json(read)).project, created);

  const apiShapeUpdate = await request(origin, `/api/workspace/projects/${PROJECT_ID}`, {
    method: 'PUT',
    cookie: ownerCookie,
    body: { document: { schemaVersion: 2, journal: [start, { type: 'reference', sourceId: 'TextAnimations/BlurText' }] }, expectedRevision: 1 }
  });
  assert.equal(apiShapeUpdate.status, 200);
  const preserved = (await json(apiShapeUpdate)).project;
  assert.equal(preserved.name, '我的装配');
  assert.equal(preserved.stage, 1);
  assert.equal(preserved.revision, 2);

  const documentMetadataUpdate = await request(origin, `/api/workspace/projects/${PROJECT_ID}`, {
    method: 'PUT',
    cookie: ownerCookie,
    body: {
      document: { schemaVersion: 2, journal: [start, { type: 'continue', skip: true }, { type: 'continue', skip: true }], name: '文档命名', stage: 3 },
      expectedRevision: 2
    }
  });
  assert.equal(documentMetadataUpdate.status, 200);
  const updated = (await json(documentMetadataUpdate)).project;
  assert.equal(updated.name, '文档命名');
  assert.equal(updated.stage, 3);
  assert.equal(updated.revision, 3);

  const explicitMetadataUpdate = await request(origin, `/api/workspace/projects/${PROJECT_ID}`, {
    method: 'PUT',
    cookie: ownerCookie,
    body: {
      name: '显式名称',
      stage: 2,
      document: { ...editorDocument(), name: 'PRIVATE 不会覆盖显式值', stage: 4 },
      expectedRevision: 3
    }
  });
  assert.equal(explicitMetadataUpdate.status, 200);
  const latest = (await json(explicitMetadataUpdate)).project;
  assert.equal(latest.name, '显式名称');
  assert.equal(latest.stage, 2);
  assert.equal(latest.revision, 4);

  const staleUpdate = await request(origin, `/api/workspace/projects/${PROJECT_ID}`, {
    method: 'PUT', cookie: ownerCookie, body: { document: initialDocument, expectedRevision: 3 }
  });
  assert.equal(staleUpdate.status, 409);
  assert.equal(typeof (await json(staleUpdate)).error, 'string');

  const putCreated = await request(origin, '/api/workspace/projects/created-by-put', {
    method: 'PUT',
    cookie: ownerCookie,
    body: { document: { schemaVersion: 2, name: 'PUT 新建', stage: 0, journal: [] }, expectedRevision: 0 }
  });
  assert.equal(putCreated.status, 200);
  assert.equal((await json(putCreated)).project.name, 'PUT 新建');

  const shareResponse = await request(origin, `/api/workspace/projects/${PROJECT_ID}/share`, {
    method: 'POST', cookie: ownerCookie, body: {}
  });
  assert.equal(shareResponse.status, 201);
  const share = await json(shareResponse);
  assert.match(share.token, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(Number.isFinite(Date.parse(share.expiresAt)));

  const publicRead = await request(origin, `/api/workspace/share/${share.token}`);
  assert.equal(publicRead.status, 200);
  assert.match(publicRead.headers.get('cache-control'), /no-store/);
  const publicRecord = (await json(publicRead)).project;
  const { document: preview, ...metadata } = publicRecord;
  assert.deepEqual(metadata, { id: PROJECT_ID, name: start.name, stage: 4, revision: 4, updatedAt: latest.updatedAt });
  assert.deepEqual(Object.keys(preview).sort(), ['journal', 'schemaVersion']);
  assert.doesNotMatch(JSON.stringify(publicRecord), /PRIVATE|TextAnimations\/BlurText|local\/fade|显式名称/);
  assert.equal(preview.journal.some(command => command.type === 'activate'), false);
  const { state } = restore(JSON.stringify(preview));
  const [hero, empty] = state.pages[0].slots;
  assert.equal(state.stage, 4);
  assert.deepEqual(state.candidateSessions, { component: [], animation: [] });
  assert.deepEqual(state.pages.map(page => page.name), ['展厅首页']);
  assert.deepEqual([hero.name, empty.name], ['展览入口', '展厅导览']);
  assert.equal(state.bindings[hero.id].plans.length, 1);
  assert.equal(state.componentAssets.length, 1);
  assert.equal(state.animationAssets.length, 1);
  const active = resolve(state, hero);
  assert.equal(active.component.props.children, '展览开幕');
  assert.equal(active.component.props.angle, 135);
  assert.equal(active.animations[0].props.durationMs, 450);
  assert.equal(resolve(state, empty), null);
  assert.deepEqual((await json(await request(origin, `/api/workspace/projects/${PROJECT_ID}`, { cookie: ownerCookie }))).project, latest);
  const forbiddenWrite = await request(origin, `/api/workspace/share/${share.token}`, {
    method: 'PUT', body: { document: initialDocument, expectedRevision: 4 }
  });
  assert.equal(forbiddenWrite.status, 405);

  const revoke = await request(origin, `/api/workspace/projects/${PROJECT_ID}/share`, {
    method: 'DELETE', cookie: ownerCookie, body: {}
  });
  assert.equal(revoke.status, 204);
  assert.equal(await json(revoke), null);
  assert.equal((await request(origin, `/api/workspace/share/${share.token}`)).status, 404);

  const secondAccountResponse = await request(origin, '/api/workspace/register', {
    method: 'POST', body: { email: 'other@example.com', password: PASSWORD }
  });
  const otherCookie = cookiePair(secondAccountResponse);
  assert.equal((await request(origin, `/api/workspace/projects/${PROJECT_ID}`, { cookie: otherCookie })).status, 404);
  assert.deepEqual((await json(await request(origin, '/api/workspace/projects', { cookie: otherCookie }))).projects, []);

  const shareRoute = `/api/workspace/projects/${PROJECT_ID}/share`;
  const live = await json(await request(origin, shareRoute, { method: 'POST', cookie: ownerCookie, body: {} }));
  for (const method of ['POST', 'DELETE']) {
    assert.equal((await request(origin, shareRoute, { method, body: {} })).status, 401);
    assert.equal((await request(origin, shareRoute, { method, cookie: otherCookie, body: {} })).status, 404);
    assert.equal((await request(origin, shareRoute, { method, cookie: ownerCookie, csrf: false, body: {} })).status, 403);
  }
  assert.equal((await request(origin, `/api/workspace/projects/${PROJECT_ID}`, {
    method: 'DELETE', cookie: ownerCookie, body: { expectedRevision: 3 }
  })).status, 409);
  assert.equal((await request(origin, `/api/workspace/share/${live.token}`)).status, 200);

  const deleted = await request(origin, `/api/workspace/projects/${PROJECT_ID}`, {
    method: 'DELETE', cookie: ownerCookie, body: { expectedRevision: 4 }
  });
  assert.equal(deleted.status, 204);
  assert.equal((await request(origin, `/api/workspace/share/${live.token}`)).status, 404);
  assert.equal((await request(origin, `/api/workspace/projects/${PROJECT_ID}`, { cookie: ownerCookie })).status, 404);

  const logout = await request(origin, '/api/workspace/logout', { method: 'POST', cookie: ownerCookie, body: {} });
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
  assert.deepEqual(await json(await request(origin, '/api/workspace/session', { cookie: ownerCookie })), { user: null });
  assert.equal((await request(origin, '/api/workspace/projects', { cookie: ownerCookie })).status, 401);

  const loginResponse = await request(origin, '/api/workspace/login', {
    method: 'POST', body: { email: 'DESIGNER@example.com', password: PASSWORD }
  });
  assert.equal(loginResponse.status, 200);
  assert.deepEqual((await json(loginResponse)).user, registered.user);
  const badLogin = await request(origin, '/api/workspace/login', {
    method: 'POST', body: { email: 'designer@example.com', password: 'incorrect password' }
  });
  assert.equal(badLogin.status, 401);
});

test('share eligibility follows the current replay, including old links and later editor saves', async t => {
  const { origin, store } = await startApi(t);
  const registration = await request(origin, '/api/workspace/register', {
    method: 'POST', body: { email: 'live@example.test', password: PASSWORD }
  });
  const cookie = cookiePair(registration);
  const { user } = await json(registration);
  const route = `/api/workspace/projects/${PROJECT_ID}`;
  const share = () => request(origin, `${route}/share`, { method: 'POST', cookie, body: {} });
  const save = (document, expectedRevision) => request(origin, route, {
    method: 'PUT', cookie, body: { document, name: 'PRIVATE dashboard name', stage: 4, expectedRevision }
  });

  const draft = { schemaVersion: 2, stage: 4, unlocked: 4, pages: [{ name: 'PRIVATE forged page' }], journal: [start] };
  assert.equal((await save(draft, 0)).status, 200);
  assert.equal((await share()).status, 422);
  // Before this projection existed the store could issue a token for an unfinished project.
  const legacy = store.createShare(user.id, PROJECT_ID);
  const read = () => request(origin, `/api/workspace/share/${legacy.token}`);
  const missing = await request(origin, `/api/workspace/share/${'A'.repeat(43)}`);
  assert.equal(missing.status, 404);
  const missingBody = await json(missing);
  async function unavailable() {
    const response = await read();
    assert.equal(response.status, 404);
    assert.deepEqual(await json(response), missingBody);
  }
  await unavailable();

  const document = editorDocument();
  assert.equal((await save(document, 1)).status, 200);
  const first = (await json(await read())).project;
  assert.equal(first.revision, 2);
  assert.equal(first.stage, 4);
  assert.doesNotMatch(JSON.stringify(first), /PRIVATE/);
  const current = {
    ...document,
    journal: [...document.journal, { type: 'visit', stage: 1 },
      { type: 'editAsset', id: 'id-title', name: '渐变标题', props: { children: '展览更新', angle: 205 } }]
  };
  assert.equal((await save(current, 2)).status, 200);
  const second = (await json(await read())).project;
  assert.equal(second.revision, 3);
  const { state } = restore(JSON.stringify(second.document));
  const title = resolve(state, state.pages[0].slots[0]).component;
  assert.equal(title.props.children, '展览更新');
  assert.equal(title.props.angle, 205);
  assert.doesNotMatch(JSON.stringify(second), /PRIVATE|展览开幕/);

  const invalid = { schemaVersion: 2, journal: [...current.journal, { type: 'PRIVATE invalid command' }] };
  assert.equal((await save(invalid, 3)).status, 200);
  const denied = await share();
  assert.equal(denied.status, 422);
  assert.doesNotMatch(JSON.stringify(await json(denied)), /PRIVATE/);
  await unavailable();
  const privateRecord = (await json(await request(origin, route, { cookie }))).project;
  assert.deepEqual(privateRecord.document, invalid);
  assert.equal(privateRecord.revision, 4);

  const noPages = { ...document, journal: [...document.journal, { type: 'visit', stage: 3 }, { type: 'deletePage', pageId: 'id-PRIVATE-page' }] };
  assert.equal((await save(noPages, 4)).status, 200);
  assert.equal((await share()).status, 422);
  await unavailable();
});

test('rotated tokens and tokens at the expiry boundary return the anonymous 404', async t => {
  let now = Date.now();
  const { origin, store } = await startApi(t, { now: () => now });
  const owner = await store.register({ email: 'expiry@example.test', password: PASSWORD });
  store.saveProject(owner.user.id, { id: PROJECT_ID, expectedRevision: 0, name: start.name, stage: 2, document: editorDocument() });
  const share = () => request(origin, `/api/workspace/projects/${PROJECT_ID}/share`, {
    method: 'POST', cookie: `front_series_session=${owner.token}`, body: {}
  });
  const read = token => request(origin, `/api/workspace/share/${token}`);
  const first = await json(await share());
  const second = await json(await share());
  assert.notEqual(first.token, second.token);
  assert.equal((await read(first.token)).status, 404);
  const expiresAt = Date.parse(second.expiresAt);
  assert.ok(expiresAt > now);
  now = expiresAt - 1;
  assert.equal((await read(second.token)).status, 200);
  now = expiresAt;
  const expired = await read(second.token);
  assert.equal(expired.status, 404);
  assert.deepEqual(await json(expired), await json(await read(first.token)));
});

test('write requests enforce CSRF, same-origin, JSON, bounded bodies, and non-filesystem routing', async t => {
  const { origin } = await startApi(t, { maxBodyBytes: 256, cookieSecure: true });
  const registration = { email: 'security@example.com', password: PASSWORD };

  const missingHeader = await request(origin, '/api/workspace/register', {
    method: 'POST', body: registration, csrf: false, requestOrigin: origin
  });
  assert.equal(missingHeader.status, 403);
  const missingOrigin = await request(origin, '/api/workspace/register', {
    method: 'POST', body: registration, requestOrigin: null
  });
  assert.equal(missingOrigin.status, 403);
  const crossOrigin = await request(origin, '/api/workspace/register', {
    method: 'POST', body: registration, requestOrigin: 'https://attacker.example'
  });
  assert.equal(crossOrigin.status, 403);
  const crossSite = await request(origin, '/api/workspace/register', {
    method: 'POST', body: registration, headers: { 'Sec-Fetch-Site': 'cross-site' }
  });
  assert.equal(crossSite.status, 403);

  const wrongContentType = await request(origin, '/api/workspace/register', {
    method: 'POST', body: JSON.stringify(registration), headers: { 'Content-Type': 'text/plain' }
  });
  assert.equal(wrongContentType.status, 415);
  const malformed = await request(origin, '/api/workspace/register', { method: 'POST', body: '{not-json' });
  assert.equal(malformed.status, 400);
  const oversized = await request(origin, '/api/workspace/register', {
    method: 'POST', body: { ...registration, extra: 'x'.repeat(512) }
  });
  assert.equal(oversized.status, 413);

  const valid = await request(origin, '/api/workspace/register', { method: 'POST', body: registration });
  assert.equal(valid.status, 200);
  assert.match(valid.headers.get('set-cookie'), /Secure/);
  const cookie = cookiePair(valid);
  const duplicateCookie = await request(origin, '/api/workspace/session', { cookie: `${cookie}; ${cookie}` });
  assert.deepEqual(await json(duplicateCookie), { user: null });
  assert.match(duplicateCookie.headers.get('set-cookie'), /Max-Age=0/);

  assert.equal((await request(origin, '/api/workspace/projects/%2Fetc')).status, 400);
  assert.equal((await request(origin, '/api/workspace/files?path=C%3A%5C')).status, 404);
  assert.equal((await request(origin, '/api/workspace/share/not-a-valid-token')).status, 404);
  const methodNotAllowed = await request(origin, '/api/workspace/login', { method: 'OPTIONS' });
  assert.equal(methodNotAllowed.status, 405);
  assert.equal(methodNotAllowed.headers.get('allow'), 'POST');
});

test('chunked bodies over the limit are rejected and close the unread request connection', async t => {
  const { origin } = await startApi(t, { maxBodyBytes: 256 });
  const response = await new Promise((resolve, reject) => {
    let receivedResponse = false;
    const req = createHttpRequest(
      origin,
      {
        method: 'POST',
        path: '/api/workspace/register',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'Transfer-Encoding': 'chunked',
          Origin: origin,
          'x-front-series-request': '1'
        }
      },
      res => {
        receivedResponse = true;
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () =>
          resolve({
            status: res.statusCode,
            connection: res.headers.connection,
            body: Buffer.concat(chunks).toString('utf8')
          })
        );
        res.on('error', reject);
      }
    );
    req.on('error', error => {
      if (!receivedResponse) reject(error);
    });
    req.end(
      JSON.stringify({ email: 'security@example.com', password: PASSWORD, extra: 'x'.repeat(512) })
    );
  });

  assert.equal(response.status, 413);
  assert.equal(response.connection, 'close');
  assert.match(response.body, /请求体超过允许大小/);

  const retry = await request(origin, '/api/workspace/register', {
    method: 'POST',
    body: { email: 'security@example.com', password: PASSWORD }
  });
  assert.equal(retry.status, 200);
});

test('Vite proxy forwards only workspace API requests and preserves same-origin session headers', async t => {
  let received;
  const upstream = createHttpServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    received = {
      method: req.method,
      url: req.url,
      host: req.headers.host,
      origin: req.headers.origin,
      cookie: req.headers.cookie,
      csrf: req.headers['x-front-series-request'],
      forwardedProto: req.headers['x-forwarded-proto'],
      body: Buffer.concat(chunks).toString('utf8')
    };
    res.setHeader('Set-Cookie', 'upstream-session=opaque; Path=/; HttpOnly');
    res.writeHead(201, { 'Content-Type': 'application/json', Connection: 'keep-alive' });
    res.end(JSON.stringify({ ok: true }));
  });
  const upstreamOrigin = await listen(upstream);
  t.after(() => close(upstream));

  const plugin = workspaceService({ target: upstreamOrigin });
  assert.equal(plugin.apply, 'serve');
  const middleware = await attachPlugin(plugin);
  const proxy = proxyServerFor(middleware);
  const proxyOrigin = await listen(proxy);
  t.after(() => close(proxy));

  const response = await request(proxyOrigin, '/api/workspace/login?source=phone', {
    method: 'POST',
    body: { email: 'phone@example.com' },
    cookie: 'front_series_session=opaque',
    headers: { 'x-forwarded-proto': 'https' }
  });
  assert.equal(response.status, 201);
  assert.deepEqual(await json(response), { ok: true });
  assert.match(response.headers.get('set-cookie'), /upstream-session=opaque/);
  assert.deepEqual(received, {
    method: 'POST',
    url: '/api/workspace/login?source=phone',
    host: new URL(proxyOrigin).host,
    origin: proxyOrigin,
    cookie: 'front_series_session=opaque',
    csrf: '1',
    forwardedProto: 'http',
    body: JSON.stringify({ email: 'phone@example.com' })
  });

  const bypass = await request(proxyOrigin, '/not-workspace');
  assert.equal(bypass.status, 404);
  assert.equal(await bypass.text(), 'not proxied');
  assert.throws(() => workspaceService({ target: 'http://example.com' }), /本机/);
  assert.throws(() => workspaceService({ target: `${upstreamOrigin}/private` }), /本机/);
  assert.throws(() => workspaceService({ target: 'http://user:pass@127.0.0.1:8787' }), /本机/);
});

test('Vite plugin starts a private embedded service and returns JSON when its upstream is unavailable', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'react-bits-workspace-vite-'));
  const databasePath = path.join(directory, 'workspace.sqlite');
  let closeHook;
  t.after(async () => {
    if (closeHook) await closeHook();
    await rm(directory, { recursive: true, force: true });
  });

  const middleware = await attachPlugin(workspaceService({ databasePath }), { onClose: { get value() { return closeHook; }, set value(value) { closeHook = value; } } });
  assert.equal(typeof closeHook, 'function');
  const proxy = proxyServerFor(middleware);
  const proxyOrigin = await listen(proxy);
  t.after(() => close(proxy));
  const response = await request(proxyOrigin, '/api/workspace/info');
  assert.equal(response.status, 200);
  assert.deepEqual(await json(response), { shareOrigin: null });

  await close(proxy);
  await closeHook();
  closeHook = null;

  const reservation = createHttpServer();
  const unavailableOrigin = await listen(reservation);
  await close(reservation);
  const unavailableMiddleware = await attachPlugin(workspaceService({ target: unavailableOrigin }));
  const unavailableProxy = proxyServerFor(unavailableMiddleware);
  const unavailableProxyOrigin = await listen(unavailableProxy);
  t.after(() => close(unavailableProxy));
  const unavailableResponse = await request(unavailableProxyOrigin, '/api/workspace/info');
  assert.equal(unavailableResponse.status, 503);
  assert.equal(unavailableResponse.headers.get('content-type'), 'application/json; charset=utf-8');
  assert.match((await json(unavailableResponse)).error, /账号服务/);
});
