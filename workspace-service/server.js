import { Buffer } from 'node:buffer';
import { createServer } from 'node:http';
import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { createWorkspaceStore, WorkspaceStoreError } from './store.js';

export const DEFAULT_WORKSPACE_PORT = 8787;
export const DEFAULT_MAX_REQUEST_BYTES = 4 * 1024 * 1024;
export const MAX_REQUEST_BYTES = 16 * 1024 * 1024;
const API_PREFIX = '/api/workspace';
const SESSION_COOKIE = 'front_series_session';
const DEFAULT_DATABASE_PATH = path.join(os.homedir(), '.front-series', 'workspace.sqlite');
// Load via Node at share time so Vite's config bundler doesn't traverse the editor's lazy JSX renderers.
const shareProjectionModule = new URL('./sharedDocument.js', import.meta.url);

class HttpError extends Error {
  constructor(status, message, headers = {}) {
    super(message);
    this.status = status;
    this.headers = headers;
  }
}

function parsePort(value, { allowZero = false } = {}) {
  const port = Number(value);
  if (!Number.isInteger(port) || port < (allowZero ? 0 : 1) || port > 65535) {
    throw new TypeError('工作区服务端口必须是有效端口号。');
  }
  return port;
}

function parseBoolean(value, fallback, label) {
  if (value === undefined || value === '') return fallback;
  if (value === '1' || value === 'true') return true;
  if (value === '0' || value === 'false') return false;
  throw new TypeError(`${label} 必须设置为 true 或 false。`);
}

export function normalizeShareOrigin(value) {
  if (value == null || String(value).trim() === '') return null;
  let origin;
  try {
    origin = new URL(String(value).trim());
  } catch {
    throw new TypeError('分享网站地址必须是有效的 HTTP(S) origin。');
  }
  if (
    !['http:', 'https:'].includes(origin.protocol) ||
    !origin.hostname ||
    origin.username ||
    origin.password ||
    origin.pathname !== '/' ||
    origin.search ||
    origin.hash
  ) {
    throw new TypeError('分享网站地址必须是没有路径或凭据的 HTTP(S) origin。');
  }
  return origin.origin;
}

export function parseWorkspaceServiceConfig(args = [], env = process.env) {
  let lan = false;
  let help = false;
  for (const argument of args) {
    if (argument === '--lan') lan = true;
    else if (argument === '--help' || argument === '-h') help = true;
    else throw new TypeError('仅支持 --lan 和 --help 参数。');
  }

  const port = parsePort(env.WORKSPACE_PORT ?? DEFAULT_WORKSPACE_PORT);
  const rawDatabasePath = env.WORKSPACE_DB_PATH?.trim();
  const databasePath = rawDatabasePath ? path.resolve(rawDatabasePath) : DEFAULT_DATABASE_PATH;
  const maxBodyBytes = Number(env.WORKSPACE_MAX_BODY_BYTES ?? DEFAULT_MAX_REQUEST_BYTES);
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 1 || maxBodyBytes > MAX_REQUEST_BYTES) {
    throw new TypeError(`WORKSPACE_MAX_BODY_BYTES 必须在 1 到 ${MAX_REQUEST_BYTES} 字节之间。`);
  }

  return {
    host: lan ? '0.0.0.0' : '127.0.0.1',
    lan,
    port,
    databasePath,
    shareOrigin: normalizeShareOrigin(env.WORKSPACE_SHARE_ORIGIN),
    cookieSecure: parseBoolean(env.WORKSPACE_COOKIE_SECURE, false, 'WORKSPACE_COOKIE_SECURE'),
    trustProxy: parseBoolean(env.WORKSPACE_TRUST_PROXY, false, 'WORKSPACE_TRUST_PROXY'),
    maxBodyBytes,
    help
  };
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
}

function requestHasBody(req) {
  return (req.headers['content-length'] != null && req.headers['content-length'] !== '0') || Boolean(req.headers['transfer-encoding']);
}

function protocolForRequest(req, trustProxy) {
  if (trustProxy) {
    const forwarded = req.headers['x-forwarded-proto'];
    if (typeof forwarded === 'string' && (forwarded === 'http' || forwarded === 'https')) return `${forwarded}:`;
  }
  return req.socket.encrypted ? 'https:' : 'http:';
}

