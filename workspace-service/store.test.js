import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { createWorkspaceStore, WorkspaceStoreError } from './store.js';

const PASSWORD = 'correct horse battery staple';
const PROJECT_ID = 'wb-123e4567-e89b-42d3-a456-426614174000';
const INITIAL_DOCUMENT = { schemaVersion: 1, project: { name: '作品集' }, pages: [] };

async function makeDatabase(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'react-bits-workspace-store-'));
  const filename = path.join(directory, 'workspace.sqlite');
  const stores = [];
  t.after(async () => {
    for (const store of stores.reverse()) store.close();
    await rm(directory, { recursive: true, force: true });
  });
  return {
    filename,
    open(options = {}) {
      const store = createWorkspaceStore({ filename, ...options });
      stores.push(store);
      return store;
    }
  };
}

async function makeAccount(store, email = 'designer@example.com', password = PASSWORD) {
  return store.register({ email, password });
}

async function expectStoreError(action, status, messagePattern) {
  await assert.rejects(Promise.resolve().then(action), error => {
    assert.ok(error instanceof WorkspaceStoreError);
    assert.equal(error.status, status);
    assert.equal(typeof error.message, 'string');
    assert.ok(error.message.length > 0);
    if (messagePattern) assert.match(error.message, messagePattern);
    return true;
  });
}

function projectInput(overrides = {}) {
  return {
    id: PROJECT_ID,
    name: '独立工作区',
    stage: 0,
    document: INITIAL_DOCUMENT,
    expectedRevision: 0,
    ...overrides
  };
}

test('register/login issue independently salted credentials and session tokens without persisting plaintext', async t => {
  const database = await makeDatabase(t);
  const { filename } = database;
  const store = database.open();

  const registered = await makeAccount(store, ' Designer@Example.com ');
  assert.deepEqual(registered.user, { id: registered.user.id, email: 'designer@example.com' });
  assert.match(registered.token, /^[A-Za-z0-9_-]{43}$/);
  assert.ok(registered.expiresAt > Date.now());
  assert.deepEqual(store.userForSession(registered.token), registered.user);
  assert.equal(store.userForSession('not-a-real-session'), null);

  const loggedIn = await store.login({ email: 'DESIGNER@example.com', password: PASSWORD });
  assert.deepEqual(loggedIn.user, registered.user);
  assert.notEqual(loggedIn.token, registered.token);
  const secondRegistered = await makeAccount(store, 'second@example.com');
  assert.deepEqual(store.userForSession(secondRegistered.token), secondRegistered.user);
  store.logout(registered.token);
  assert.equal(store.userForSession(registered.token), null);
  assert.deepEqual(store.userForSession(loggedIn.token), loggedIn.user);
  await expectStoreError(() => store.register({ email: 'designer@example.com', password: PASSWORD }), 409);
  await expectStoreError(() => store.login({ email: 'designer@example.com', password: 'incorrect password' }), 401);
  await expectStoreError(() => store.login({ email: 'missing@example.com', password: PASSWORD }), 401);
  await expectStoreError(() => store.register({ email: 'invalid', password: PASSWORD }), 400);
  await expectStoreError(() => store.register({ email: 'new@example.com', password: 'short' }), 400);

  const inspection = new DatabaseSync(filename);
  try {
    const credential = inspection
      .prepare('SELECT email, password_salt, password_hash FROM users WHERE id = ?')
      .get(registered.user.id);
    assert.equal(credential.email, registered.user.email);
    assert.notEqual(credential.password_salt, PASSWORD);
    assert.notEqual(credential.password_hash, PASSWORD);
    assert.notEqual(credential.password_salt, credential.password_hash);
    const salts = inspection.prepare('SELECT password_salt FROM users ORDER BY email').all();
    assert.equal(salts.length, 2);
    assert.notEqual(salts[0].password_salt, salts[1].password_salt);
    const persistedTokens = inspection.prepare('SELECT token_hash FROM sessions ORDER BY expires_at').all();
    assert.equal(persistedTokens.length, 2);
    assert.ok(
      persistedTokens.every(row => ![registered.token, loggedIn.token, secondRegistered.token].includes(row.token_hash))
    );
    assert.ok(persistedTokens.every(row => /^[a-f0-9]{64}$/.test(row.token_hash)));
    const persistedFile = await readFile(filename, 'utf8');
    assert.equal(persistedFile.includes(PASSWORD), false);
    assert.equal(persistedFile.includes(registered.token), false);
    assert.equal(persistedFile.includes(loggedIn.token), false);
    assert.equal(persistedFile.includes(secondRegistered.token), false);
  } finally {
    inspection.close();
  }
});

