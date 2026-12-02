import { Buffer } from 'node:buffer';
import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const PASSWORD_SALT_BYTES = 16;
const PASSWORD_HASH_BYTES = 64;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SHARE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SCRYPT_OPTIONS = { N: 16_384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const DUMMY_SALT = randomBytes(PASSWORD_SALT_BYTES);
const DUMMY_HASH = scrypt(randomBytes(32), DUMMY_SALT, PASSWORD_HASH_BYTES, SCRYPT_OPTIONS);

/** An expected workspace failure with an HTTP-friendly status and Chinese message. */
export class WorkspaceStoreError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'WorkspaceStoreError';
    this.status = status;
  }
}

function fail(status, message) {
  return new WorkspaceStoreError(status, message);
}

function normalizeEmail(value) {
  if (typeof value !== 'string') throw fail(400, '请输入有效的电子邮箱地址。');
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw fail(400, '请输入有效的电子邮箱地址。');
  }
  return email;
}

function validatePassword(value, { registering = false } = {}) {
  if (typeof value !== 'string' || Buffer.byteLength(value, 'utf8') > 1024 || (registering && value.length < 8)) {
    throw fail(400, registering ? '密码至少需要 8 个字符，且不能超过 1024 字节。' : '请输入有效的密码。');
  }
  return value;
}

function validateOwnerAndProjectId(userId, id) {
  if (typeof userId !== 'string' || userId.length === 0 || userId.length > 128) {
    throw fail(400, '账号标识无效。');
  }
  if (typeof id !== 'string' || id.length === 0 || id.length > 128) {
    throw fail(400, '项目标识无效。');
  }
}

function tokenDigest(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 256) return null;
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

function requireRevision(value, { allowZero = false } = {}) {
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1)) {
    throw fail(400, allowZero ? '项目版本号无效。' : '请提供有效的项目版本号。');
  }
  return value;
}

function readRecord(row) {
  return {
    id: row.id,
    name: row.name,
    stage: row.stage,
    revision: row.revision,
    updatedAt: row.updated_at,
    document: JSON.parse(row.document_json)
  };
}

function isUniqueConstraint(error) {
  return error?.code === 'ERR_SQLITE_ERROR' && (error.errcode & 0xff) === 19;
}

/**
 * Open a persistent, account-scoped SQLite workspace store. The caller owns
 * directory creation and supplies either a SQLite filename or ':memory:'.
 * @param {{ filename: string, now?: () => number }} options
 */