function isSameOriginWrite(req, trustProxy) {
  if (req.headers['x-front-series-request'] !== '1') return false;
  const fetchSite = req.headers['sec-fetch-site'];
  if (fetchSite !== undefined && fetchSite !== 'same-origin' && fetchSite !== 'none') return false;

  const originHeader = req.headers.origin;
  if (typeof originHeader !== 'string' || !req.headers.host) return false;

  try {
    const origin = new URL(originHeader);
    const expected = new URL(`${protocolForRequest(req, trustProxy)}//${req.headers.host}`);
    return (
      ['http:', 'https:'].includes(origin.protocol) &&
      !origin.username &&
      !origin.password &&
      origin.pathname === '/' &&
      !origin.search &&
      !origin.hash &&
      origin.origin === expected.origin &&
      originHeader === origin.origin
    );
  } catch {
    return false;
  }
}

function readSessionToken(req) {
  const rawCookie = req.headers.cookie;
  if (typeof rawCookie !== 'string') return null;
  let token = null;
  let found = false;
  for (const entry of rawCookie.split(';')) {
    const separator = entry.indexOf('=');
    if (separator < 0 || entry.slice(0, separator).trim() !== SESSION_COOKIE) continue;
    if (found) return null;
    found = true;
    token = entry.slice(separator + 1).trim();
  }
  return token && /^[A-Za-z0-9_-]{20,256}$/.test(token) ? token : null;
}

function sessionCookie(token, expiresAt, req, { cookieSecure, trustProxy }) {
  const maxAge = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
  const parts = [`${SESSION_COOKIE}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAge}`];
  if (cookieSecure || protocolForRequest(req, trustProxy) === 'https:') parts.push('Secure');
  return parts.join('; ');
}

function clearSessionCookie(req, { cookieSecure, trustProxy }) {
  const parts = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Strict', 'Max-Age=0', 'Expires=Thu, 01 Jan 1970 00:00:00 GMT'];
  if (cookieSecure || protocolForRequest(req, trustProxy) === 'https:') parts.push('Secure');
  return parts.join('; ');
}

function securityHeaders(res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
}

function sendJson(res, status, payload, extraHeaders = {}, afterFlush) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders
  });
  res.end(body, afterFlush);
}

function sendNoContent(res, extraHeaders = {}) {
  res.writeHead(204, { ...extraHeaders });
  res.end();
}

function parseRoute(pathname) {
  if (pathname !== API_PREFIX && !pathname.startsWith(`${API_PREFIX}/`)) return null;
  if (pathname === API_PREFIX) return { kind: 'root', methods: [] };
  const rawSegments = pathname.slice(API_PREFIX.length + 1).split('/');
  if (rawSegments.some(segment => segment.length === 0)) return { kind: 'invalid', methods: [] };
  let segments;
  try {
    segments = rawSegments.map(segment => decodeURIComponent(segment));
  } catch {
    return { kind: 'invalid', methods: [] };
  }

  if (segments.length === 1 && segments[0] === 'info') return { kind: 'info', methods: ['GET'] };
  if (segments.length === 1 && segments[0] === 'session') return { kind: 'session', methods: ['GET'] };
  if (segments.length === 1 && segments[0] === 'register') return { kind: 'register', methods: ['POST'] };
  if (segments.length === 1 && segments[0] === 'login') return { kind: 'login', methods: ['POST'] };
  if (segments.length === 1 && segments[0] === 'logout') return { kind: 'logout', methods: ['POST'] };
  if (segments.length === 1 && segments[0] === 'projects') return { kind: 'projects', methods: ['GET', 'POST'] };
  if (segments.length === 2 && segments[0] === 'share') return { kind: 'shared-project', token: segments[1], methods: ['GET'] };

  if (segments[0] === 'projects' && segments.length >= 2) {
    const id = segments[1];
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(id)) return { kind: 'invalid', methods: [] };
    if (segments.length === 2) return { kind: 'project', id, methods: ['GET', 'PUT', 'DELETE'] };
    if (segments.length === 3 && segments[2] === 'share') {
      return { kind: 'project-share', id, methods: ['POST', 'DELETE'] };
    }
  }
  return { kind: 'not-found', methods: [] };
}

