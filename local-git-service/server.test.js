import test from 'node:test';
import process from 'node:process';
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createGitService, runGit, secureDiscoveryDirectory } from './server.js';
import { withProjectCwd } from './design.js';

async function fixture(t, { git = runGit } = {}) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-git-test-'));
  const source = path.join(temp, 'source');
  await fs.mkdir(source);
  const service = await createGitService({ root: path.join(temp, 'projects'), deniedRoot: source, tempRoot: temp, git });
  const discovery = JSON.parse(await fs.readFile(service.discoveryPath, 'utf8'));
  let token;
  const request = async (route, { method = 'GET', body, rawBody, origin } = {}) => {
    const payload = rawBody !== undefined ? rawBody : body === undefined ? undefined : JSON.stringify(body);
    const response = await fetch(`${discovery.url}${route}`, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(payload !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(origin ? { origin } : {}),
      },
      body: payload,
    });
    return { status: response.status, body: await response.json() };
  };
  const pair = async () => {
    const response = await request('/pair', { method: 'POST', body: { code: discovery.pairingCode } });
    if (response.status === 200) token = response.body.token;
    return response;
  };
  const createProject = async (id, name = id) => request('/projects', { method: 'POST', body: { id, name } });
  t.after(async () => {
    await service.close();
    await fs.rm(temp, { recursive: true, force: true });
  });
  return { temp, source, service, discovery, request, pair, createProject };
}

function git(project, args) {
  return execFileSync('git', args, { cwd: project, encoding: 'utf8', windowsHide: true }).trim();
}

async function makePairedProject(f, id = 'demo-project') {
  const paired = await f.pair();
  assert.equal(paired.status, 200);
  const created = await f.createProject(id, 'Demo');
  assert.equal(created.status, 201, JSON.stringify(created.body));
  return path.join(f.temp, 'projects', id);
}

