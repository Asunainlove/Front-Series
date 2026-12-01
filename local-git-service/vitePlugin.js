import { pathToFileURL } from 'node:url';
import path from 'node:path';

export function workbenchHistory(options = {}) {
  return {
    name: 'workbench-local-history',
    apply: 'serve',
    async configureServer(vite) {
      let service;
      try {
        const entry = pathToFileURL(path.join(vite.config.root, 'local-git-service', 'server.js')).href;
        const { createGitService } = await import(/* @vite-ignore */ entry);
        service = await createGitService(options);
      } catch (error) {
        vite.config.logger.warn('工作台 Git 历史未就绪：' + error.message);
      }
      vite.httpServer?.once('close', () => {
        void service?.close();
      });
      vite.middlewares.use('/__workbench/health', async (req, res) => {
        const localHosts = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
        const host = req.headers.host || '';
        const origin = req.headers.origin;
        const sameOrigin = !origin || origin === 'http://' + host || origin === 'https://' + host;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        if (
          req.method !== 'GET' ||
          !/^((localhost|127\.0\.0\.1)|\[::1\])(:\d+)?$/i.test(host) ||
          !localHosts.includes(req.socket.remoteAddress) ||
          !sameOrigin
        ) {
          res.statusCode = 403;
          res.end(JSON.stringify({ error: '请从本机工作台检查服务' }));
          return;
        }
        if (!service) {
          res.statusCode = 503;
          res.end(JSON.stringify({ ok: false, error: 'Git 服务未就绪' }));
          return;
        }
        try {
          const response = await fetch('http://127.0.0.1:' + service.port + '/health', {
            signal: AbortSignal.timeout(2000)
          });
          const status = response.ok ? await response.json() : null;
          if (status?.ok !== true) throw Error('Git 服务健康检查失败');
          res.end(JSON.stringify({ ok: true }));
        } catch {
          res.statusCode = 503;
          res.end(JSON.stringify({ ok: false, error: 'Git 服务未就绪' }));
        }
      });
      vite.middlewares.use('/__workbench/pair', async (req, res) => {
        const localHosts = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];
        const host = req.headers.host || '';
        const sameOrigin = req.headers.origin === 'http://' + host || req.headers.origin === 'https://' + host;
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        if (
          req.method !== 'POST' ||
          !/^((localhost|127\.0\.0\.1)|\[::1\])(:\d+)?$/i.test(host) ||
          !localHosts.includes(req.socket.remoteAddress) ||
          !sameOrigin ||
          req.headers['x-workbench-pair'] !== '1'
        ) {
          res.statusCode = 403;
          res.end(JSON.stringify({ error: '请从本机工作台连接' }));
          return;
        }
        if (!service) {
          res.statusCode = 503;
          res.end(JSON.stringify({ error: 'Git 服务未就绪' }));
          return;
        }
        try {
          const url = 'http://127.0.0.1:' + service.port;
          const response = await fetch(url + '/pair', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ code: service.issuePairingCode() })
          });
          if (!response.ok) throw Error('Git 配对失败');
          res.end(JSON.stringify({ url, ...(await response.json()) }));
        } catch {
          res.statusCode = 503;
          res.end(JSON.stringify({ error: '无法连接本机 Git 服务' }));
        }
      });
    }
  };
}