async function readJsonBody(req, maxBytes) {
  const contentType = req.headers['content-type'];
  if (typeof contentType !== 'string' || !/^application\/json(?:\s*;\s*charset=utf-8)?\s*$/i.test(contentType)) {
    throw new HttpError(415, '请求必须使用 application/json。');
  }
  if (req.headers['content-encoding'] && req.headers['content-encoding'] !== 'identity') {
    throw new HttpError(415, '不支持压缩的 JSON 请求体。');
  }
  const declaredLength = req.headers['content-length'];
  if (declaredLength !== undefined) {
    const length = Number(declaredLength);
    if (!Number.isSafeInteger(length) || length < 0) throw new HttpError(400, '请求长度无效。');
    if (length > maxBytes) throw new HttpError(413, '请求体超过允许大小。');
  }

  const chunks = [];
  let total = 0;
  await new Promise((resolve, reject) => {
    const onData = chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        req.pause();
        cleanup();
        reject(new HttpError(413, '请求体超过允许大小。'));
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = () => {
      cleanup();
      resolve();
    };
    const onError = error => {
      cleanup();
      reject(error);
    };
    const onAborted = () => {
      cleanup();
      reject(new HttpError(400, '请求未完整接收。'));
    };
    function cleanup() {
      req.off('data', onData);
      req.off('end', onEnd);
      req.off('error', onError);
      req.off('aborted', onAborted);
    }
    req.on('data', onData);
    req.once('end', onEnd);
    req.once('error', onError);
    req.once('aborted', onAborted);
  });

  if (total === 0) throw new HttpError(400, '请求体必须是 JSON 对象。');
  let value;
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, total));
    value = JSON.parse(text);
  } catch {
    throw new HttpError(400, '请求体不是有效的 UTF-8 JSON。');
  }
  if (!isPlainObject(value)) throw new HttpError(400, '请求体必须是 JSON 对象。');
  return value;
}

function requiredUser(req, res, store, options) {
  const token = readSessionToken(req);
  const user = token ? store.userForSession(token) : null;
  if (user) return user;
  if (req.headers.cookie) res.setHeader('Set-Cookie', clearSessionCookie(req, options));
  throw new HttpError(401, '请先登录后再访问工作区。');
}

function projectMetadata(body, existing) {
  const documentProject = isPlainObject(body.document?.project) ? body.document.project : null;
  const name = body.name ?? body.document?.name ?? documentProject?.name ?? existing?.name;
  const stage = body.stage ?? body.document?.stage ?? existing?.stage ?? 0;
  return { name, stage };
}

function validateRevision(value, { allowZero = false } = {}) {
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1)) {
    throw new HttpError(400, allowZero ? '项目版本号无效。' : '请提供有效的项目版本号。');
  }
}

function isLoopbackAddress(address) {
  return address === '::1' || address === '127.0.0.1' || address === '::ffff:127.0.0.1';
}

export function isLanRequestAllowed(lan, remoteAddress, routeKind) {
  return !lan || isLoopbackAddress(remoteAddress) || routeKind === 'info' || routeKind === 'shared-project';
}

