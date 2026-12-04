import http from 'node:http';
import { designFiles, designPaths, readDesign, writeDesign } from './design.js';
import process from 'node:process';
import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const DENIED_ROOT = fileURLToPath(new URL('../', import.meta.url));
const DEFAULT_ROOT = path.resolve(DENIED_ROOT, '..', 'projects');
const MAX_BODY = 16 * 1024;
const TOKEN_TTL = 30 * 60 * 1000;
const ALLOWED_FILES = new Set([...designPaths, '.gitignore']);
const ALLOWED_GIT_ENV = new Set(['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']);
const isSafeGitConfig = (config) => config.split(/\r?\n/).every(line => !line.trim() || /^\s*(?:\[core\]|(?:repositoryformatversion|filemode|logallrefupdates|symlinks|ignorecase)\s*=\s*(?:0|1|true|false)|bare\s*=\s*false)\s*$/i.test(line));
const isReparsePoint = (stat) => {
  const attributes = stat.attributes;
  const reparseMask = typeof attributes === 'bigint' ? 0x400n : 0x400;
  return stat.isSymbolicLink() || (process.platform === 'win32' && Boolean(attributes & reparseMask));
};

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};
const inside = (base, target) => {
  const rel = path.relative(base, target);
  return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel));
};
const pathsOverlap = (a, b) => inside(a, b) || inside(b, a);
async function prospectiveRealPath(target) {
  let current = path.resolve(target);
  const missing = [];
  for (;;) {
    try {
      return path.resolve(await fs.realpath(current), ...missing.reverse());
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const parent = path.dirname(current);
      if (parent === current) throw error;
      missing.push(path.basename(current));
      current = parent;
    }
  }
}
const samePath = (a, b) => {
  const left = path.resolve(a);
  const right = path.resolve(b);
  return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
};
const validId = (value) => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,47}$/.test(value);
const managedPathArgs = [...ALLOWED_FILES];

