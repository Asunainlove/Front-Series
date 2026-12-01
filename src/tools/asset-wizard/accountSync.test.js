/* eslint-env node */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createWorkspaceServer } from '../../../workspace-service/server.js';
import { createWorkspaceStore } from '../../../workspace-service/store.js';
import { createStudioExample } from './studioExample.js';
import { expandJournalDocument } from './documentCodec.js';
import {
  authenticate,
  createProjectShare,
  createRevisionBook,
  endSession,
  getProject,
  getSharedProject,
  listProjects,
  revokeProjectShare,
  saveProject,
  syncProjectDocument
} from './account/api.js';

const id = 'wb-editor-test';
const design = name => ({
  schemaVersion: 2,
  journal: [{ type: 'start', name, projectType: '作品集' }],
  name,
  stage: 1
});
const credentials = ['owner@example.test', 'test-workspace-password'];

// Node's fetch has no browser cookie jar or relative URL base. Everything else,
// including the CAS in SQLite and the HTTP client's error mapping, is real.
async function startApi(t) {
  const store = createWorkspaceStore({ filename: ':memory:' });
  const server = createWorkspaceServer({ store });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  t.after(
    () =>
      new Promise(resolve =>
        server.close(() => {
          store.close();
          resolve();
        })
      )
  );
  const origin = `http://127.0.0.1:${server.address().port}`;
  const fetchHttp = globalThis.fetch;
  const methods = [];
  let cookie;
  t.mock.method(globalThis, 'fetch', async (path, options) => {
    methods.push(options.method);
    const headers = { ...options.headers, Origin: origin, ...(cookie ? { Cookie: cookie } : {}) };
    const response = await fetchHttp(origin + path, { ...options, headers });
    const nextCookie = response.headers.get('set-cookie');
    if (nextCookie) cookie = nextCookie.split(';', 1)[0];
    return response;
  });
  const owner = await authenticate('register', ...credentials);
  return { store, owner, methods };
}

function testStorage(t) {
  function makeStorage() {
    const values = new Map();
    return { values, getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  }
  const shared = makeStorage();
  const firstTab = makeStorage();
  for (const [key, value] of Object.entries({ localStorage: shared, sessionStorage: firstTab })) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    });
  }
  return { shared, firstTab, makeStorage };
}

test('reload pins the acknowledged editing base per user and project, even after a sibling tab saves', t => {
  const { shared, firstTab, makeStorage } = testStorage(t);
  const tabA = createRevisionBook('owner');
  tabA.acknowledge(id, 1);
  globalThis.sessionStorage = makeStorage();
  const tabB = createRevisionBook('owner');
  assert.equal(tabB.get(id), 1);
  tabB.acknowledge(id, 2);
  assert.equal(tabA.get(id), 1);
  globalThis.sessionStorage = firstTab;
  assert.equal(createRevisionBook('owner').get(id), 1);
  assert.equal(createRevisionBook('other owner').get(id), null);
  assert.equal(createRevisionBook('owner').get('other-project'), null);
  assert.deepEqual([...shared.values.values()], ['2']);
});

test('seeing a list revision never binds an unknown draft; only the exact JSON document can be adopted without opening', async t => {
  const { owner, methods } = await startApi(t);
  testStorage(t);
  const book = createRevisionBook(owner.id);
  const initial = design('云端');
  await saveProject(id, initial, 0);
  assert.equal((await listProjects())[0].revision, 1);
  methods.length = 0;
  for (const different of [design('本地'), { ...initial, extra: true }, { ...initial, journal: [] }]) {
    await assert.rejects(syncProjectDocument(id, different, book.get(id)), { status: 409, message: /先打开/ });
  }
  assert.equal(book.get(id), null);
  const reordered = Object.fromEntries(Object.entries(initial).reverse());
  const identical = await syncProjectDocument(id, reordered, book.get(id));
  assert.equal(identical.revision, 1);
  assert.deepEqual(methods, ['GET', 'GET', 'GET', 'GET']);
  book.acknowledge(id, identical.revision);
  const edited = await syncProjectDocument(id, design('本地编辑'), book.get(id));
  assert.equal(edited.revision, 2);
  assert.deepEqual(edited.document, design('本地编辑'));
});