function createHandler({ store, shareOrigin, maxBodyBytes, cookieSecure, trustProxy, lan }) {
  const cookieOptions = { cookieSecure, trustProxy };
  return async (req, res) => {
    securityHeaders(res);
    try {
      let url;
      try {
        url = new URL(req.url, 'http://workspace.invalid');
      } catch {
        throw new HttpError(400, '请求路径无效。');
      }
      if (url.origin !== 'http://workspace.invalid') throw new HttpError(400, '请求路径无效。');
      const route = parseRoute(url.pathname);
      if (!route) throw new HttpError(404, '未找到账号服务接口。');
      if (route.kind === 'invalid') throw new HttpError(400, '请求中的项目标识无效。');
      if (route.kind === 'not-found' || route.kind === 'root') throw new HttpError(404, '未找到账号服务接口。');
      if (!route.methods.includes(req.method)) {
        throw new HttpError(405, '此接口不支持该请求方法。', { Allow: route.methods.join(', ') });
      }
      if (!isLanRequestAllowed(lan, req.socket.remoteAddress, route.kind)) {
        throw new HttpError(403, '明文局域网模式仅提供只读分享；账号与私人项目操作请在本机访问，或配置 HTTPS 反向代理。');
      }

      const writing = req.method !== 'GET';
      if (writing && !isSameOriginWrite(req, trustProxy)) {
        throw new HttpError(403, '写入请求未通过来源校验。');
      }
      if (!writing && requestHasBody(req)) throw new HttpError(400, '读取请求不能包含请求体。');

      if (route.kind === 'info') {
        sendJson(res, 200, { shareOrigin });
        return;
      }
      if (route.kind === 'session') {
        const token = readSessionToken(req);
        const user = token ? store.userForSession(token) : null;
        if (!user && req.headers.cookie) res.setHeader('Set-Cookie', clearSessionCookie(req, cookieOptions));
        sendJson(res, 200, { user });
        return;
      }
      if (route.kind === 'register' || route.kind === 'login') {
        const body = await readJsonBody(req, maxBodyBytes);
        const result = route.kind === 'register' ? await store.register(body) : await store.login(body);
        res.setHeader('Set-Cookie', sessionCookie(result.token, result.expiresAt, req, cookieOptions));
        sendJson(res, 200, { user: result.user });
        return;
      }
      if (route.kind === 'logout') {
        await readJsonBody(req, maxBodyBytes);
        const token = readSessionToken(req);
        if (token) store.logout(token);
        res.setHeader('Set-Cookie', clearSessionCookie(req, cookieOptions));
        sendNoContent(res);
        return;
      }
      if (route.kind === 'shared-project') {
        if (!/^[A-Za-z0-9_-]{20,256}$/.test(route.token)) throw new HttpError(404, '未找到此分享内容。');
        const { buildSharedProject } = await import(shareProjectionModule);
        const project = buildSharedProject(store.readShared(route.token));
        if (!project) throw new HttpError(404, '未找到此分享内容。');
        sendJson(res, 200, { project });
        return;
      }

      const user = requiredUser(req, res, store, cookieOptions);
      if (route.kind === 'projects' && req.method === 'GET') {
        sendJson(res, 200, { projects: store.listProjects(user.id) });
        return;
      }
      if (route.kind === 'projects' && req.method === 'POST') {
        const body = await readJsonBody(req, maxBodyBytes);
        if (body.expectedRevision !== 0) throw new HttpError(400, '新项目的版本号必须是 0。');
        const project = store.saveProject(user.id, body);
        sendJson(res, 201, { project });
        return;
      }
      if (route.kind === 'project' && req.method === 'GET') {
        sendJson(res, 200, { project: store.readProject(user.id, route.id) });
        return;
      }
      if (route.kind === 'project' && req.method === 'PUT') {
        const body = await readJsonBody(req, maxBodyBytes);
        validateRevision(body.expectedRevision, { allowZero: true });
        const existing = body.expectedRevision === 0 ? null : store.readProject(user.id, route.id);
        const { name, stage } = projectMetadata(body, existing);
        const project = store.saveProject(user.id, {
          id: route.id,
          name,
          stage,
          document: body.document,
          expectedRevision: body.expectedRevision
        });
        sendJson(res, 200, { project });
        return;
      }
      if (route.kind === 'project' && req.method === 'DELETE') {
        const body = await readJsonBody(req, maxBodyBytes);
        store.deleteProject(user.id, route.id, body.expectedRevision);
        sendNoContent(res);
        return;
      }
      if (route.kind === 'project-share' && req.method === 'POST') {
        await readJsonBody(req, maxBodyBytes);
        const { buildSharedProject } = await import(shareProjectionModule);
        if (!buildSharedProject(store.readProject(user.id, route.id))) {
          throw new HttpError(422, '请先完成并保存可预览的最终装配，再创建分享链接。');
        }
        const share = store.createShare(user.id, route.id);
        sendJson(res, 201, { token: share.token, expiresAt: new Date(share.expiresAt).toISOString() });
        return;
      }
      if (route.kind === 'project-share' && req.method === 'DELETE') {
        await readJsonBody(req, maxBodyBytes);
        store.revokeShare(user.id, route.id);
        sendNoContent(res);
        return;
      }
      throw new HttpError(404, '未找到账号服务接口。');
    } catch (error) {
      const status = error instanceof HttpError || error instanceof WorkspaceStoreError ? error.status : 500;
      const message = status >= 400 && status < 500 ? error.message : '账号服务暂时不可用，请稍后重试。';
      const unreadBody = requestHasBody(req) && !req.complete;
      const headers = {
        ...(error instanceof HttpError ? error.headers : {}),
        ...(unreadBody ? { Connection: 'close' } : {})
      };
      if (unreadBody) res.shouldKeepAlive = false;
      if (res.headersSent) {
        res.destroy();
        return;
      }
      sendJson(res, status, { error: message }, headers, unreadBody ? () => req.destroy() : undefined);
    }
  };
}