async function ensureNoLinks(target, boundary) {
  if (!inside(boundary, target)) throw new Error('Path escaped its allowed root');
  const rel = path.relative(boundary, target);
  let current = boundary;
  for (const part of rel.split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    try {
      const stat = await fs.lstat(current);
      if (isReparsePoint(stat)) throw new Error('Symlink or reparse point is not allowed');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}

function ensureNoLinksSync(target, boundary) {
  if (!inside(boundary, target)) throw new Error('Path escaped its allowed root');
  const rel = path.relative(boundary, target);
  let current = boundary;
  for (const part of rel.split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    try {
      if (isReparsePoint(fsSync.lstatSync(current))) throw new Error('Symlink or reparse point is not allowed');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}

function assertManagedFilesSync(base) {
  for (const rel of ALLOWED_FILES) {
    const absolute = path.resolve(base, rel);
    ensureNoLinksSync(absolute, base);
    try {
      const stat = fsSync.lstatSync(absolute, { bigint: true });
      if (isReparsePoint(stat) || !stat.isFile() || stat.nlink !== 1n) {
        throw Object.assign(new Error(`Managed path is not a regular file: ${rel}`), { status: 400 });
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}

async function directoryIdentity(directory) {
  const stat = await fs.lstat(directory, { bigint: true });
  if (isReparsePoint(stat) || !stat.isDirectory()) throw new Error('Expected a regular directory');
  return { dev: stat.dev, ino: stat.ino };
}

function assertDirectoryIdentity(directory, expected, boundary = path.parse(directory).root) {
  ensureNoLinksSync(directory, boundary);
  if (!samePath(fsSync.realpathSync.native(directory), directory)) throw new Error('Canonical directory path changed');
  const stat = fsSync.lstatSync(directory, { bigint: true });
  if (isReparsePoint(stat) || !stat.isDirectory() || stat.dev !== expected.dev || stat.ino !== expected.ino) {
    throw new Error('Directory identity changed before Git operation');
  }
}

function withDirectoryCwd(directory, expected, boundary, operation) {
  const previous = process.cwd();
  assertDirectoryIdentity(directory, expected, boundary);
  process.chdir(directory);
  try {
    assertDirectoryIdentity(directory, expected, boundary);
    return operation();
  } finally {
    process.chdir(previous);
  }
}

function directoryIdentitySync(directory) {
  const stat = fsSync.lstatSync(directory, { bigint: true });
  if (isReparsePoint(stat) || !stat.isDirectory()) throw new Error('Expected a regular directory');
  return { dev: stat.dev, ino: stat.ino };
}

function ensureDirectoryTree(target) {
  const requested = path.resolve(target);
  const missing = [];
  let existing = requested;
  for (;;) {
    try {
      const stat = fsSync.lstatSync(existing, { bigint: true });
      if (isReparsePoint(stat) || !stat.isDirectory()) throw new Error('Projects root path contains a non-directory or reparse point');
      break;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const parent = path.dirname(existing);
      if (parent === existing) throw error;
      missing.unshift(path.basename(existing));
      existing = parent;
    }
  }

  if (!samePath(fsSync.realpathSync.native(existing), existing)) throw new Error('Projects root ancestor is not canonical');
  const ancestorIdentity = directoryIdentitySync(existing);
  let rootIdentity = ancestorIdentity;
  withDirectoryCwd(existing, ancestorIdentity, path.parse(existing).root, () => {
    let current = existing;
    for (const name of missing) {
      try {
        fsSync.mkdirSync(name, { mode: 0o700 });
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
      const before = fsSync.lstatSync(name, { bigint: true });
      if (isReparsePoint(before) || !before.isDirectory()) throw new Error('Projects root path contains a non-directory or reparse point');
      process.chdir(name);
      current = path.join(current, name);
      const opened = fsSync.lstatSync('.', { bigint: true });
      if (isReparsePoint(opened) || !opened.isDirectory() || opened.dev !== before.dev || opened.ino !== before.ino || !samePath(fsSync.realpathSync.native('.'), current)) {
        throw new Error('Projects root changed during creation');
      }
      rootIdentity = { dev: opened.dev, ino: opened.ino };
    }
  });

  const canonical = fsSync.realpathSync.native(requested);
  if (!samePath(canonical, requested)) throw new Error('Projects root is not canonical');
  assertDirectoryIdentity(canonical, rootIdentity);
  return canonical;
}

let resolvedGitExecutable;
async function findGitExecutable() {
  if (resolvedGitExecutable) return resolvedGitExecutable;
  const locator = process.platform === 'win32' ? 'where.exe' : 'which';
  const result = spawnSync(locator, ['git'], { encoding: 'utf8', windowsHide: true, shell: false, timeout: 5000 });
  if (result.error || result.status !== 0) throw new Error('A trusted Git executable could not be located');
  const candidate = result.stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
  if (!candidate) throw new Error('A trusted Git executable could not be located');
  const canonical = await fs.realpath(candidate);
  const stat = await fs.stat(canonical);
  if (!stat.isFile()) throw new Error('Git executable is invalid');
  resolvedGitExecutable = canonical;
  return canonical;
}

export function runGit(cwd, args, { timeout = 10000, maxOutput = 1024 * 1024, env: extraEnv = {}, assertPath } = {}) {
  const safe = new Set(['init', 'add', 'commit', 'status', 'diff', 'log', 'restore', 'rev-parse', 'ls-tree', 'read-tree']);
  if (!Array.isArray(args) || !safe.has(args[0])) return Promise.reject(new Error('Git operation is not allowed'));
  return (async () => {
    const executable = await findGitExecutable();
    const env = { ...process.env };
    for (const key of Object.keys(env)) if (key.toUpperCase().startsWith('GIT_')) delete env[key];
    for (const [key, value] of Object.entries(extraEnv)) {
      if (!ALLOWED_GIT_ENV.has(key)) throw new Error(`Git environment variable is not allowed: ${key}`);
      env[key] = value;
    }
    env.GIT_CONFIG_NOSYSTEM = '1';
    env.GIT_CONFIG_GLOBAL = process.platform === 'win32' ? 'NUL' : os.devNull;
    env.GIT_TERMINAL_PROMPT = '0';
    const noHooks = process.platform === 'win32' ? 'NUL' : os.devNull;
    const noAttributes = process.platform === 'win32' ? 'NUL' : os.devNull;
    const gitArgs = [
      '-c', `core.hooksPath=${noHooks}`,
      '-c', 'protocol.ext.allow=never',
      '-c', 'core.pager=',
      '-c', 'core.fsmonitor=false',
      '-c', `core.attributesFile=${noAttributes}`,
      '-c', 'core.autocrlf=false',
      '-c', 'user.name=React Bits Local Service',
      '-c', 'user.email=local-git-service@localhost',
      ...args,
    ];
    return new Promise((resolve, reject) => {
      try {
        assertPath?.();
      } catch (error) {
        reject(error);
        return;
      }
      const child = spawn(executable, gitArgs, { cwd, shell: false, windowsHide: true, env, stdio: ['ignore', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      let size = 0;
      let timedOut = false;
      let tooLarge = false;
      const timer = setTimeout(() => { timedOut = true; child.kill(); }, timeout);
      const collect = (which, chunk) => {
        size += chunk.length;
        if (size > maxOutput) {
          tooLarge = true;
          child.kill();
          return;
        }
        if (which === 'stdout') stdout += chunk.toString('utf8');
        else stderr += chunk.toString('utf8');
      };
      child.stdout.on('data', (chunk) => collect('stdout', chunk));
      child.stderr.on('data', (chunk) => collect('stderr', chunk));
      child.once('error', (error) => { clearTimeout(timer); reject(error); });
      child.once('close', (code) => {
        clearTimeout(timer);
        if (timedOut) return reject(new Error('Git operation timed out'));
        if (tooLarge) return reject(new Error('Git output exceeded the service limit'));
        if (code === 0) resolve(stdout);
        else reject(new Error(stderr.slice(0, 2000) || `git exited ${code}`));
      });
    });
  })();
}

async function readBody(req, limit=MAX_BODY) {
  const chunks = [];
  let size = 0;
  let tooLarge = false;
  for await (const chunk of req) {
    if (tooLarge) continue;
    size += chunk.length;
    if (size > limit) {
      tooLarge = true;
      chunks.length = 0;
      continue;
    }
    chunks.push(chunk);
  }
  if (tooLarge) throw Object.assign(new Error('Request too large'), { status: 413 });
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
    return JSON.parse(text || '{}');
  } catch {
    throw Object.assign(new Error('Invalid JSON or UTF-8'), { status: 400 });
  }
}

function runIcacls(target, args, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const child = spawn('icacls.exe', [target, ...args], { shell: false, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    const timer = setTimeout(() => child.kill(), timeout);
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8').slice(0, 1000); });
    child.once('error', (error) => { clearTimeout(timer); reject(error); });
    child.once('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(stderr.trim() || 'Unable to secure Git service discovery permissions'));
    });
  });
}

async function windowsUserSid() {
  const result = spawnSync('whoami.exe', ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8', windowsHide: true, shell: false, timeout: 5000 });
  if (result.error || result.status !== 0) throw new Error('Unable to determine the current Windows user for discovery-file permissions');
  const sid = result.stdout.match(/S-1-\d+(?:-\d+)+/i)?.[0];
  if (!sid) throw new Error('Unable to determine the current Windows user for discovery-file permissions');
  return `*${sid}`;
}

export async function secureDiscoveryDirectory(directory, {
  platform = process.platform,
  getUserSid = windowsUserSid,
  setAcl = runIcacls,
} = {}) {
  if (platform !== 'win32') return;
  const sid = await getUserSid();
  await setAcl(directory, ['/inheritance:r', '/grant:r', `${sid}:(OI)(CI)F`]);
}

export async function createGitService({
  root = DEFAULT_ROOT,
  deniedRoot = DENIED_ROOT,
  tempRoot,
  port = 0,
  host = '127.0.0.1',
  git = runGit,
  secureDiscovery = secureDiscoveryDirectory,
} = {}) {
  if (host !== '127.0.0.1') throw new Error('Only 127.0.0.1 is supported');
  const requestedRoot = path.resolve(root);
  const sourcePath = path.resolve(deniedRoot);
  const canonicalSource = await prospectiveRealPath(sourcePath);
  const prospectiveRoot = await prospectiveRealPath(requestedRoot);
  if (pathsOverlap(requestedRoot, sourcePath) || pathsOverlap(prospectiveRoot, canonicalSource)) {
    throw Error('Projects root must not overlap the source repository');
  }
  const canonicalRoot = ensureDirectoryTree(requestedRoot);
  if (pathsOverlap(canonicalRoot, canonicalSource)) throw new Error('Projects root must not overlap the source repository');
  const canonicalRootIdentity = await directoryIdentity(canonicalRoot);
  const withCanonicalRootCwd = (operation) => withDirectoryCwd(
    canonicalRoot,
    canonicalRootIdentity,
    path.parse(canonicalRoot).root,
    operation,
  );

  const registryDirName = '.local-git-service';
  const registryDir = path.join(canonicalRoot, '.local-git-service');
  withCanonicalRootCwd(() => {
    try {
      fsSync.mkdirSync(registryDirName, { mode: 0o700 });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    const stat = fsSync.lstatSync(registryDirName);
    if (!stat.isDirectory() || isReparsePoint(stat)) throw new Error('Project registry directory is invalid');
  });
  const registryDirIdentity = await directoryIdentity(registryDir);
  const withRegistryCwd = (operation) => withCanonicalRootCwd(() => {
    const before = fsSync.lstatSync(registryDirName, { bigint: true });
    if (isReparsePoint(before) || !before.isDirectory() || before.dev !== registryDirIdentity.dev || before.ino !== registryDirIdentity.ino) {
      throw new Error('Project registry directory identity changed');
    }
    process.chdir(registryDirName);
    try {
      const current = fsSync.lstatSync('.', { bigint: true });
      if (isReparsePoint(current) || !current.isDirectory() || current.dev !== registryDirIdentity.dev || current.ino !== registryDirIdentity.ino || !samePath(fsSync.realpathSync.native('.'), registryDir)) {
        throw new Error('Project registry directory changed during access');
      }
      return operation();
    } finally {
      process.chdir('..');
    }
  });
  const registryFileName = 'registry.json';
  let registry = Object.create(null);
  try {
    const registryContents = withRegistryCwd(() => {
      const before = fsSync.lstatSync(registryFileName, { bigint: true });
      if (isReparsePoint(before) || !before.isFile() || before.nlink !== 1n) throw new Error('Project registry file is invalid');
      const noFollow = process.platform === 'win32' ? 0 : (fsSync.constants.O_NOFOLLOW || 0);
      const descriptor = fsSync.openSync(registryFileName, fsSync.constants.O_RDONLY | noFollow);
      try {
        const opened = fsSync.fstatSync(descriptor, { bigint: true });
        if (isReparsePoint(opened) || !opened.isFile() || opened.nlink !== 1n || before.dev !== opened.dev || before.ino !== opened.ino) {
          throw new Error('Project registry file changed while opening');
        }
        return fsSync.readFileSync(descriptor, 'utf8');
      } finally {
        fsSync.closeSync(descriptor);
      }
    });
    const parsed = JSON.parse(registryContents);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid registry shape');
    for (const [id, value] of Object.entries(parsed)) {
      if (!validId(id) || value !== id) throw new Error('Invalid registry entry');
      registry[id] = id;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('Project registry is corrupt');
  }

  const locks = new Set();
  const codes = new Map(), tokens = new Map();
  const prune = map => {for(const [key,exp] of map)if(exp<=Date.now())map.delete(key)};
  const issuePairingCode=()=>{prune(codes);const code=crypto.randomBytes(24).toString('base64url');codes.set(code,Date.now()+TOKEN_TTL);return code};
  const pairCode=issuePairingCode();
  let paired = false;
  let closed = false;
  let privateDirectory = null;
  let registryWrites = Promise.resolve();

  const acquire = (id) => {
    if (locks.has(id)) return null;
    locks.add(id);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      locks.delete(id);
    };
  };
  const saveRegistry = () => {
    const write = registryWrites.catch(() => {}).then(() => {
      const snapshot = JSON.stringify(registry, null, 2);
      withRegistryCwd(() => {
        const tempFile = `.registry-${crypto.randomBytes(8).toString('hex')}.tmp`;
        const descriptor = fsSync.openSync(tempFile, 'wx', 0o600);
        try {
          fsSync.writeFileSync(descriptor, snapshot);
          fsSync.fsyncSync(descriptor);
        } catch (error) {
          fsSync.closeSync(descriptor);
          try { fsSync.unlinkSync(tempFile); } catch {}
          throw error;
        }
        fsSync.closeSync(descriptor);
        try { fsSync.renameSync(tempFile, registryFileName); }
        catch (error) { fsSync.unlinkSync(tempFile); throw error; }
      });
    });
    registryWrites = write;
    return write;
  };

  const removeIncompleteProject = (id, project, projectIdentity) => withCanonicalRootCwd(() => {
    if (!projectIdentity) throw new Error('Incomplete project identity is unavailable; refusing cleanup');
    assertDirectoryIdentity(project, projectIdentity, canonicalRoot);
    const previous = process.cwd();
    const allowedFiles = new Set([...designPaths].map(file => file.split(/[\\/]/).join(path.sep)));
    const allowedDirectories = new Set();
    for (const file of allowedFiles) {
      let parent = path.dirname(file);
      while (parent !== '.') {
        allowedDirectories.add(parent);
        parent = path.dirname(parent);
      }
    }
    process.chdir(id);
    try {
      const current = fsSync.lstatSync('.', { bigint: true });
      if (isReparsePoint(current) || !current.isDirectory() || current.dev !== projectIdentity.dev || current.ino !== projectIdentity.ino || !samePath(fsSync.realpathSync.native('.'), project)) {
        throw new Error('Incomplete project path changed; refusing cleanup');
      }
      const inspectDirectory = (relative = '') => {
        for (const entry of fsSync.readdirSync(relative || '.', { withFileTypes: true })) {
          const entryPath = relative ? path.join(relative, entry.name) : entry.name;
          const stat = fsSync.lstatSync(entryPath, { bigint: true });
          const insideGitMetadata = entryPath === '.git' || entryPath.startsWith('.git' + path.sep);
          if (isReparsePoint(stat) || (!stat.isDirectory() && !stat.isFile()) || (stat.isFile() && stat.nlink !== 1n)) {
            throw new Error('Incomplete project contains an unsafe entry; refusing cleanup');
          }
          if (stat.isDirectory()) {
            if (entryPath !== '.git' && !insideGitMetadata && !allowedDirectories.has(entryPath)) {
              throw new Error('Incomplete project contains an unexpected entry; refusing cleanup');
            }
            inspectDirectory(entryPath);
          } else if (!insideGitMetadata && !allowedFiles.has(entryPath)) {
            throw new Error('Incomplete project contains an unexpected entry; refusing cleanup');
          }
        }
      };
      inspectDirectory();
    } finally {
      process.chdir(previous);
    }
    assertDirectoryIdentity(project, projectIdentity, canonicalRoot);
    const quarantineName = '.failed-' + id + '-' + crypto.randomBytes(8).toString('hex');
    fsSync.renameSync(id, quarantineName);
    const moved = fsSync.lstatSync(quarantineName, { bigint: true });
    if (isReparsePoint(moved) || !moved.isDirectory() || moved.dev !== projectIdentity.dev || moved.ino !== projectIdentity.ino || !samePath(fsSync.realpathSync.native(quarantineName), path.join(canonicalRoot, quarantineName))) {
      throw new Error('Incomplete project changed during quarantine; refusing cleanup');
    }
    fsSync.rmSync(quarantineName, { recursive: true });
  });
  const rejectNestedRepositories = async (base, relative = '') => {
    const currentDir = path.join(base, relative);
    for (const entry of await fs.readdir(currentDir, { withFileTypes: true })) {
      if (entry.name === '.git' && relative) throw Object.assign(new Error('Nested repositories are not allowed'), { status: 400 });
      if (entry.name === '.git' && !relative) continue;
      const full = path.join(currentDir, entry.name);
      const stat = await fs.lstat(full);
      if (isReparsePoint(stat)) throw Object.assign(new Error('Symlink or reparse point is not allowed'), { status: 400 });
      if (entry.isDirectory() && !['node_modules','dist','build','.cache'].includes(entry.name)) await rejectNestedRepositories(base, path.join(relative, entry.name));
    }
  };
  const assertProjectPath = (project, projectIdentity, gitIdentity) => {
    assertDirectoryIdentity(canonicalRoot, canonicalRootIdentity);
    assertDirectoryIdentity(project, projectIdentity, canonicalRoot);
    if (!gitIdentity) return;
    const gitDir = path.join(project, '.git');
    assertDirectoryIdentity(gitDir, gitIdentity, project);
    const config = path.join(gitDir, 'config');
    ensureNoLinksSync(config, project);
    if (!isSafeGitConfig(fsSync.readFileSync(config, 'utf8'))) throw Error('项目含非工作台 Git 配置，已停止操作');
    try {
      fsSync.lstatSync(path.join(gitDir, 'commondir'));
      throw Error('不支持外部 Git worktree');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  };
  const captureProjectPathGuard = async (id, project) => {
    const projectIdentity = await directoryIdentity(project);
    const gitIdentity = await directoryIdentity(path.join(project, '.git'));
    return () => {
      if (registry[id] !== id) throw Object.assign(new Error('Unknown project'), { status: 404 });
      assertProjectPath(project, projectIdentity, gitIdentity);
    };
  };
  const resolveProject = async (id) => {
    if (!validId(id) || registry[id] !== id) throw Object.assign(new Error('Unknown project'), { status: 404 });
    const candidate = path.resolve(canonicalRoot, id);
    if (!inside(canonicalRoot, candidate) || !inside(candidate, path.resolve(candidate, '.'))) throw Object.assign(new Error('Invalid project path'), { status: 400 });
    await ensureNoLinks(candidate, canonicalRoot);
    const real = await fs.realpath(candidate);
    if (!inside(canonicalRoot, real) || !samePath(real, candidate) || pathsOverlap(real, canonicalSource)) {
      throw Object.assign(new Error('Project path denied'), { status: 403 });
    }
    await rejectNestedRepositories(real);
    const gitDir = path.join(real, '.git');
    const stat = await fs.lstat(gitDir).catch(() => null);
    if (!stat || isReparsePoint(stat) || !stat.isDirectory()) throw Object.assign(new Error('Project repository is invalid'), { status: 400 });
    // Do not inherit a relocated worktree, filters or other executable repository settings.
    const cfg=path.join(gitDir,'config');await ensureNoLinks(cfg,real);
    const config=await fs.readFile(cfg,'utf8');
    if(!isSafeGitConfig(config))throw Error('项目含非工作台 Git 配置，已停止操作');
    if(await fs.lstat(path.join(gitDir,'commondir')).catch(()=>null))throw Error('不支持外部 Git worktree');
    return real;
  };
  const currentManagedFiles = async (base) => {
    const files = [];
    for (const rel of ALLOWED_FILES) {
      const absolute = path.resolve(base, rel);
      await ensureNoLinks(absolute, base);
      try {
        const stat = await fs.lstat(absolute);
        if (isReparsePoint(stat) || !stat.isFile() || stat.nlink !== 1) {
          throw Object.assign(new Error(`Managed path is not a regular file: ${rel}`), { status: 400 });
        }
        files.push(rel);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    return files;
  };
  const checkedGit = async (id, expectedPath, args, options) => {
    const currentPath = await resolveProject(id);
    if (!samePath(currentPath, expectedPath)) throw Object.assign(new Error('Project path changed during the operation'), { status: 403 });
    const checksManagedFiles = args[0] === 'status' || args[0] === 'diff';
    if (checksManagedFiles) await currentManagedFiles(currentPath);
    const assertProjectPath = await captureProjectPathGuard(id, currentPath);
    const assertPath = () => {
      assertProjectPath();
      if (checksManagedFiles) assertManagedFilesSync(currentPath);
    };
    return git(currentPath, args, {
      ...options,
      assertPath,
      env: { ...options?.env, GIT_DIR: '.git', GIT_WORK_TREE: '.' },
    });
  };
  const headCommit = async (id, base) => (await checkedGit(id, base, ['rev-parse', '--verify', 'HEAD'])).trim();
  const filesAtCommit = async (id, base, commit) => {
    const output = await checkedGit(id, base, ['ls-tree', '-r', '-z', commit]);
    const files = [];
    for (const record of output.split('\0')) {
      if (!record) continue;
      const tab = record.indexOf('\t');
      if (tab < 0) throw new Error('Invalid Git tree response');
      const [mode] = record.slice(0, tab).split(' ');
      const file = record.slice(tab + 1);
      if (!ALLOWED_FILES.has(file)) continue;
      if (mode !== '100644' && mode !== '100755') throw Object.assign(new Error(`Unsafe managed path in checkpoint: ${file}`), { status: 400 });
      files.push(file);
    }
    return files;
  };
  const checkpointLocked = async (id, message, initial = false) => {
    const projectPath = await resolveProject(id);
    const existingFiles = await currentManagedFiles(projectPath);
    const committedFiles = initial ? [] : await filesAtCommit(id, projectPath, await headCommit(id, projectPath));
    const paths = [...new Set([...committedFiles, ...existingFiles])];
    if (!paths.length) return { created: false, message: 'No controlled files to checkpoint' };

    const indexDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'react-bits-git-index-'));
    const indexFile = path.join(indexDirectory, 'index');
    const indexedGit = (args) => checkedGit(id, projectPath, args, { env: { GIT_INDEX_FILE: indexFile } });
    try {
      await indexedGit(initial ? ['read-tree', '--empty'] : ['read-tree', await headCommit(id, projectPath)]);
      await indexedGit(['add', '-f', '-A', '--', ...paths]);
      const staged = await indexedGit(['diff', '--cached', '--name-only']);
      if (!staged.trim()) return { created: false, message: 'No controlled-file changes' };
      await indexedGit(['commit', '-m', message]);
      await checkedGit(id, projectPath, ['restore', '--source', 'HEAD', '--staged', '--no-overlay', '--', ...paths]);
      return { created: true, initial };
    } finally {
      await fs.rm(indexDirectory, { recursive: true, force: true });
    }
  };

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return json(res, 403, { error: 'Origin denied' });
    if (origin) res.setHeader('access-control-allow-origin', origin);
    res.setHeader('vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type,authorization,x-workbench-design' });
      return res.end();
    }
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (req.method === 'GET' && url.pathname === '/health') return json(res, 200, { ok: true, paired });
      if (req.method === 'POST' && url.pathname === '/pair') {
        const body=await readBody(req);
        prune(codes);
        if(!codes.delete(body.code))return json(res,paired?410:401,{error:'Pairing expired or already used'});
        paired=true;prune(tokens);
        const token=crypto.randomBytes(32).toString('base64url');tokens.set(token,Date.now()+TOKEN_TTL);
        return json(res,200,{token,expiresIn:TOKEN_TTL});
      }
      prune(tokens);
      if (!tokens.has(req.headers.authorization?.replace(/^Bearer /,'')) || !req.headers.authorization?.startsWith('Bearer ')) return json(res,401,{error:'Unauthorized'});
      if (req.method === 'GET' && url.pathname === '/projects') return json(res, 200, { projects: Object.keys(registry) });
      if (req.method === 'POST' && url.pathname === '/projects') {
        const body = await readBody(req,req.headers['x-workbench-design']==='1'?4_100_000:MAX_BODY);
        const generated=body.document?designFiles(body.document):null;
        const id = body.id;
        if (!validId(id) || typeof body.name !== 'string' || body.name.trim().length < 1 || body.name.length > 120) return json(res, 400, { error: 'Invalid project id or name' });
        const release = acquire(id);
        if (!release) return json(res, 409, { error: 'Project is busy' });
        try {
          if (registry[id]) return json(res, 409, { error: 'Project already exists' });
          const project = path.resolve(canonicalRoot, id);
          if (!inside(canonicalRoot, project) || pathsOverlap(project, canonicalSource)) return json(res, 403, { error: 'Project path denied' });
          let createdProject = false;
          let createdProjectIdentity = null;
          let createdResponse;
          try {
            await ensureNoLinks(project, canonicalRoot);
            withCanonicalRootCwd(() => {
              fsSync.mkdirSync(id, { mode: 0o700 });
              createdProject = true;
              createdProjectIdentity = directoryIdentitySync(id);
            });
            await ensureNoLinks(project, canonicalRoot);
            const realProject = await fs.realpath(project);
            if (!samePath(realProject, project) || !inside(canonicalRoot, realProject) || pathsOverlap(realProject, canonicalSource)) throw Object.assign(new Error('Project path denied'), { status: 403 });
            const projectIdentity = await directoryIdentity(project);
            const assertNewProjectPath = () => assertProjectPath(project, projectIdentity);
            await writeDesign(project, {
              '.gitignore': '.local-git-service/\nnode_modules/\ndist/\nbuild/\n.cache/\n',
              'project.json': JSON.stringify({ schemaVersion: 1, id, name: body.name.trim() }, null, 2),
              'manifest.json': JSON.stringify({ schemaVersion: 1, components: [], animations: [] }, null, 2),
              'design.json': JSON.stringify({ schemaVersion: 1, pages: [], bindings: [] }, null, 2),
            }, assertNewProjectPath);
            if (generated) await writeDesign(project, generated, assertNewProjectPath);
            await git(project, ['init', '--initial-branch=main'], { assertPath: assertNewProjectPath });
            registry[id] = id;
            const checkpoint = await checkpointLocked(id, 'Initial design checkpoint', true);
            const readGuard = await captureProjectPathGuard(id, project);
            const design = await readDesign(project, readGuard);
            await saveRegistry();
            createdResponse = { id, checkpoint, ...design };
          } catch (error) {
            delete registry[id];
            if (createdProject) {
              try {
                removeIncompleteProject(id, project, createdProjectIdentity);
              } catch (cleanupError) {
                error.message = error.message + '; partial project cleanup failed: ' + cleanupError.message;
              }
            }
            throw error;
          }
          return json(res, 201, createdResponse);
        } finally { release(); }
      }

      const match = url.pathname.match(/^\/projects\/([a-z0-9-]+)\/(status|diff|log|checkpoint|restore|document)$/);
      if (!match) return json(res, 404, { error: 'Not found' });
      const [, id, action] = match;
      const methods={document:['GET','POST'],log:['GET'],diff:['GET','POST'],status:['GET','POST'],restore:['POST'],checkpoint:['POST']};
      if(!methods[action].includes(req.method))return json(res,405,{error:'Method not allowed'});
      const body = req.method==='POST'? await readBody(req,req.headers['x-workbench-design']==='1'?4_100_000:MAX_BODY):null;
      const release = acquire(id);
      if (!release) return json(res, 409, { error: 'Project is busy' });
      try {
        const cwd = await resolveProject(id);
        const assertProject = await captureProjectPathGuard(id, cwd);
        const readCurrentDesign = () => readDesign(cwd, assertProject);
        if(action==='document' && req.method==='GET')return json(res,200,await readCurrentDesign());
        if(req.method==='POST' && action==='document' && !body?.document)return json(res,400,{error:'Missing design'});
        if(action==='restore' && (typeof body?.commit!=='string'||!/^[a-f0-9]{7,40}$/.test(body.commit)))return json(res,400,{error:'Invalid commit'});
        if(body?.expected!==undefined && body.expected!==(await readCurrentDesign()).revision)return json(res,409,{error:'磁盘设计已变化；请先载入磁盘版本'});
        if(body?.document){
          if(typeof body.expected!=='string'||body.expected!==(await readCurrentDesign()).revision)return json(res,409,{error:'磁盘设计已变化，请重新载入工程'});
          await writeDesign(cwd,designFiles(body.document),assertProject);
        }
        if(action==='document' && req.method==='POST')return json(res,200,await readCurrentDesign());
        if (action === 'status' && (req.method === 'GET'||body?.document)) {
          return json(res, 200, { ...(body?.document?await readCurrentDesign():{}), status: await checkedGit(id, cwd, ['status', '--short', '--untracked-files=all', '--', ...managedPathArgs]) });
        }
        if (action === 'diff' && (req.method === 'GET'||body?.document)) {
          return json(res, 200, { ...(body?.document?await readCurrentDesign():{}), diff: await checkedGit(id, cwd, ['diff', 'HEAD', '--no-ext-diff', '--no-textconv', '--', ...managedPathArgs]) });
        }
        if (action === 'log' && req.method === 'GET') return json(res, 200, { log: await checkedGit(id, cwd, ['log', '-10', '--format=%H%x09%h%x09%s']) });
        if (action === 'checkpoint' && req.method === 'POST') {
          const message = typeof body.message === 'string' ? body.message.slice(0, 120).replace(/[\r\n\0]/g, ' ').trim() : 'Design checkpoint';
          return json(res,200,{...await checkpointLocked(id,message||'Design checkpoint'),...await readCurrentDesign()});
        }
        if (action === 'restore' && req.method === 'POST') {
          if (typeof body.commit !== 'string' || !/^[a-f0-9]{7,40}$/.test(body.commit)) return json(res, 400, { error: 'Invalid commit' });
          const requestedCommit = (await checkedGit(id, cwd, ['rev-parse', '--verify', `${body.commit}^{commit}`]).catch(() => '')).trim();
          if (!/^[a-f0-9]{40}$/i.test(requestedCommit)) return json(res, 404, { error: 'Checkpoint not found' });
          const targetFiles = await filesAtCommit(id, cwd, requestedCommit);
          const before = await checkpointLocked(id, 'Pre-restore protection checkpoint');
          const currentChanges = await checkedGit(id, cwd, ['status', '--porcelain', '--untracked-files=all', '--', ...managedPathArgs]);
          if (!before.created && currentChanges.trim()) throw new Error('Unable to protect current controlled files');
          const headFiles = await filesAtCommit(id, cwd, await headCommit(id, cwd));
          const presentFiles = await currentManagedFiles(cwd);
          const restorePaths = [...new Set([...headFiles, ...targetFiles, ...presentFiles])];
          if (restorePaths.length) {
            await checkedGit(id, cwd, ['restore', '--source', requestedCommit, '--worktree', '--no-overlay', '--', ...restorePaths]);
          }
          const afterFiles = new Set(await currentManagedFiles(cwd));
          for (const file of targetFiles) if (!afterFiles.has(file)) throw new Error(`Restore did not materialize ${file}`);
          for (const file of restorePaths) if (!targetFiles.includes(file) && afterFiles.has(file)) throw new Error(`Restore did not remove ${file}`);
          return json(res, 200, { restored: true, protectionCheckpoint: before.created, ...await readCurrentDesign() });
        }
        return json(res, 405, { error: 'Method not allowed' });
      } finally { release(); }
    } catch (error) {
      if (!res.headersSent) json(res, error.status || 400, { error: error.message });
      else res.destroy();
    }
  });

  try {
    const listen=p=>new Promise((resolve,reject)=>{const fail=e=>reject(e);server.once('error',fail);server.listen(p,host,()=>{server.off('error',fail);resolve()})});
    try{await listen(port)}catch(e){if(!port||e.code!=='EADDRINUSE')throw e;await listen(0)}
    const address = server.address();
    let privateTemp = tempRoot || (process.platform === 'win32'
      ? process.env.TEMP || process.env.TMP || path.join(os.homedir(), 'AppData', 'Local', 'Temp')
      : os.tmpdir());
    await fs.mkdir(privateTemp, { recursive: true });
    privateTemp = await fs.realpath(privateTemp);
    if (process.platform === 'win32') {
      const profile = await fs.realpath(os.homedir());
      if (!inside(profile, privateTemp)) throw new Error('Discovery file temp directory must be inside the current user profile');
      await ensureNoLinks(privateTemp, profile);
    }
    privateDirectory = await fs.mkdtemp(path.join(privateTemp, 'react-bits-git-'));
    const discoveryPath = path.join(privateDirectory, 'connection.json');
    await secureDiscovery(privateDirectory);
    await fs.writeFile(discoveryPath, JSON.stringify({ url: `http://127.0.0.1:${address.port}`, pairingCode: pairCode, pid: process.pid }), { mode: 0o600, flag: 'wx' });
    return {
      port: address.port,
      discoveryPath,
      issuePairingCode,
      async close() {
        if (closed) return;
        closed = true;
        await new Promise((resolve) => server.close(resolve));
        await fs.rm(privateDirectory, { recursive: true, force: true });
      },
    };
  } catch (error) {
    await new Promise((resolve) => server.close(() => resolve())).catch(() => {});
    if (privateDirectory) await fs.rm(privateDirectory, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createGitService().then((service) => {
    console.log(`Local Git service listening on 127.0.0.1:${service.port}`);
    const stop = () => service.close().finally(() => process.exit(0));
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  }).catch((error) => { console.error(error); process.exitCode = 1; });
}