test('creates nested projects roots and reloads the registry after restart', async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-git-root-registry-'));
  const source = path.join(temp, 'source');
  const root = path.join(temp, 'new-parent', 'nested', 'projects');
  await fs.mkdir(source);
  let service = await createGitService({ root, deniedRoot: source, tempRoot: temp });
  t.after(async () => {
    await service.close();
    await fs.rm(temp, { recursive: true, force: true });
  });

  const connect = async () => {
    const discovery = JSON.parse(await fs.readFile(service.discoveryPath, 'utf8'));
    let token;
    const request = async (route, { method = 'GET', body } = {}) => {
      const response = await fetch(discovery.url + route, {
        method,
        headers: {
          ...(token ? { authorization: 'Bearer ' + token } : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    };
    const paired = await request('/pair', { method: 'POST', body: { code: discovery.pairingCode } });
    assert.equal(paired.status, 200);
    token = paired.body.token;
    return request;
  };

  assert.equal(await fs.stat(root).then(stat => stat.isDirectory()), true);
  let request = await connect();
  const created = await request('/projects', { method: 'POST', body: { id: 'persisted-project', name: 'Persisted' } });
  assert.equal(created.status, 201, JSON.stringify(created.body));

  await service.close();
  service = await createGitService({ root, deniedRoot: source, tempRoot: temp });
  request = await connect();
  const projects = await request('/projects');
  assert.equal(projects.status, 200);
  assert.deepEqual(projects.body.projects, ['persisted-project']);
});

test('health is available without pairing; origin is restricted', async (t) => {
  const f = await fixture(t);
  assert.equal((await f.request('/health')).body.ok, true);
  assert.equal((await f.request('/health', { origin: 'https://evil.example' })).status, 403);
});

test('Git runner rejects commands outside the helper allowlist', async () => {
  await assert.rejects(runGit(process.cwd(), ['checkout', 'HEAD']), /Git operation is not allowed/);
  await assert.rejects(runGit(process.cwd(), ['symbolic-ref', 'HEAD']), /Git operation is not allowed/);
});

test('Git runner strips inherited Git config and rejects caller-provided config variables', async (t) => {
  const f = await fixture(t);
  const project = await makePairedProject(f, 'git-env-isolation');
  await fs.writeFile(path.join(project, 'untracked.txt'), 'status output');

  const configKeys = ['GIT_CONFIG_COUNT', 'GIT_CONFIG_KEY_0', 'GIT_CONFIG_VALUE_0'];
  const previousValues = new Map(configKeys.map((key) => [key, process.env[key]]));
  try {
    process.env.GIT_CONFIG_COUNT = '1';
    process.env.GIT_CONFIG_KEY_0 = 'color.status';
    process.env.GIT_CONFIG_VALUE_0 = 'always';

    const status = await runGit(project, ['status', '--short']);
    assert.match(status, /untracked\.txt/);
    assert.equal(status.includes('\u001b['), false);
    await assert.rejects(
      runGit(project, ['status', '--short'], {
        env: {
          GIT_CONFIG_COUNT: '1',
          GIT_CONFIG_KEY_0: 'color.status',
          GIT_CONFIG_VALUE_0: 'always',
        },
      }),
      /Git environment variable is not allowed/,
    );
  } finally {
    for (const key of configKeys) {
      const value = previousValues.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('projects with included Git configuration are rejected before Git runs', async (t) => {
  const f = await fixture(t);
  const project = await makePairedProject(f, 'git-config-include');
  const includedConfig = path.join(f.temp, 'included-git-config');
  await fs.writeFile(includedConfig, '[color]\n\tstatus = always\n');
  await fs.appendFile(
    path.join(project, '.git', 'config'),
    `\n[include]\n\tpath = ${includedConfig}\n`,
  );

  const response = await f.request('/projects/git-config-include/status');

  assert.equal(response.status, 400);
  assert.match(response.body.error, /非工作台 Git 配置/);
});

test('filesystem work remains anchored to the validated directory during path replacement', async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-git-cwd-anchor-'));
  const project = path.join(temp, 'project');
  const displaced = path.join(temp, 'project-displaced');
  const source = path.join(temp, 'source');
  await fs.mkdir(project);
  await fs.mkdir(source);
  await fs.writeFile(path.join(source, 'sentinel.txt'), 'source stays unchanged');
  t.after(async () => fs.rm(temp, { recursive: true, force: true }));

  const projectIdentity = await fs.stat(project, { bigint: true });
  let moved = false;
  let linked = false;
  let renameError = null;
  withProjectCwd(project, () => {
    const current = fsSync.statSync(project, { bigint: true });
    assert.equal(current.dev, projectIdentity.dev);
    assert.equal(current.ino, projectIdentity.ino);
  }, () => {
    try {
      fsSync.renameSync(project, displaced);
      moved = true;
      fsSync.symlinkSync(source, project, process.platform === 'win32' ? 'junction' : 'dir');
      linked = true;
    } catch (error) {
      renameError = error.code;
    }
    fsSync.writeFileSync('anchored.txt', 'written through the pinned cwd');
  });

  assert.equal(await fs.readFile(path.join(source, 'sentinel.txt'), 'utf8'), 'source stays unchanged');
  if (moved) {
    assert.equal(linked, true);
    assert.equal(await fs.readFile(path.join(displaced, 'anchored.txt'), 'utf8'), 'written through the pinned cwd');
    await fs.unlink(project);
    await fs.rename(displaced, project);
  } else {
    assert.equal(process.platform, 'win32');
    assert.equal(renameError, 'EBUSY');
    assert.equal(await fs.readFile(path.join(project, 'anchored.txt'), 'utf8'), 'written through the pinned cwd');
  }
});

test('Windows discovery protection removes inherited ACLs and grants only the current SID', async () => {
  const calls = [];
  await secureDiscoveryDirectory('C:\\private\\discovery', {
    platform: 'win32',
    getUserSid: async () => '*S-1-5-21-123-456-789-1001',
    setAcl: async (...args) => calls.push(args),
  });
  assert.deepEqual(calls, [[
    'C:\\private\\discovery',
    ['/inheritance:r', '/grant:r', '*S-1-5-21-123-456-789-1001:(OI)(CI)F'],
  ]]);
});

test('discovery permission failure aborts startup and removes the pairing directory', async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-git-acl-'));
  const source = path.join(temp, 'source');
  const discoveryDirectories = [];
  await fs.mkdir(source);
  t.after(() => fs.rm(temp, { recursive: true, force: true }));

  await assert.rejects(
    createGitService({
      root: path.join(temp, 'projects'),
      deniedRoot: source,
      tempRoot: temp,
      secureDiscovery: async (directory) => {
        discoveryDirectories.push(directory);
        throw new Error('synthetic ACL failure');
      },
    }),
    /synthetic ACL failure/,
  );
  assert.equal(discoveryDirectories.length, 1);
  await assert.rejects(fs.stat(discoveryDirectories[0]), { code: 'ENOENT' });
  assert.deepEqual((await fs.readdir(temp)).filter((name) => name.startsWith('react-bits-git-')), []);
});

test('Windows discovery directory ACL grants only the current user', { skip: process.platform !== 'win32' }, async (t) => {
  const f = await fixture(t);
  const directory = path.dirname(f.service.discoveryPath);
  const acl = execFileSync('icacls.exe', [directory], { encoding: 'utf8', windowsHide: true });
  const permissions = acl.split(/\r?\n/).filter((line) => /:\(OI\)\(CI\)\(F\)/i.test(line));
  assert.equal(permissions.length, 1, acl);
  assert.doesNotMatch(permissions[0], /\(I\)/i, acl);
});

test('pairing is one-time and project creation makes an initial checkpoint', async (t) => {
  const f = await fixture(t);
  assert.equal((await f.request('/projects')).status, 401);
  const paired = await f.pair();
  assert.equal(paired.status, 200);
  assert.equal((await f.request('/pair', { method: 'POST', body: { code: f.discovery.pairingCode } })).status, 410);
  const created = await f.createProject('demo-project', 'Demo');
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.checkpoint.created, true);
  const log = await f.request('/projects/demo-project/log');
  assert.match(log.body.log, /Initial design checkpoint/);
});

test('failed initial checkpoint removes the partial project so the same ID can be retried', async (t) => {
  let failInitialCommit = true;
  const flakyGit = async (cwd, args, options) => {
    if (failInitialCommit && args[0] === 'commit' && args[2] === 'Initial design checkpoint') {
      failInitialCommit = false;
      throw new Error('synthetic initial checkpoint failure');
    }
    return runGit(cwd, args, options);
  };
  const f = await fixture(t, { git: flakyGit });
  await f.pair();
  const id = 'retry-project';
  const project = path.join(f.temp, 'projects', id);

  const failed = await f.createProject(id, 'Retry me');
  assert.equal(failed.status, 400);
  assert.match(failed.body.error, /synthetic initial checkpoint failure/);
  assert.deepEqual((await f.request('/projects')).body.projects, []);
  await assert.rejects(fs.stat(project), { code: 'ENOENT' });

  const retried = await f.createProject(id, 'Retry me');
  assert.equal(retried.status, 201, JSON.stringify(retried.body));
  assert.equal(retried.body.checkpoint.created, true);
  assert.deepEqual((await f.request('/projects')).body.projects, [id]);
});

test('failed creation refuses to delete unexpected files added to its partial project', async (t) => {
  const unsafeFile = path.join('app', 'src', 'user-data.txt');
  const contaminatedGit = async (cwd, args, options) => {
    if (args[0] === 'commit' && args[2] === 'Initial design checkpoint') {
      await fs.mkdir(path.dirname(path.join(cwd, unsafeFile)), { recursive: true });
      await fs.writeFile(path.join(cwd, unsafeFile), 'preserve this data');
      throw new Error('synthetic initial checkpoint failure');
    }
    return runGit(cwd, args, options);
  };
  const f = await fixture(t, { git: contaminatedGit });
  await f.pair();
  const id = 'keep-unexpected-data';
  const project = path.join(f.temp, 'projects', id);

  const failed = await f.createProject(id, 'Keep data');

  assert.equal(failed.status, 400);
  assert.match(failed.body.error, /partial project cleanup failed: Incomplete project contains an unexpected entry/);
  assert.equal(await fs.readFile(path.join(project, unsafeFile), 'utf8'), 'preserve this data');
  assert.deepEqual((await f.request('/projects')).body.projects, []);
});

test('checkpoints isolate the Git index and ignore arbitrary files', async (t) => {
  const f = await fixture(t);
  const project = await makePairedProject(f, 'safe-project');
  const designPath = path.join(project, 'design.json');
  await fs.writeFile(path.join(project, 'private.txt'), 'must not be committed');
  await fs.mkdir(path.join(project, 'app', 'src'), { recursive: true });
  const userAppPath = path.join(project, 'app', 'src', 'App.jsx');
  await fs.writeFile(userAppPath, 'export default function UserApp() { return null; }');
  git(project, ['add', 'private.txt']);
  await fs.writeFile(designPath, '{"schemaVersion":1,"pages":[1]}');
  const checkpoint = await f.request('/projects/safe-project/checkpoint', { method: 'POST', body: { message: 'controlled change' } });
  assert.equal(checkpoint.status, 200, JSON.stringify(checkpoint.body));
  assert.equal(checkpoint.body.created, true);
  const files = git(project, ['ls-tree', '-r', '--name-only', 'HEAD']).split(/\r?\n/);
  assert.ok(files.includes('design.json'));
  assert.ok(!files.includes('private.txt'));
  assert.ok(!files.includes('app/src/App.jsx'));
  assert.match(git(project, ['status', '--short']), /A\x20{2}private\.txt/);
  assert.equal((await f.request('/projects/safe-project/status')).body.status.trim(), '');
  const commit = (await f.request('/projects/safe-project/log')).body.log.split('\t')[0];
  await fs.writeFile(designPath, '{"schemaVersion":1,"pages":[2]}');
  await fs.writeFile(userAppPath, 'export default function UserApp() { return <p>user edit</p>; }');
  const restored = await f.request('/projects/safe-project/restore', { method: 'POST', body: { commit } });
  assert.equal(restored.status, 200, JSON.stringify(restored.body));
  assert.equal(restored.body.protectionCheckpoint, true);
  assert.equal(JSON.parse(await fs.readFile(designPath, 'utf8')).pages[0], 1);
  assert.equal(await fs.readFile(path.join(project, 'private.txt'), 'utf8'), 'must not be committed');
  assert.match(await fs.readFile(userAppPath, 'utf8'), /user edit/);
  assert.match(git(project, ['status', '--short']), /A\x20{2}private\.txt/);
});

test('status and diff refuse managed files hard-linked outside the project', async (t) => {
  const f = await fixture(t);
  const project = await makePairedProject(f, 'managed-hardlink');
  const externalFile = path.join(f.temp, 'external-project-data.txt');
  const managedFile = path.join(project, 'project.json');
  await fs.writeFile(externalFile, 'private data outside the project\n');
  await fs.rm(managedFile);
  await fs.link(externalFile, managedFile);
  assert.equal((await fs.stat(managedFile)).nlink, 2);

  for (const action of ['status', 'diff']) {
    const response = await f.request(`/projects/managed-hardlink/${action}`);
    assert.equal(response.status, 400, JSON.stringify(response.body));
    assert.match(response.body.error, /Managed path is not a regular file/);
    assert.equal(JSON.stringify(response.body).includes('private data outside the project'), false);
  }
});

test('diff rechecks managed files immediately before spawning Git', async (t) => {
  let armed = false;
  let externalFile;
  const racingGit = async (cwd, args, options) => {
    if (armed && args[0] === 'diff') {
      armed = false;
      await fs.rename(path.join(cwd, 'project.json'), path.join(cwd, 'project-original.json'));
      await fs.link(externalFile, path.join(cwd, 'project.json'));
    }
    return runGit(cwd, args, options);
  };
  const f = await fixture(t, { git: racingGit });
  const project = await makePairedProject(f, 'managed-hardlink-race');
  externalFile = path.join(f.temp, 'external-race-data.txt');
  await fs.writeFile(externalFile, 'private data injected after validation\n');
  armed = true;

  const response = await f.request('/projects/managed-hardlink-race/diff');

  assert.equal(response.status, 400, JSON.stringify(response.body));
  assert.match(response.body.error, /Managed path is not a regular file/);
  assert.equal(JSON.stringify(response.body).includes('private data injected after validation'), false);
  assert.equal(await fs.readFile(path.join(project, 'project-original.json'), 'utf8').then(Boolean), true);
});

test('invalid restore targets do not create a protection checkpoint or mutate the worktree', async (t) => {
  const f = await fixture(t);
  const project = await makePairedProject(f, 'restore-invalid-target');
  const baseline = (await f.request('/projects/restore-invalid-target/log')).body.log.split('\t')[0];
  const designPath = path.join(project, 'design.json');
  const changedDesign = '{"schemaVersion":1,"pages":["unsaved"]}';
  await fs.writeFile(designPath, changedDesign);

  const response = await f.request('/projects/restore-invalid-target/restore', {
    method: 'POST',
    body: { commit: '0'.repeat(40) },
  });

  assert.equal(response.status, 404);
  assert.equal((await f.request('/projects/restore-invalid-target/log')).body.log.split('\t')[0], baseline);
  assert.match((await f.request('/projects/restore-invalid-target/status')).body.status, /design\.json/);
  assert.equal(await fs.readFile(designPath, 'utf8'), changedDesign);
});

test('unsafe managed entries are rejected before a restore protection checkpoint', async (t) => {
  const f = await fixture(t);
  const project = await makePairedProject(f, 'restore-unsafe-tree');
  const baseline = (await f.request('/projects/restore-unsafe-tree/log')).body.log.split('\t')[0];
  const designPath = path.join(project, 'design.json');
  const changedDesign = '{"schemaVersion":1,"pages":["keep-me"]}';
  await fs.writeFile(designPath, changedDesign);

  const blob = execFileSync('git', ['hash-object', '-w', '--stdin'], {
    cwd: project,
    input: '../../outside-project',
    encoding: 'utf8',
    windowsHide: true,
  }).trim();
  git(project, ['update-index', '--add', '--cacheinfo', '120000', blob, 'component-library/manifest.json']);
  const tree = git(project, ['write-tree']);
  const unsafeCommit = execFileSync('git', [
    '-c', 'user.name=Fixture', '-c', 'user.email=fixture@localhost',
    'commit-tree', tree, '-p', baseline, '-m', 'unsafe managed file mode'
  ], { cwd: project, encoding: 'utf8', windowsHide: true }).trim();

  const response = await f.request('/projects/restore-unsafe-tree/restore', {
    method: 'POST',
    body: { commit: unsafeCommit },
  });

  assert.equal(response.status, 400);
  assert.match(response.body.error, /Unsafe managed path/);
  assert.equal((await f.request('/projects/restore-unsafe-tree/log')).body.log.split('\t')[0], baseline);
  assert.equal(await fs.readFile(designPath, 'utf8'), changedDesign);
});

test('restore removes managed files absent from the selected checkpoint', async (t) => {
  const f = await fixture(t);
  const project = await makePairedProject(f, 'restore-delete');
  const baseline = (await f.request('/projects/restore-delete/log')).body.log.split('\t')[0];
  await fs.mkdir(path.join(project, 'component-library'));
  await fs.writeFile(path.join(project, 'component-library', 'manifest.json'), '{"components":[]}');
  const checkpoint = await f.request('/projects/restore-delete/checkpoint', { method: 'POST', body: { message: 'add manifest' } });
  assert.equal(checkpoint.body.created, true);
  assert.equal(await fs.stat(path.join(project, 'component-library', 'manifest.json')).then(() => true), true);
  const restored = await f.request('/projects/restore-delete/restore', { method: 'POST', body: { commit: baseline } });
  assert.equal(restored.status, 200, JSON.stringify(restored.body));
  await assert.rejects(fs.stat(path.join(project, 'component-library', 'manifest.json')), { code: 'ENOENT' });
});

test('restore holds the per-project lock through protection checkpoint and checkout', async (t) => {
  let pauseProtection = false;
  let enteredResolve;
  let releaseResolve;
  const entered = new Promise((resolve) => { enteredResolve = resolve; });
  const gate = new Promise((resolve) => { releaseResolve = resolve; });
  const delayedGit = async (cwd, args, options) => {
    if (pauseProtection && args[0] === 'commit' && args[2] === 'Pre-restore protection checkpoint') {
      pauseProtection = false;
      enteredResolve();
      await gate;
    }
    return runGit(cwd, args, options);
  };
  const f = await fixture(t, { git: delayedGit });
  const project = await makePairedProject(f, 'restore-lock');
  const baseline = (await f.request('/projects/restore-lock/log')).body.log.split('\t')[0];
  await fs.writeFile(path.join(project, 'design.json'), '{"schemaVersion":1,"pages":[1]}');
  const changed = await f.request('/projects/restore-lock/checkpoint', { method: 'POST', body: {} });
  assert.equal(changed.body.created, true);
  await fs.writeFile(path.join(project, 'design.json'), '{"schemaVersion":1,"pages":[2]}');
  pauseProtection = true;
  const restoring = f.request('/projects/restore-lock/restore', { method: 'POST', body: { commit: baseline } });
  try {
    await entered;
    const concurrent = await f.request('/projects/restore-lock/checkpoint', { method: 'POST', body: {} });
    assert.equal(concurrent.status, 409);
  } finally {
    releaseResolve();
  }
  const restored = await restoring;
  assert.equal(restored.status, 200, JSON.stringify(restored.body));
});

test('canonical source and project junction aliases are rejected', async (t) => {
  const f = await fixture(t);
  const project = await makePairedProject(f, 'alias-project');
  await fs.rm(project, { recursive: true, force: true });
  try {
    await fs.symlink(f.source, project, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (error) {
    t.skip(`Directory junction/symlink is unavailable: ${error.code || error.message}`);
    return;
  }
  const denied = await f.request('/projects/alias-project/status');
  assert.notEqual(denied.status, 200);

  const alias = path.join(f.temp, 'projects-alias');
  await fs.symlink(f.source, alias, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(
    createGitService({ root: alias, deniedRoot: f.source, tempRoot: f.temp }),
    /overlap the source repository/,
  );
  const nested = path.join(alias, 'unwanted-projects-root');
  await assert.rejects(
    createGitService({ root: nested, deniedRoot: f.source, tempRoot: f.temp }),
    /overlap the source repository/,
  );
  await assert.rejects(fs.stat(path.join(f.source, 'unwanted-projects-root')), { code: 'ENOENT' });
});

test('a project replaced by a source junction after validation is rejected before Git starts', async (t) => {
  let armed = false;
  let raced = false;
  let projectPath;
  let displacedPath;
  let sourcePath;
  const racingGit = async (cwd, args, options) => {
    if (armed && !raced && args[0] === 'commit') {
      raced = true;
      displacedPath = `${projectPath}.displaced`;
      let moved = false;
      let linked = false;
      try {
        await fs.rename(projectPath, displacedPath);
        moved = true;
        await fs.symlink(sourcePath, projectPath, process.platform === 'win32' ? 'junction' : 'dir');
        linked = true;
        return await runGit(cwd, args, options);
      } finally {
        if (linked) await fs.unlink(projectPath);
        if (moved) await fs.rename(displacedPath, projectPath);
      }
    }
    return runGit(cwd, args, options);
  };
  const f = await fixture(t, { git: racingGit });
  sourcePath = f.source;
  git(sourcePath, ['init', '--initial-branch=main']);
  git(sourcePath, ['config', 'user.name', 'Source Repository']);
  git(sourcePath, ['config', 'user.email', 'source@example.test']);
  await fs.writeFile(path.join(sourcePath, 'project.json'), '{"source":"keep"}');
  git(sourcePath, ['add', 'project.json']);
  git(sourcePath, ['commit', '-m', 'source baseline']);
  const sourceHead = git(sourcePath, ['rev-parse', 'HEAD']);

  projectPath = await makePairedProject(f, 'race-project');
  await fs.writeFile(path.join(projectPath, 'project.json'), '{"schemaVersion":1,"changed":true}');
  armed = true;
  const response = await f.request('/projects/race-project/checkpoint', { method: 'POST', body: {} });
  armed = false;

  assert.equal(raced, true);
  assert.equal(response.status, 400, JSON.stringify(response.body));
  assert.match(response.body.error, /Symlink or reparse point is not allowed/);
  assert.equal(git(sourcePath, ['rev-parse', 'HEAD']), sourceHead);
  assert.equal(git(sourcePath, ['status', '--short']), '');
  assert.equal(JSON.parse(await fs.readFile(path.join(projectPath, 'project.json'), 'utf8')).changed, true);
});

test('dynamic ports do not collide and shutdown removes the discovery directory', async (t) => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'rb-git-ports-'));
  const first = await createGitService({ root: path.join(temp, 'projects-a'), deniedRoot: path.join(temp, 'source-a'), tempRoot: temp });
  const second = await createGitService({ root: path.join(temp, 'projects-b'), deniedRoot: path.join(temp, 'source-b'), tempRoot: temp });
  assert.notEqual(first.port, second.port);
  const discoveryDirectory = path.dirname(first.discoveryPath);
  await first.close();
  await assert.rejects(fs.stat(discoveryDirectory), { code: 'ENOENT' });
  await second.close();
  await fs.rm(temp, { recursive: true, force: true });
  t.after(async () => { await first.close(); await second.close(); });
});

test('invalid ids, oversized bodies, and unknown routes are rejected', async (t) => {
  const f = await fixture(t);
  await f.pair();
  assert.equal((await f.createProject('../outside', 'Bad')).status, 400);
  const oversized = await f.request('/projects', { method: 'POST', rawBody: `{"id":"x","name":"${'a'.repeat(17000)}"}` });
  assert.equal(oversized.status, 413);
  assert.equal((await f.request('/not-a-route')).status, 404);
});

test('request JSON rejects invalid UTF-8 instead of replacing project names', async (t) => {
  const f = await fixture(t);
  await f.pair();
  const body = Buffer.concat([
    Buffer.from('{"id":"invalid-utf8","name":"'),
    Buffer.from([0xff]),
    Buffer.from('"}')
  ]);

  const response = await f.request('/projects', { method: 'POST', rawBody: body });

  assert.equal(response.status, 400);
  await assert.rejects(fs.stat(path.join(f.temp, 'projects', 'invalid-utf8')), { code: 'ENOENT' });
});

test('project document reads reject invalid UTF-8 instead of returning replacement characters', async (t) => {
  const f = await fixture(t);
  const project = await makePairedProject(f);
  const content = Buffer.concat([
    Buffer.from('{"schemaVersion":2,"journal":[{"type":"start","name":"'),
    Buffer.from([0xff]),
    Buffer.from('","projectType":"作品集"}]}')
  ]);
  await fs.writeFile(path.join(project, 'project.json'), content);

  const response = await f.request('/projects/demo-project/document');

  assert.equal(response.status, 400);
  assert.match(response.body.error, /UTF-8/);
});