export function createWorkspaceServer({
  store,
  shareOrigin = null,
  maxBodyBytes = DEFAULT_MAX_REQUEST_BYTES,
  cookieSecure = false,
  trustProxy = false,
  lan = false
} = {}) {
  if (!store) throw new TypeError('必须提供工作区存储实例。');
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 1 || maxBodyBytes > MAX_REQUEST_BYTES) {
    throw new TypeError(`请求体上限必须在 1 到 ${MAX_REQUEST_BYTES} 字节之间。`);
  }
  if (typeof cookieSecure !== 'boolean' || typeof trustProxy !== 'boolean' || typeof lan !== 'boolean') {
    throw new TypeError('Cookie、代理与局域网安全配置必须是布尔值。');
  }
  const normalizedOrigin = normalizeShareOrigin(shareOrigin);
  const server = createServer(createHandler({ store, shareOrigin: normalizedOrigin, maxBodyBytes, cookieSecure, trustProxy, lan }));
  server.headersTimeout = 15_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;
  return server;
}

function validateListenHost(host, lan) {
  if (host === '127.0.0.1' || host === '::1') return;
  if (lan && (host === '0.0.0.0' || host === '::')) return;
  throw new TypeError('工作区服务只允许 loopback 绑定；公开网络绑定必须通过 --lan 显式启用。');
}

export async function createWorkspaceService(options = {}) {
  const config = options.config ?? parseWorkspaceServiceConfig(options.args ?? [], options.env ?? process.env);
  const lan = options.lan ?? config.lan;
  const host = options.host ?? config.host;
  const port = parsePort(options.port ?? config.port, { allowZero: true });
  validateListenHost(host, lan);
  const databasePath = options.databasePath ?? config.databasePath;
  const shareOrigin = Object.hasOwn(options, 'shareOrigin') ? normalizeShareOrigin(options.shareOrigin) : config.shareOrigin;
  const cookieSecure = options.cookieSecure ?? config.cookieSecure;
  const trustProxy = options.trustProxy ?? config.trustProxy;
  const maxBodyBytes = options.maxBodyBytes ?? config.maxBodyBytes;

  let store = options.store;
  if (!store) {
    await mkdir(path.dirname(databasePath), { recursive: true, mode: 0o700 });
    store = createWorkspaceStore({ filename: databasePath });
  }
  let server;
  try {
    server = createWorkspaceServer({ store, shareOrigin, maxBodyBytes, cookieSecure, trustProxy, lan });
    await new Promise((resolve, reject) => {
      const onError = error => {
        server.off('listening', onListening);
        reject(error);
      };
      const onListening = () => {
        server.off('error', onError);
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen({ host, port });
    });
  } catch (error) {
    store.close();
    throw error;
  }

  let closed = false;
  return {
    server,
    store,
    address: server.address(),
    async close() {
      if (closed) return;
      closed = true;
      if (server.listening) {
        await new Promise((resolve, reject) => {
          server.close(error => (error ? reject(error) : resolve()));
        });
      }
      store.close();
    }
  };
}

function printUsage() {
  console.log('用法：node workspace-service/server.js [--lan]');
  console.log('默认只监听 127.0.0.1；--lan 显式监听所有网络接口。');
  console.log('配置：WORKSPACE_PORT、WORKSPACE_DB_PATH、WORKSPACE_SHARE_ORIGIN、WORKSPACE_COOKIE_SECURE、WORKSPACE_TRUST_PROXY、WORKSPACE_MAX_BODY_BYTES。');
}

async function runCli() {
  let config;
  try {
    config = parseWorkspaceServiceConfig(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
    return;
  }
  if (config.help) {
    printUsage();
    return;
  }

  let service;
  try {
    service = await createWorkspaceService({ config });
  } catch (error) {
    console.error(error.code === 'EADDRINUSE' ? '工作区服务端口已被占用。' : '工作区服务启动失败，请检查服务配置。');
    process.exitCode = 1;
    return;
  }
  const address = service.address;
  console.log(`工作区账号服务已启动：${address.address}:${address.port}`);
  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    void service.close().catch(() => {
      process.exitCode = 1;
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void runCli();
}
