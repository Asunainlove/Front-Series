/* eslint-env node */
import assert from 'node:assert/strict';
import { CURRENT_DRAFT_KEY, MIRROR_KEY, pendingKey } from '../src/tools/asset-wizard/draftSnapshots.js';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const gallery = (page, name) => page.getByRole('region', { name, exact: true });
const home = page => page.getByRole('link', { name: 'Front-Series 设计工作台主页', exact: true });

async function startProject(page, name, status = '已保存到此浏览器') {
  await page.locator('.wb-project-name input').fill(name);
  await page.getByRole('radio', { name: '选择项目类型：创意工作室', exact: true }).check();
  await button(page, '进入组件选择 →').click();
  await gallery(page, '组件画廊').waitFor();
  await page.getByText(status, { exact: true }).waitFor();
}

export async function verifyDraftReopen(page) {
  const name = '独立草稿版本';
  await startProject(page, name);
  // Only the reload pointer fails to update. The project row in IndexedDB is newer.
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('Storage full', 'QuotaExceededError');
    };
  });
  await button(page, '明确跳过此阶段 →').click();
  await gallery(page, '动效画廊').waitFor();
  await page.getByText('已备份到本地草稿', { exact: true }).waitFor();
  assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).stage, MIRROR_KEY), 1);
  await page.reload();
  const project = page.locator('.wb-project-open').filter({ hasText: name });
  await project.click();
  await page.locator('.wb-gallery-grid').waitFor();
  assert.ok(
    await gallery(page, '动效画廊').isVisible(),
    'opening from the shelf must not overwrite the newer IndexedDB draft with the old reload pointer'
  );
}

export async function verifyUndoToEmpty(page) {
  const name = '撤销到空白';
  await startProject(page, name);
  await rejectArchiveWrites(page);
  await button(page, '撤销').click();
  await page.locator('.wb-setup').waitFor();
  await home(page).click();
  await page.reload();
  await page.getByRole('heading', { name: '我的项目', exact: true }).waitFor();
  const project = page.locator('.wb-project-open');
  await project.first().waitFor();
  assert.equal(
    await project.filter({ hasText: name }).count(),
    0,
    'undoing Start must not resurrect the named project on reopen'
  );
  await project.first().click();
  await page.locator('.wb-setup').waitFor();
  assert.equal(await page.locator('.wb-project-name input').inputValue(), '');
}

export async function verifyReadOnlyReopen(page) {
  const name = '只读重开';
  await startProject(page, name);
  const version = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)).snapshotVersion, MIRROR_KEY);
  const before = await version();
  await home(page).click();
  const open = () => page.locator('.wb-project-open').filter({ hasText: name }).click();
  await open();
  await page.getByText('已保存到此浏览器', { exact: true }).waitFor();
  await home(page).click();
  assert.equal(await version(), before, 'a read-only open does not write a new snapshot');
  await open();
  await button(page, '明确跳过此阶段 →').click();
  await home(page).click();
  await page.locator('.wb-project-open').filter({ hasText: name }).waitFor();
  assert.ok((await version()) > before, 'editing after a read-only open still persists');
}

async function rejectArchiveWrites(page) {
  await page.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args) {
      if (args[1] === 'readwrite') throw new DOMException('Storage full', 'QuotaExceededError');
      return transaction.apply(this, args);
    };
  });
}

export async function verifyLocalOnlyReopen(page) {
  const name = '本机快照恢复';
  await startProject(page, name);
  const id = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).workspaceId, MIRROR_KEY);
  await rejectArchiveWrites(page);
  await button(page, '明确跳过此阶段 →').click();
  await gallery(page, '动效画廊').waitFor();
  await page.getByText('仅保存到本机快照', { exact: true }).waitFor();
  assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).stage, pendingKey(id)), 2);
  await page.reload();
  await page.locator('.wb-project-open').filter({ hasText: name }).click();
  await page.locator('.wb-gallery-grid').waitFor();
  assert.ok(
    await gallery(page, '动效画廊').isVisible(),
    'the shelf must recover a newer snapshot after an archive-only failure'
  );
}

export async function verifySnapshotOnlyShelf(page) {
  await rejectArchiveWrites(page);
  // Neither project has ever had an IndexedDB row. Saving the next one must not evict the first.
  for (const name of ['快照甲', '快照乙']) {
    if (name === '快照乙')
      await page.locator('.wb-dashboard-actions').getByRole('button', { name: '新建项目' }).click();
    await startProject(page, name, '仅保存到本机快照');
    await home(page).click();
    await page.locator('.wb-project-open').filter({ hasText: name }).waitFor();
  }
  await page.reload();
  await page.locator('.wb-project-open').filter({ hasText: '快照甲' }).click();
  await gallery(page, '组件画廊').waitFor();
  await page.getByText('已保存到此浏览器', { exact: true }).waitFor();
  await home(page).click();
  await page.locator('.wb-project-open').filter({ hasText: '快照乙' }).waitFor();
}

export async function verifyPendingNavigation(page) {
  const name = '保存中切换';
  await startProject(page, name);
  // Hold a real IndexedDB transaction open until the test releases it.
  await page.evaluate(() => {
    const transaction = IDBDatabase.prototype.transaction;
    window.holdDraftWrite = true;
    IDBDatabase.prototype.transaction = function (...args) {
      const tx = transaction.apply(this, args);
      if (
        (args[0] === 'drafts' || (Array.isArray(args[0]) && args[0].includes('drafts'))) &&
        args[1] === 'readwrite' &&
        window.holdDraftWrite
      ) {
        const hold = () => {
          if (window.holdDraftWrite) tx.objectStore('drafts').get('hold').onsuccess = hold;
        };
        hold();
      }
      return tx;
    };
  });
  await button(page, '明确跳过此阶段 →').click();
  await home(page).click();
  assert.ok(await home(page).isVisible(), 'stay with the editor until the in-flight write completes');
  await page.evaluate(() => {
    window.holdDraftWrite = false;
  });
  await page.locator('.wb-project-open').filter({ hasText: name }).click();
  await gallery(page, '动效画廊').waitFor();
}

