import { expandJournalDocument, prepareJournalDocumentAsync } from '../documentCodec.js';

const BASE = '/api/workspace';
export const PREVIEW_REFRESH_MS = 15_000;
const SESSION_EVENT = 'front-series:account-session-changed';
const BROADCAST_NAME = 'front-series:account-session';
let channel;

export class WorkspaceApiError extends Error {
  constructor(message, status = 0, payload = null) {
    super(message);
    this.name = 'WorkspaceApiError';
    this.status = status;
    this.payload = payload;
  }
}

function explainFailure(route, response, payload) {
  if (route === '/register' && response.status === 409) return '该邮箱已注册，请直接登录。';
  if (route === '/login' && response.status === 401) return '邮箱或密码不正确，请重新输入。';
  if (response.status === 409) return '远端内容已更新，请先核对服务器版本，再选择如何处理冲突。';
  if (response.status === 401) return '登录状态已失效，请重新登录。';
  if (response.status === 403) return '此账号没有执行该操作的权限。';
  if (response.status === 404) return '未找到账号服务、项目或分享链接。';
  if (response.status === 429) return '操作过于频繁，请稍后重试。';
  const detail = typeof payload?.error === 'string' ? payload.error.trim().slice(0, 240) : '';
  if (detail) return detail;
  if (response.status >= 500) return '账号服务暂时不可用，请稍后重试。';
  return '账号服务暂未就绪，请确认 /api/workspace 已正确部署。';
}

export async function request(route, { method = 'GET', body, signal } = {}) {
  const write = method !== 'GET' && method !== 'HEAD';
  let response;
  try {
    response = await fetch(`${BASE}${route}`, {
      method,
      // A bearer share read never needs an account cookie; omit it even when same-origin.
      credentials: route.startsWith('/share/') ? 'omit' : 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal,
      ...(write
        ? {
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
              'x-front-series-request': '1'
            },
            body: JSON.stringify(body ?? {})
          }
        : { headers: { Accept: 'application/json' } })
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new WorkspaceApiError('无法连接账号服务；可继续使用本地工作区，或稍后检查网络。');
  }

  if (response.status === 204) {
    if (!response.ok) throw new WorkspaceApiError(explainFailure(route, response), response.status);
    return null;
  }

  let payload;
  try {
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) throw new Error('Expected a JSON response');
    payload = await response.json();
  } catch {
    signal?.throwIfAborted();
    throw new WorkspaceApiError(
      '账号接口尚未返回有效 JSON；静态页面仍可使用本地工作区，请确认 API 代理已启用。',
      response.status
    );
  }
  if (!response.ok) throw new WorkspaceApiError(explainFailure(route, response, payload), response.status, payload);
  return payload;
}

export function isUser(value) {
  return Boolean(
    value && typeof value.id === 'string' && value.id.trim() && typeof value.email === 'string' && value.email.trim()
  );
}

function requireUser(payload, action) {
  if (!isUser(payload?.user)) throw new WorkspaceApiError(`${action}接口没有返回有效账号信息。`);
  return payload.user;
}

function requireProject(payload, expectedId) {
  const project = payload?.project;
  if (
    !project ||
    typeof project.id !== 'string' ||
    (expectedId !== undefined && project.id !== expectedId) ||
    typeof project.name !== 'string' ||
    !Number.isInteger(project.stage) ||
    !Number.isInteger(project.revision) ||
    project.revision < 1 ||
    !project.updatedAt ||
    !project.document ||
    typeof project.document !== 'object' ||
    Array.isArray(project.document)
  ) {
    throw new WorkspaceApiError('项目接口没有返回完整的服务器记录。');
  }
  return project;
}

export async function getSession(signal) {
  const payload = await request('/session', { signal });
  if (!payload || !Object.hasOwn(payload, 'user') || (payload.user !== null && !isUser(payload.user))) {
    throw new WorkspaceApiError('账号服务返回了无法识别的会话状态。');
  }
  return payload.user;
}

export async function authenticate(action, email, password, signal) {
  if (action !== 'login' && action !== 'register') throw new TypeError('Unsupported account action');
  const payload = await request(`/${action}`, { method: 'POST', body: { email, password }, signal });
  return requireUser(payload, action === 'register' ? '注册' : '登录');
}

export function endSession(signal) {
  return request('/logout', { method: 'POST', body: {}, signal });
}

export async function listProjects(signal) {
  const payload = await request('/projects', { signal });
  if (!Array.isArray(payload?.projects)) throw new WorkspaceApiError('项目列表接口返回了无法识别的数据。');
  return payload.projects.filter(
    project =>
      project &&
      typeof project.id === 'string' &&
      typeof project.name === 'string' &&
      Number.isInteger(project.stage) &&
      Number.isInteger(project.revision) &&
      project.revision >= 0 &&
      (typeof project.updatedAt === 'string' ||
        (typeof project.updatedAt === 'number' && Number.isFinite(project.updatedAt)))
  );
}

export async function getProject(id, signal) {
  return requireProject(await request(`/projects/${encodeURIComponent(id)}`, { signal }), id);
}