export function createWorkspaceStore({ filename, now = Date.now } = {}) {
  if (typeof filename !== 'string' || filename.length === 0) {
    throw fail(400, '请提供有效的数据库文件路径。');
  }
  if (typeof now !== 'function') throw fail(400, '时间来源必须是函数。');

  const db = new DatabaseSync(filename, { timeout: 5000 });
  let closed = false;

  try {
    db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE BINARY,
        password_salt TEXT NOT NULL,
        password_hash TEXT NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id);
      CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);
      CREATE TABLE IF NOT EXISTS projects (
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        id TEXT NOT NULL,
        name TEXT NOT NULL,
        stage INTEGER NOT NULL CHECK (stage BETWEEN 0 AND 4),
        revision INTEGER NOT NULL CHECK (revision >= 1),
        updated_at INTEGER NOT NULL,
        document_json TEXT NOT NULL CHECK (json_valid(document_json)),
        PRIMARY KEY (user_id, id)
      ) STRICT;
      CREATE INDEX IF NOT EXISTS projects_user_updated_idx ON projects(user_id, updated_at DESC);
      CREATE TABLE IF NOT EXISTS shares (
        user_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at INTEGER NOT NULL,
        PRIMARY KEY (user_id, project_id),
        FOREIGN KEY (user_id, project_id) REFERENCES projects(user_id, id) ON DELETE CASCADE
      ) STRICT;
      CREATE INDEX IF NOT EXISTS shares_expiry_idx ON shares(expires_at);
    `);
  } catch (error) {
    if (db.isOpen) db.close();
    throw error;
  }

  function assertOpen() {
    if (closed || !db.isOpen) throw fail(503, '项目仓储已关闭，请重新启动服务。');
  }

  function timestamp() {
    const value = now();
    if (!Number.isSafeInteger(value) || value < 0) throw fail(500, '系统时间无效，暂时无法保存数据。');
    return value;
  }

  function transaction(callback) {
    assertOpen();
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = callback();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
  }

  function getOwnedProjectRow(userId, id) {
    return db
      .prepare(
        `
      SELECT id, name, stage, revision, updated_at, document_json
      FROM projects
      WHERE user_id = ? AND id = ?
    `
      )
      .get(userId, id);
  }

  function issueSession(user) {
    const issuedAt = timestamp();
    // Session issuance is already serialized by the surrounding transaction.
    // Prune stale rows here so long-lived accounts do not grow the table
    // indefinitely, while keeping read-only session checks free of writes.
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(issuedAt);
    const expiresAt = issuedAt + SESSION_TTL_MS;
    if (!Number.isSafeInteger(expiresAt)) throw fail(500, '登录会话期限无效。');
    const token = randomBytes(32).toString('base64url');
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(
      createHash('sha256').update(token).digest('hex'),
      user.id,
      expiresAt
    );
    return { user, token, expiresAt };
  }

  async function register({ email: inputEmail, password: inputPassword } = {}) {
    assertOpen();
    const email = normalizeEmail(inputEmail);
    const password = validatePassword(inputPassword, { registering: true });
    const salt = randomBytes(PASSWORD_SALT_BYTES);
    const passwordHash = await scrypt(password, salt, PASSWORD_HASH_BYTES, SCRYPT_OPTIONS);
    assertOpen();
    const user = { id: randomBytes(16).toString('hex'), email };

    try {
      return transaction(() => {
        db.prepare('INSERT INTO users (id, email, password_salt, password_hash) VALUES (?, ?, ?, ?)').run(
          user.id,
          email,
          salt.toString('hex'),
          passwordHash.toString('hex')
        );
        return issueSession(user);
      });
    } catch (error) {
      if (isUniqueConstraint(error)) throw fail(409, '该电子邮箱已注册，请直接登录。');
      throw error;
    }
  }

  async function login({ email: inputEmail, password: inputPassword } = {}) {
    assertOpen();
    const email = normalizeEmail(inputEmail);
    const password = validatePassword(inputPassword);
    const userRow = db.prepare('SELECT id, email, password_salt, password_hash FROM users WHERE email = ?').get(email);
    const salt = userRow ? Buffer.from(userRow.password_salt, 'hex') : DUMMY_SALT;
    const actualHash = await scrypt(password, salt, PASSWORD_HASH_BYTES, SCRYPT_OPTIONS);
    const expectedHash = userRow ? Buffer.from(userRow.password_hash, 'hex') : await DUMMY_HASH;
    const matches = timingSafeEqual(actualHash, expectedHash);
    assertOpen();
    if (!userRow || !matches) throw fail(401, '邮箱或密码不正确。');
    const user = { id: userRow.id, email: userRow.email };
    return transaction(() => issueSession(user));
  }

  function userForSession(token) {
    assertOpen();
    const digest = tokenDigest(token);
    if (!digest) return null;
    const row = db
      .prepare(
        `
      SELECT users.id, users.email
      FROM sessions
      JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ? AND sessions.expires_at > ?
    `
      )
      .get(digest, timestamp());
    return row ? { id: row.id, email: row.email } : null;
  }

  function logout(token) {
    assertOpen();
    const digest = tokenDigest(token);
    if (digest) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(digest);
  }

  function listProjects(userId) {
    assertOpen();
    if (typeof userId !== 'string' || userId.length === 0 || userId.length > 128) {
      throw fail(400, '账号标识无效。');
    }
    return db
      .prepare(
        `
      SELECT id, name, stage, revision, updated_at AS updatedAt
      FROM projects WHERE user_id = ?
      ORDER BY updated_at DESC, id ASC
    `
      )
      .all(userId)
      .map(row => ({ ...row }));
  }

  function readProject(userId, id) {
    assertOpen();
    validateOwnerAndProjectId(userId, id);
    const row = getOwnedProjectRow(userId, id);
    if (!row) throw fail(404, '未找到此项目。');
    return readRecord(row);
  }

  function saveProject(userId, { id, name, stage, document, expectedRevision } = {}) {
    assertOpen();
    validateOwnerAndProjectId(userId, id);
    const revision = requireRevision(expectedRevision, { allowZero: true });
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) {
      throw fail(400, '请输入项目名称（不超过 120 个字符）。');
    }
    if (!Number.isSafeInteger(stage) || stage < 0 || stage > 4) {
      throw fail(400, '项目阶段必须是 0 到 4 之间的整数。');
    }
    if (document === null || typeof document !== 'object' || Array.isArray(document)) {
      throw fail(400, '项目文档必须是 JSON 对象。');
    }
    let documentJson;
    try {
      documentJson = JSON.stringify(document);
    } catch {
      throw fail(400, '项目文档必须是有效的 JSON 对象。');
    }
    if (typeof documentJson !== 'string') throw fail(400, '项目文档必须是有效的 JSON 对象。');

    return transaction(() => {
      const existing = getOwnedProjectRow(userId, id);
      if (!existing && revision !== 0) {
        const belongsToAnotherUser = db
          .prepare('SELECT 1 FROM projects WHERE id = ? AND user_id <> ? LIMIT 1')
          .get(id, userId);
        if (belongsToAnotherUser) throw fail(404, '未找到此项目。');
        throw fail(409, '项目版本已变化，请刷新列表后重试。');
      }
      if (existing && revision !== existing.revision) throw fail(409, '项目版本已变化，请刷新后重试。');
      const updatedAt = timestamp();

      if (!existing) {
        db.prepare(
          `
          INSERT INTO projects (user_id, id, name, stage, revision, updated_at, document_json)
          VALUES (?, ?, ?, ?, 1, ?, ?)
        `
        ).run(userId, id, name.trim(), stage, updatedAt, documentJson);
      } else {
        const result = db
          .prepare(
            `
          UPDATE projects
          SET name = ?, stage = ?, revision = revision + 1, updated_at = ?, document_json = ?
          WHERE user_id = ? AND id = ? AND revision = ?
        `
          )
          .run(name.trim(), stage, updatedAt, documentJson, userId, id, revision);
        if (result.changes !== 1) throw fail(409, '项目版本已变化，请刷新后重试。');
      }

      return readRecord(getOwnedProjectRow(userId, id));
    });
  }

  function deleteProject(userId, id, expectedRevision) {
    assertOpen();
    validateOwnerAndProjectId(userId, id);
    const revision = requireRevision(expectedRevision);
    return transaction(() => {
      const existing = getOwnedProjectRow(userId, id);
      if (!existing) throw fail(404, '未找到此项目。');
      if (existing.revision !== revision) throw fail(409, '项目版本已变化，请刷新后重试。');
      const result = db
        .prepare('DELETE FROM projects WHERE user_id = ? AND id = ? AND revision = ?')
        .run(userId, id, revision);
      if (result.changes !== 1) throw fail(409, '项目版本已变化，请刷新后重试。');
    });
  }

  function createShare(userId, id) {
    assertOpen();
    validateOwnerAndProjectId(userId, id);
    return transaction(() => {
      if (!getOwnedProjectRow(userId, id)) throw fail(404, '未找到此项目。');
      const expiresAt = timestamp() + SHARE_TTL_MS;
      if (!Number.isSafeInteger(expiresAt)) throw fail(500, '分享链接期限无效。');
      const token = randomBytes(32).toString('base64url');
      const tokenHash = createHash('sha256').update(token).digest('hex');
      db.prepare(
        `
        INSERT INTO shares (user_id, project_id, token_hash, expires_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT (user_id, project_id)
        DO UPDATE SET token_hash = excluded.token_hash, expires_at = excluded.expires_at
      `
      ).run(userId, id, tokenHash, expiresAt);
      return { token, expiresAt };
    });
  }

  function revokeShare(userId, id) {
    assertOpen();
    validateOwnerAndProjectId(userId, id);
    return transaction(() => {
      if (!getOwnedProjectRow(userId, id)) throw fail(404, '未找到此项目。');
      db.prepare('DELETE FROM shares WHERE user_id = ? AND project_id = ?').run(userId, id);
    });
  }

  function readShared(token) {
    assertOpen();
    const digest = tokenDigest(token);
    if (!digest) throw fail(404, '未找到此分享内容。');
    const row = db
      .prepare(
        `
      SELECT projects.id, projects.name, projects.stage, projects.revision,
             projects.updated_at, projects.document_json
      FROM shares
      JOIN projects
        ON projects.user_id = shares.user_id AND projects.id = shares.project_id
      WHERE shares.token_hash = ? AND shares.expires_at > ?
    `
      )
      .get(digest, timestamp());
    if (!row) throw fail(404, '未找到此分享内容。');
    return readRecord(row);
  }

  function close() {
    if (closed) return;
    closed = true;
    if (db.isOpen) db.close();
  }

  return {
    register,
    login,
    userForSession,
    logout,
    listProjects,
    readProject,
    saveProject,
    deleteProject,
    createShare,
    revokeShare,
    readShared,
    close
  };
}