test('an old draft after reload and an intervening writer both preserve the winning cloud revision', async t => {
  const { store, owner, methods } = await startApi(t);
  testStorage(t);
  const first = await syncProjectDocument(id, design('创建'), null);
  createRevisionBook(owner.id).acknowledge(id, first.revision);
  const writeElsewhere = (document, revision) =>
    store.saveProject(owner.id, {
      id,
      document,
      name: document.name,
      stage: document.stage,
      expectedRevision: revision
    });
  writeElsewhere(design('设备二'), 1);
  const base = createRevisionBook(owner.id).get(id);
  assert.equal((await listProjects())[0].revision, 2);
  methods.length = 0;
  await assert.rejects(syncProjectDocument(id, design('旧草稿'), base), { status: 409 });
  assert.deepEqual(methods, ['GET']);
  const opened = await getProject(id);
  const read = store.readProject;
  t.mock.method(
    store,
    'readProject',
    (ownerId, projectId) => {
      const snapshot = read(ownerId, projectId);
      writeElsewhere(design('并发写入'), opened.revision);
      return snapshot;
    },
    { times: 1 }
  );
  methods.length = 0;
  await assert.rejects(syncProjectDocument(id, design('竞争更新'), opened.revision), { status: 409 });
  assert.deepEqual(methods, ['GET', 'PUT']);
  assert.equal(store.readProject(owner.id, id).name, '并发写入');
});

test('an invalidated session cannot turn a late successful GET into a write', async t => {
  const controller = new AbortController();
  const methods = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    methods.push(options.method);
    controller.abort(); // Even a transport that returns data after abort must be ignored.
    return Response.json({
      project: { id, name: '云端', stage: 1, revision: 1, updatedAt: 1, document: design('云端') }
    });
  });
  await assert.rejects(syncProjectDocument(id, design('旧账号'), 1, controller.signal), { name: 'AbortError' });
  assert.deepEqual(methods, ['GET']);
});

test('anonymous share reads omit same-origin session cookies', async t => {
  let requestOptions;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    requestOptions = options;
    return Response.json({
      project: {
        id,
        name: '共享预览',
        stage: 4,
        revision: 1,
        updatedAt: 1,
        document: { schemaVersion: 2, journal: [] }
      }
    });
  });
  await getSharedProject('A'.repeat(43));
  assert.equal(requestOptions.credentials, 'omit');
});

test('authentication errors are specific and share revocation only needs the project ID after a fresh login', async t => {
  await startApi(t);
  await assert.rejects(authenticate('register', ...credentials), { status: 409, message: /邮箱已注册/ });
  const { state, journal } = createStudioExample();
  await saveProject(
    id,
    { schemaVersion: state.schemaVersion, journal, name: state.project.name, stage: state.stage },
    0
  );
  const { token } = await createProjectShare(id);
  await endSession();
  assert.equal((await getSharedProject(token)).name, state.project.name);
  await assert.rejects(authenticate('login', credentials[0], 'wrong'), { status: 401, message: /邮箱或密码/ });
  await assert.rejects(getProject(id), { status: 401, message: /登录状态/ });
  await authenticate('login', ...credentials);
  const [project] = await listProjects();
  await revokeProjectShare(project.id);
  await assert.rejects(getSharedProject(token), { status: 404 });
});

test('the workspace service round-trips compressed edit history beyond the plain request threshold', async t => {
  const { methods } = await startApi(t);

  const journal = [
    { type: 'start', name: '容量同步', projectType: '作品集' },
    { type: 'saveAsset', id: 'id-title', name: '标题', sourceId: 'local/heading', value: '初稿' }
  ];
  for (let index = 0; index < 12_001; index++) {
    journal.push({
      type: 'editAsset',
      id: 'id-title',
      name: `标题 ${index} ${'x'.repeat(380)}`,
      props: { text: `编辑 ${index}` },
      value: `编辑 ${index}`
    });
  }
  const document = { schemaVersion: 2, journal, name: '容量同步', stage: 1 };

  const saved = await saveProject(id, document, 0);
  const beforeNoopSync = methods.length;
  const synced = await syncProjectDocument(id, document, saved.revision);
  const reloaded = await getProject(id);
  assert.equal(synced.revision, saved.revision);
  assert.deepEqual(methods.slice(beforeNoopSync), ['GET', 'GET']);
  assert.ok(saved.document.journalArchive);
  assert.equal(saved.document.journalArchive.entryCount, journal.length);
  assert.deepEqual(expandJournalDocument(reloaded.document), document);
});