export async function saveProject(id, document, expectedRevision, signal) {
  const { document: packedDocument } = await prepareJournalDocumentAsync(document, { byCount: false });
  const body = { document: packedDocument, expectedRevision };
  if (new TextEncoder().encode(JSON.stringify(body)).byteLength > 3_800_000) {
    throw new WorkspaceApiError('云端项目超过单次同步安全上限；本地草稿未受影响，请下载 JSON 或 ZIP 备份。');
  }
  const payload = await request(`/projects/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body,
    signal
  });
  return requireProject(payload, id);
}

// The durable value is a single acknowledged revision. An open tab keeps its own
// editing base across reloads, even when a sibling tab acknowledges a newer one.
export function createRevisionBook(userId) {
  const pinned = new Map();
  const keyFor = id => `front-series:revision:v1:${encodeURIComponent(userId)}:${encodeURIComponent(id)}`;
  function read(storage, key) {
    try {
      const value = Number(globalThis[storage].getItem(key));
      if (Number.isSafeInteger(value) && value > 0) return value;
    } catch {
      /* Storage may be unavailable in private browsing. */
    }
    return null;
  }
  function write(storage, key, revision) {
    try {
      globalThis[storage].setItem(key, String(revision));
    } catch {
      /* Keep the in-memory base. */
    }
  }
  return {
    get(id) {
      if (!pinned.has(id)) {
        const key = keyFor(id);
        const tabRevision = read('sessionStorage', key);
        const revision = tabRevision ?? read('localStorage', key);
        pinned.set(id, revision);
        if (tabRevision === null && revision !== null) write('sessionStorage', key, revision);
      }
      return pinned.get(id);
    },
    acknowledge(id, revision) {
      if (!Number.isSafeInteger(revision) || revision < 1) throw new TypeError('云端版本号无效。');
      pinned.set(id, revision);
      const key = keyFor(id);
      write('sessionStorage', key, revision);
      write('localStorage', key, revision);
    }
  };
}

// Inputs are JSON documents. Object key order is insignificant; journal order is not.
export function equalJson(left, right) {
  if (left === right) return true;
  if (!left || !right || typeof left !== 'object' || typeof right !== 'object') return false;
  if (Array.isArray(left) !== Array.isArray(right)) return false;
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every(key => Object.hasOwn(right, key) && equalJson(left[key], right[key]))
  );
}

export async function syncProjectDocument(id, document, baseRevision, signal) {
  signal?.throwIfAborted();
  let remote;
  try {
    remote = await getProject(id, signal);
  } catch (error) {
    signal?.throwIfAborted();
    if (error.status !== 404) throw error;
    if (baseRevision !== null) throw new WorkspaceApiError('云端项目已不存在，本地草稿已保留。', 409);
    return saveProject(id, document, 0, signal);
  }
  signal?.throwIfAborted();
  if (baseRevision !== null && baseRevision !== remote.revision) {
    throw new WorkspaceApiError(
      `云端已是版本 ${remote.revision}，本地编辑基于版本 ${baseRevision}。请先打开云端版本核对。`,
      409
    );
  }
  if (equalJson(expandJournalDocument(document), expandJournalDocument(remote.document))) return remote;
  if (baseRevision === null) {
    throw new WorkspaceApiError('已有同 ID 云端项目，内容与本地草稿不同。请先打开云端版本核对。', 409);
  }
  // A concurrent save after the GET is still rejected by the server's CAS.
  return saveProject(id, document, baseRevision, signal);
}

export async function createProjectShare(id, signal) {
  const payload = await request(`/projects/${encodeURIComponent(id)}/share`, { method: 'POST', body: {}, signal });
  if (typeof payload?.token !== 'string' || !payload.token.trim()) {
    throw new WorkspaceApiError('分享接口没有返回有效的只读令牌。');
  }
  return { token: payload.token, expiresAt: typeof payload.expiresAt === 'string' ? payload.expiresAt : null };
}

export function revokeProjectShare(id, signal) {
  return request(`/projects/${encodeURIComponent(id)}/share`, { method: 'DELETE', body: {}, signal });
}

export async function getWorkspaceInfo(signal) {
  const payload = await request('/info', { signal });
  if (!payload || !(payload.shareOrigin === null || typeof payload.shareOrigin === 'string')) {
    throw new WorkspaceApiError('部署信息接口返回了无法识别的分享地址。');
  }
  return { shareOrigin: payload.shareOrigin };
}

export async function getSharedProject(token, signal) {
  if (typeof token !== 'string' || !token.trim()) throw new WorkspaceApiError('分享链接缺少有效的只读令牌。');
  return requireProject(await request(`/share/${encodeURIComponent(token)}`, { signal }));
}

export function makeShareUrl(token, shareOrigin) {
  if (typeof token !== 'string' || !token.trim()) throw new TypeError('A valid share token is required.');
  let origin = '';
  try {
    const candidate = typeof shareOrigin === 'string' ? new URL(shareOrigin) : null;
    if (candidate && (candidate.protocol === 'https:' || candidate.protocol === 'http:')) origin = candidate.origin;
  } catch {
    // A missing or invalid optional public origin falls back to the current deployment.
  }
  if (!origin && typeof window !== 'undefined') origin = window.location.origin;
  if (!origin) throw new Error('当前环境没有可用的分享网站地址。');
  const url = new URL('/asset-wizard', origin);
  url.hash = `preview=${encodeURIComponent(token)}`;
  return url.toString();
}

function getChannel() {
  if (channel !== undefined) return channel;
  channel = null;
  if (typeof BroadcastChannel === 'undefined') return channel;
  try {
    channel = new BroadcastChannel(BROADCAST_NAME);
    channel.addEventListener('message', event => {
      if (event.data?.type === 'session-changed' && typeof window !== 'undefined') {
        window.dispatchEvent(new Event(SESSION_EVENT));
      }
    });
  } catch {
    channel = null;
  }
  return channel;
}

export function notifySessionChanged({ local = true } = {}) {
  if (local && typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_EVENT));
  getChannel()?.postMessage({ type: 'session-changed' });
}

export function subscribeSessionChanges(listener) {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(SESSION_EVENT, listener);
  getChannel();
  return () => window.removeEventListener(SESSION_EVENT, listener);
}
