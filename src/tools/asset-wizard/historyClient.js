let session;
async function connection() {
  if (!session)
    session = (async () => {
      try {
        const healthResponse = await fetch('/__workbench/health', {
          credentials: 'same-origin',
          redirect: 'error',
          signal: AbortSignal.timeout(5000)
        });
        const health = await healthResponse.json().catch(() => null);
        if (!healthResponse.ok || health?.ok !== true) throw Error('本机 Git 服务未就绪，请确认开发服务器已启动后重试');
        const response = await fetch('/__workbench/pair', {
          method: 'POST',
          headers: { 'x-workbench-pair': '1' },
          credentials: 'same-origin',
          redirect: 'error',
          signal: AbortSignal.timeout(5000)
        });
        if (!response.ok) throw Error('本机 Git 服务配对失败，请确认开发服务器后重试');
        const result = await response.json();
        if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(result.url) || typeof result.token !== 'string')
          throw Error('无效的本机连接');
        return result;
      } catch (error) {
        session = null;
        if (error.name === 'TimeoutError') throw Error('本机 Git 服务响应超时，请稍后重试');
        if (error instanceof TypeError) throw Error('无法连接本机 Git 服务，请确认开发服务器已启动后重试');
        throw error;
      }
    })();
  return session;
}
export async function requestGit(route, body, retry = true) {
  const { url, token } = await connection();
  const response = await fetch(url + route, {
    method: body ? 'POST' : 'GET',
    headers: {
      authorization: 'Bearer ' + token,
      ...(body ? { 'content-type': 'application/json', 'x-workbench-design': '1' } : {})
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: 'error',
    signal: AbortSignal.timeout(90000)
  });
  if (response.status === 401 && retry) {
    session = null;
    return requestGit(route, body, false);
  }
  const result = await response.json();
  if (!response.ok) throw Object.assign(Error(result.error || 'Git 操作失败'), { status: response.status });
  return result;
}
const registrations = new Map();
// Imported projects start from the imported design; registration never truncates the journal.
export function openHistory(id, document, name) {
  if (!registrations.has(id))
    registrations.set(
      id,
      (async () => {
        const route = '/projects/' + id + '/document';
        try {
          return await requestGit(route);
        } catch (error) {
          if (error.status !== 404) throw error;
        }
        const baseline = document;
        try {
          return await requestGit('/projects', { id, name, document: baseline });
        } catch (error) {
          if (error.status === 409) return requestGit(route);
          throw error;
        }
      })().finally(() => registrations.delete(id))
    );
  return registrations.get(id);
}