test('account-scoped projects support independent owners and atomic compare-and-swap across connections', async t => {
  const database = await makeDatabase(t);
  const firstStore = database.open();
  const secondStore = database.open();

  const first = await makeAccount(firstStore, 'first@example.com');
  const second = await makeAccount(secondStore, 'second@example.com');
  const original = firstStore.saveProject(first.user.id, projectInput());
  assert.deepEqual(original, {
    id: PROJECT_ID,
    name: '独立工作区',
    stage: 0,
    revision: 1,
    updatedAt: original.updatedAt,
    document: INITIAL_DOCUMENT
  });
  assert.deepEqual(secondStore.listProjects(second.user.id), []);
  await expectStoreError(() => secondStore.readProject(second.user.id, PROJECT_ID), 404);
  await expectStoreError(() => secondStore.saveProject(second.user.id, projectInput({ expectedRevision: 1 })), 404);
  await expectStoreError(() => secondStore.deleteProject(second.user.id, PROJECT_ID, 1), 404);

  const otherOwnersProject = secondStore.saveProject(second.user.id, projectInput({ name: '另一位作者的同号项目' }));
  assert.equal(otherOwnersProject.id, original.id);
  assert.notEqual(otherOwnersProject.name, original.name);
  assert.equal(firstStore.readProject(first.user.id, PROJECT_ID).name, original.name);

  const updates = await Promise.allSettled([
    Promise.resolve().then(() =>
      firstStore.saveProject(first.user.id, projectInput({ name: '第一个更新', expectedRevision: 1 }))
    ),
    Promise.resolve().then(() =>
      secondStore.saveProject(first.user.id, projectInput({ name: '竞争更新', expectedRevision: 1 }))
    )
  ]);
  assert.equal(updates.filter(result => result.status === 'fulfilled').length, 1);
  const conflict = updates.find(result => result.status === 'rejected');
  assert.ok(conflict.reason instanceof WorkspaceStoreError);
  assert.equal(conflict.reason.status, 409);
  const current = firstStore.readProject(first.user.id, PROJECT_ID);
  assert.equal(current.revision, 2);
  assert.equal(firstStore.listProjects(first.user.id)[0].revision, 2);

  await expectStoreError(
    () => firstStore.saveProject(first.user.id, projectInput({ name: '过期写入', expectedRevision: 1 })),
    409
  );
  await expectStoreError(() => firstStore.deleteProject(first.user.id, PROJECT_ID, 1), 409);
  assert.equal(firstStore.readProject(first.user.id, PROJECT_ID).revision, 2);
  assert.equal(firstStore.deleteProject(first.user.id, PROJECT_ID, 2), undefined);
  await expectStoreError(() => firstStore.readProject(first.user.id, PROJECT_ID), 404);
  assert.equal(firstStore.readProject(second.user.id, PROJECT_ID).name, '另一位作者的同号项目');
});

test('separate connections and reopening preserve accounts, sessions, projects, and share access', async t => {
  const database = await makeDatabase(t);
  const { filename } = database;
  const firstStore = database.open();
  const registered = await makeAccount(firstStore, 'persistent@example.com');
  const project = firstStore.saveProject(registered.user.id, projectInput());
  const share = firstStore.createShare(registered.user.id, PROJECT_ID);

  const concurrentStore = createWorkspaceStore({ filename });
  try {
    assert.deepEqual(concurrentStore.userForSession(registered.token), registered.user);
    assert.deepEqual(concurrentStore.readProject(registered.user.id, PROJECT_ID), project);
    assert.deepEqual(concurrentStore.readShared(share.token), project);
  } finally {
    concurrentStore.close();
  }
  firstStore.close();

  const reopenedStore = database.open();
  assert.deepEqual(reopenedStore.userForSession(registered.token), registered.user);
  assert.deepEqual(reopenedStore.readProject(registered.user.id, PROJECT_ID), project);
  assert.deepEqual(reopenedStore.readShared(share.token), project);
  const loggedInAgain = await reopenedStore.login({ email: registered.user.email, password: PASSWORD });
  assert.deepEqual(loggedInAgain.user, registered.user);
});

