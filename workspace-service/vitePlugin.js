import { Buffer } from 'node:buffer';
import http from 'node:http';
import https from 'node:https';
import process from 'node:process';
import { createWorkspaceService } from './server.js';

const API_PREFIX = '/api/workspace';
const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade'
]);

function validatedTarget(value) {
  let target;
  try {
    target = new URL(String(value));
  } catch {
    throw new TypeError('工作区服务代理地址无效。');
  }
  const hostname = target.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !['http:', 'https:'].includes(target.protocol) ||
    target.username ||
    target.password ||
    target.pathname !== '/' ||
    target.search ||
    target.hash ||
    !['127.0.0.1', '::1', 'localhost'].includes(hostname)
  ) {
    throw new TypeError('工作区服务代理只允许指向本机 HTTP(S) 服务。');
  }
  return target;
}

function proxyHeaders(source, protocol) {
  const headers = {};
  const connectionTokens = new Set(
    String(source.headers.connection || '')
      .split(',')
      .map(value => value.trim().toLowerCase())
      .filter(Boolean)
  );
  for (const [name, value] of Object.entries(source.headers)) {
    const lower = name.toLowerCase();
    if (HOP_BY_HOP_HEADERS.has(lower) || connectionTokens.has(lower) || value === undefined) continue;
    headers[lower] = value;
  }
  headers['x-forwarded-proto'] = protocol;
  return headers;
}

function proxyMiddleware(target) {
  return (req, res, next) => {
    const requestUrl = typeof req.url === 'string' ? req.url : '';
    const pathname = requestUrl.split('?', 1)[0];
    if (pathname !== API_PREFIX && !pathname.startsWith(`${API_PREFIX}/`)) {
      next();
      return;
    }
    if (!target) {
      const body = JSON.stringify({ error: '账号服务暂时不可用，请启动 workspace:start 后重试。' });
      res.writeHead(503, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer'
      });
      res.end(body);
      return;
    }

    const clientProtocol = req.socket.encrypted ? 'https' : 'http';
    const proxy = (target.protocol === 'https:' ? https : http).request(target, {
      method: req.method,
      path: requestUrl,
      headers: proxyHeaders(req, clientProtocol),
      timeout: 30_000
    });
    let finished = false;
    const fail = () => {
      if (finished) return;
      finished = true;
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const body = JSON.stringify({ error: '账号服务暂时不可用，请检查工作区服务是否已启动。' });
      res.writeHead(503, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': Buffer.byteLength(body),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer'
      });
      res.end(body);
    };

    proxy.once('error', fail);
    proxy.once('timeout', () => proxy.destroy(new Error('Workspace service proxy timed out')));
    req.once('aborted', () => proxy.destroy());
    res.once('close', () => {
      if (!res.writableEnded) proxy.destroy();
    });
    proxy.once('response', upstream => {
      const headers = {};
      const connectionTokens = new Set(
        String(upstream.headers.connection || '')
          .split(',')
          .map(value => value.trim().toLowerCase())
          .filter(Boolean)
      );
      for (const [name, value] of Object.entries(upstream.headers)) {
        const lower = name.toLowerCase();
        if (!HOP_BY_HOP_HEADERS.has(lower) && !connectionTokens.has(lower) && value !== undefined) headers[lower] = value;
      }
      finished = true;
      res.writeHead(upstream.statusCode || 502, headers);
      upstream.once('error', () => res.destroy());
      upstream.pipe(res);
    });
    req.pipe(proxy);
  };
}

export function workspaceService(options = {}) {
  const configuredTarget = Object.hasOwn(options, 'target') ? options.target : process.env.WORKSPACE_SERVICE_URL;
  const externalTarget = configuredTarget == null || String(configuredTarget).trim() === '' ? null : validatedTarget(configuredTarget);

  return {
    name: 'front-series-workspace-service',
    apply: 'serve',
    async configureServer(vite) {
      let service = null;
      let target = externalTarget;
      if (!target) {
        try {
          const serviceOptions = { host: '127.0.0.1', port: 0, trustProxy: true };
          for (const key of ['databasePath', 'shareOrigin', 'cookieSecure', 'maxBodyBytes']) {
            if (Object.hasOwn(options, key)) serviceOptions[key] = options[key];
          }
          service = await createWorkspaceService(serviceOptions);
          target = new URL(`http://127.0.0.1:${service.address.port}`);
        } catch {
          vite.config.logger.warn('工作台账号服务未就绪；请检查 workspace-service 配置。');
        }
      }

      vite.middlewares.use(proxyMiddleware(target));
      if (service) vite.httpServer?.once('close', () => service.close());
    }
  };
}