export async function verifyLegacyChoice(page) {
  await startProject(page, '项目库原稿');
  const id = await page.evaluate(
    async ({ current, mirror }) => {
      const old = JSON.parse(localStorage.getItem(mirror));
      delete old.snapshotId;
      delete old.snapshotVersion;
      const local = { ...old, name: '本机原稿', journal: [{ ...old.journal[0], name: '本机原稿' }] };
      localStorage.setItem(current, JSON.stringify(local));
      localStorage.removeItem(mirror);
      const db = await new Promise(resolve => {
        const r = indexedDB.open('react-bits-design-workbench', 3);
        r.onsuccess = () => resolve(r.result);
      });
      const tx = db.transaction('drafts', 'readwrite');
      tx.objectStore('drafts').put(old, old.workspaceId);
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = reject;
      });
      db.close();
      return old.workspaceId;
    },
    { current: CURRENT_DRAFT_KEY, mirror: MIRROR_KEY }
  );
  await page.reload();
  page.once('dialog', dialog => dialog.accept());
  await page.locator('.wb-project-open').filter({ hasText: '项目库原稿' }).click();
  await page.getByText('已保存到此浏览器', { exact: true }).waitFor();
  const copy = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), MIRROR_KEY);
  assert.equal(copy.name, '本机原稿');
  assert.notEqual(copy.workspaceId, id);
  await home(page).click();
  await page.locator('.wb-project-open').filter({ hasText: '项目库原稿' }).waitFor();
  assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).workspaceId, CURRENT_DRAFT_KEY), id);
}

export async function verifyTwoTabDraft(page) {
  const name = '双标签草稿';
  await startProject(page, name);
  const snapshot = p => p.evaluate(key => JSON.parse(localStorage.getItem(key)), MIRROR_KEY);
  const original = (await snapshot(page)).workspaceId;
  const unsupported = await page.context().newPage();
  await unsupported.addInitScript(() => {
    Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined });
  });
  await unsupported.goto(page.url());
  await unsupported.getByRole('heading', { name: '我的项目', exact: true }).waitFor();
  const unsupportedCard = unsupported.locator('.wb-project-card').filter({ hasText: name });
  const unsupportedDeletePrompt = unsupported.waitForEvent('dialog');
  const unsupportedDeleting = unsupportedCard.getByRole('button', { name: `删除 ${name}`, exact: true }).click();
  const unsupportedPrompt = await unsupportedDeletePrompt;
  await unsupportedPrompt.accept();
  await unsupportedDeleting;
  await unsupported.getByRole('status').filter({ hasText: '无法确认其他标签页' }).waitFor();
  assert.equal(await unsupportedCard.locator('.wb-project-open').isEnabled(), true);
  await unsupported.close();

  const other = await page.context().newPage();
  await other.goto(page.url());
  const originalCard = other.locator('.wb-project-card').filter({ hasText: name });
  await originalCard.getByRole('button', { name: `删除 ${name}`, exact: true }).waitFor();
  const deletePrompt = other.waitForEvent('dialog');
  const deleting = originalCard.getByRole('button', { name: `删除 ${name}`, exact: true }).click();
  const prompt = await deletePrompt;
  await prompt.accept();
  await deleting;
  await other.getByRole('status').filter({ hasText: '仍在被编辑或保存' }).waitFor();
  assert.equal(await originalCard.locator('.wb-project-open').isEnabled(), true);
  const open = p => p.locator('.wb-project-open').filter({ hasText: name }).click();
  const confirmOpen = async accept => {
    const waiting = other.waitForEvent('dialog');
    const clicked = open(other);
    const dialog = await waiting;
    assert.match(dialog.message(), /另一个标签页正在编辑/);
    await (accept ? dialog.accept() : dialog.dismiss());
    await clicked;
  };
  await confirmOpen(false);
  await other.getByRole('heading', { name: '我的项目', exact: true }).waitFor();
  await confirmOpen(true);
  await other.getByText('正在编辑独立副本；后续保存不会修改原草稿。', { exact: true }).waitFor();
  await other.getByText('已保存到此浏览器', { exact: true }).waitFor();
  const copy = (await snapshot(other)).workspaceId;
  assert.notEqual(copy, original);

  await button(page, '明确跳过此阶段 →').click();
  await gallery(page, '动效画廊').waitFor();
  await page.getByText('已保存到此浏览器', { exact: true }).waitFor();
  await button(other, '撤销').click();
  await other.locator('.wb-setup').waitFor();
  await other.getByText('已保存到此浏览器', { exact: true }).waitFor();
  assert.equal((await snapshot(other)).workspaceId, copy);
  assert.deepEqual((await snapshot(other)).journal, []);
  await page.close(); // the browser releases the original lock, even without an in-app navigation
  await home(other).click();
  await open(other);
  await gallery(other, '动效画廊').waitFor();
  const rows = await other.evaluate(
    async ids => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('react-bits-design-workbench', 3);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const tx = db.transaction('drafts', 'readonly');
        return await Promise.all(
          ids.map(
            id =>
              new Promise((resolve, reject) => {
                const request = tx.objectStore('drafts').get(id);
                request.onsuccess = () => resolve(request.result?.journal.map(command => command.type));
                request.onerror = () => reject(request.error);
              })
          )
        );
      } finally {
        db.close();
      }
    },
    [original, copy]
  );
  assert.deepEqual(rows, [['start', 'continue'], []]);
  await other.close();
}