test('recreates the session expiry index and prunes only expired sessions on issuance', async t => {
  let currentTime = 1_800_000_000_000;
  const database = await makeDatabase(t);
  let store = database.open({ now: () => currentTime });
  const expired = await makeAccount(store, 'cleanup@example.com');

  currentTime += 1_000;
  const active = await makeAccount(store, 'active@example.com');

  store.close();
  const legacyConnection = new DatabaseSync(database.filename);
  try {
    legacyConnection.exec('DROP INDEX sessions_expiry_idx');
  } finally {
    legacyConnection.close();
  }

  // Reopening an existing database applies the additive index migration.
  store = database.open({ now: () => currentTime });
  currentTime = expired.expiresAt;
  const renewed = await store.login({ email: expired.user.email, password: PASSWORD });

  assert.equal(store.userForSession(expired.token), null);
  assert.deepEqual(store.userForSession(renewed.token), expired.user);
  assert.deepEqual(store.userForSession(active.token), active.user);

  const inspection = new DatabaseSync(database.filename);
  try {
    assert.equal(inspection.prepare('SELECT COUNT(*) AS count FROM sessions').get().count, 2);
    assert.ok(
      inspection.prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'sessions_expiry_idx'").get()
    );
  } finally {
    inspection.close();
  }
});

test('sessions and read-only share links expire, rotate, revoke, and remain account-isolated', async t => {
  let currentTime = 1_800_000_000_000;
  const database = await makeDatabase(t);
  const ownerStore = database.open({ now: () => currentTime });
  const otherStore = database.open({ now: () => currentTime });

  const owner = await makeAccount(ownerStore, 'owner@example.com');
  const other = await makeAccount(otherStore, 'other@example.com');
  const project = ownerStore.saveProject(owner.user.id, projectInput());
  const firstShare = ownerStore.createShare(owner.user.id, PROJECT_ID);
  assert.ok(firstShare.expiresAt > currentTime);
  assert.deepEqual(ownerStore.readShared(firstShare.token), project);
  await expectStoreError(() => otherStore.readShared('malformed-share-token'), 404);
  assert.equal(otherStore.userForSession(firstShare.token), null);
  await expectStoreError(() => otherStore.createShare(other.user.id, PROJECT_ID), 404);

  const rotatedShare = otherStore.createShare(owner.user.id, PROJECT_ID);
  assert.notEqual(rotatedShare.token, firstShare.token);
  assert.deepEqual(ownerStore.readShared(rotatedShare.token), project);
  await expectStoreError(() => ownerStore.readShared(firstShare.token), 404);
  assert.deepEqual(ownerStore.userForSession(owner.token), owner.user);
  ownerStore.logout(owner.token);
  assert.equal(otherStore.userForSession(owner.token), null);
  assert.deepEqual(otherStore.userForSession(other.token), other.user);

  ownerStore.revokeShare(owner.user.id, PROJECT_ID);
  await expectStoreError(() => otherStore.readShared(rotatedShare.token), 404);
  assert.deepEqual(otherStore.userForSession(other.token), other.user);

  const expiringShare = ownerStore.createShare(owner.user.id, PROJECT_ID);
  currentTime = Math.max(owner.expiresAt, other.expiresAt, expiringShare.expiresAt);
  assert.equal(ownerStore.userForSession(other.token), null);
  await expectStoreError(() => otherStore.readShared(expiringShare.token), 404);
  await expectStoreError(() => ownerStore.readShared('malformed-share-token'), 404);
});

test('invalid project inputs and post-close calls fail with actionable HTTP-friendly errors', async t => {
  const store = createWorkspaceStore({ filename: ':memory:' });
  t.after(() => store.close());
  const user = await makeAccount(store);

  await expectStoreError(() => store.saveProject(user.user.id, projectInput({ expectedRevision: -1 })), 400);
  await expectStoreError(() => store.saveProject(user.user.id, projectInput({ stage: 5 })), 400);
  await expectStoreError(() => store.saveProject(user.user.id, projectInput({ name: '  ' })), 400);
  await expectStoreError(() => store.saveProject(user.user.id, projectInput({ document: null })), 400);
  await expectStoreError(() => store.saveProject(user.user.id, projectInput({ document: { broken: 1n } })), 400);
  await expectStoreError(() => store.deleteProject(user.user.id, PROJECT_ID, 0), 400);

  store.close();
  store.close();
  assert.throws(
    () => store.listProjects(user.user.id),
    error => error.status === 503 && error.message.length > 0
  );
});
