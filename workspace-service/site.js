import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { createWorkspaceServer, normalizeShareOrigin, parseWorkspaceServiceConfig } from './server.js';
import { createWorkspaceStore } from './store.js';
import { checkBuildDirectory, emptyResponse, privateDatabasePath, requestPath, serveBuild } from './staticSite.js';

function siteConfig(options) {
  const env = options.env ?? process.env;
  const port = options.port ?? env.WORKSPACE_PORT;
  const ephemeral = port === 0 || port === '0';
  const config = parseWorkspaceServiceConfig(options.args ?? [], {
    ...env,
    WORKSPACE_PORT: ephemeral ? undefined : port
  });
  const lan = options.lan ?? config.lan;
  if (typeof lan !== 'boolean') throw new TypeError('lan 必须是布尔值。');
  const host = lan ? '0.0.0.0' : '127.0.0.1';
  if (options.host !== undefined && options.host !== host)
    throw new TypeError('请使用 --lan 或 lan: true 开启局域网监听。');
  return {
    ...config,
    lan,
    host,
    port: ephemeral ? 0 : config.port,
    databasePath: options.databasePath ?? config.databasePath,
    distDir: options.distDir ?? (env.WORKSPACE_DIST_DIR?.trim() || undefined),
    shareOrigin: Object.hasOwn(options, 'shareOrigin') ? normalizeShareOrigin(options.shareOrigin) : config.shareOrigin
  };
}

function lanAddresses() {
  const addresses = Object.values(networkInterfaces()).flat();
  return [
    ...new Set(addresses.filter(item => item && !item.internal && item.family === 'IPv4').map(item => item.address))
  ];
}

// Accept the actual receiving interface or a configured reverse proxy hostname. Never publish a Host header as a share origin.
function acceptsHost(req, configuredHost) {
  const host = req.headers.host?.toLowerCase();
  if (!host) return false;
  if (host === configuredHost) return true;
  const port = req.socket.localPort === 80 ? '' : `:${req.socket.localPort}`;
  return [req.socket.localAddress, 'localhost', '127.0.0.1'].some(
    name => host === name + port || (port === '' && host === name + ':80')
  );
}

/** Start a single-origin production site. Use port: 0 and a disposable databasePath in browser tests. */
export async function startWorkspaceSite(options = {}) {
  const config = siteConfig(options);
  const distDir = await checkBuildDirectory(config.distDir);
  const databasePath = await privateDatabasePath(config.databasePath, distDir);
  if (databasePath !== ':memory:') await mkdir(path.dirname(databasePath), { recursive: true, mode: 0o700 });
  const store = createWorkspaceStore({ filename: databasePath });
  const configuredHost = config.shareOrigin && new URL(config.shareOrigin).host;
  let server;
  try {
    // Use the existing HTTP API in-process, preserving Origin, cookies, socket and request-body limits.
    const api = createWorkspaceServer({ ...config, store });
    server = createServer(
      {
        headersTimeout: api.headersTimeout,
        requestTimeout: api.requestTimeout,
        keepAliveTimeout: api.keepAliveTimeout
      },
      (req, res) => {
        if (!acceptsHost(req, configuredHost)) return emptyResponse(res, 403);
        const pathname = requestPath(req.url);
        if (pathname === null) return emptyResponse(res, 400);
        if (pathname === '/api/workspace' || pathname.startsWith('/api/workspace/'))
          return api.emit('request', req, res);
        if (/^\/(?:api|__workbench|@fs|@vite)(?:\/|$)/.test(pathname)) return emptyResponse(res, 404);
        void serveBuild(req, res, pathname, distDir).catch(() => res.destroy());
      }
    );
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(config.port, config.host, () => {
        server.off('error', reject);
        resolve();
      });
    });
    const address = server.address();
    const lanOrigins = config.lan ? lanAddresses().map(ip => `http://${ip}:${address.port}`) : [];
    let closing;
    return {
      origin: `http://127.0.0.1:${address.port}`,
      address,
      lanOrigins,
      shareOrigin: config.shareOrigin,
      distDir,
      server,
      close() {
        closing ??= new Promise((resolve, reject) =>
          server.close(error => (error ? reject(error) : resolve()))
        ).finally(() => store.close());
        return closing;
      }
    };
  } catch (error) {
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    store.close();
    throw error;
  }
}

async function runCli(args) {
  if (args.includes('--help') || args.includes('-h')) {
    console.log('node workspace-service/site.js [--lan]');
    console.log('默认只监听本机，读取 dist-workspace。请先运行 npm run build:workspace。');
    console.log('WORKSPACE_DIST_DIR 指定静态构建目录，WORKSPACE_PORT 指定端口，WORKSPACE_DB_PATH 指定私有数据库文件。');
    console.log('WORKSPACE_SHARE_ORIGIN 可指定手机能够访问的 HTTP(S) 站点 origin。');
    return;
  }
  const site = await startWorkspaceSite({ args });
  console.log(`本机工作台 ${site.origin}/asset-wizard`);
  if (site.address.address === '0.0.0.0') {
    console.log('安全提示：局域网传输使用明文 HTTP；其他设备的账号与私人项目 API 已关闭，仅可匿名读取分享项目。分享内容仍会以明文经过 Wi-Fi，请勿用于公共或不可信网络。');
    console.log('请在电脑本机的 127.0.0.1 地址管理账号/私人项目；如需保护分享传输，请配置带受信证书的 HTTPS 反向代理。');
    for (const origin of site.lanOrigins) console.log(`局域网工作台 ${origin}/asset-wizard`);
    if (!site.lanOrigins.length)
      console.log('未发现局域网 IPv4 地址。请连接 Wi-Fi 后重启，或指定可达的 WORKSPACE_SHARE_ORIGIN。');
  }
  if (site.shareOrigin) console.log(`已配置的分享站点 ${site.shareOrigin}`);
  const shutdown = () => {
    void site.close().catch(() => {
      process.exitCode = 1;
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli(process.argv.slice(2)).catch(error => {
    console.error(error.code === 'EADDRINUSE' ? '工作台端口已被占用，请检查 WORKSPACE_PORT。' : error.message);
    process.exitCode = 1;
  });
}
