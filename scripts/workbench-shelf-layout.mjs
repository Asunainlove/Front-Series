/* eslint-env node */
import assert from 'node:assert/strict';
import { assemblyExamples } from '../src/tools/asset-wizard/studioExample.js';
import { PROJECT_TYPE_OPTIONS } from '../src/tools/asset-wizard/projectTypes.js';

export async function verifyProjectShelf(page, screenshot) {
  const button = name => page.getByRole('button', { name, exact: true });
  const create = page.locator('.wb-dashboard-actions').getByRole('button', { name: '新建项目' });
  const examples = page.getByRole('region', { name: '装配示例' });
  const checkWidth = async label => {
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    assert.ok(overflow <= 1, `${label}: page overflows by ${overflow}px`);
  };
  await examples.waitFor();
  const emptyStart = page.locator('.wb-dashboard-empty.is-starter');
  await emptyStart.waitFor();
  const order = await page.evaluate(() => {
    const examples = document.querySelector('.wb-examples');
    const blank = document.querySelector('.wb-dashboard-empty.is-starter');
    return examples.compareDocumentPosition(blank) & Node.DOCUMENT_POSITION_FOLLOWING;
  });
  assert.ok(order, 'show working example templates before the blank-project action');
  await button('打开订阅示例').waitFor();
  await button('打开交互示例').waitFor();
  await button('打开动效示例').waitFor();
  await button('打开选品示例').waitFor();
  await button('打开阅读示例').waitFor();
  await button('打开数据示例').waitFor();
  assert.equal(await page.getByRole('button', { name: '新建空白项目', exact: true }).count(), 1);
  const search = page.getByRole('searchbox', { name: '搜索项目' });
  await search.fill('   ');
  await button('新建空白项目').waitFor();
  assert.equal(await page.getByRole('heading', { name: '没有匹配的项目' }).count(), 0);
  await search.fill('');
  for (const width of [1440, 768, 621, 620, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const gaps = await page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      const center = selector => {
        const r = rect(selector);
        return r.y + r.height / 2;
      };
      return {
        search: center('.wb-project-search svg') - center('.wb-project-search input'),
        actions: center('.wb-view-toggle') - center('.wb-new-project'),
        afterNav: rect('.wb-dashboard-main').top - rect('.wb-project-nav').bottom
      };
    });
    assert.ok(Math.abs(gaps.search) <= 1, `search icon and text at ${width}px`);
    assert.ok(Math.abs(gaps.actions) <= 1, `view switch and new project at ${width}px`);
    if (width <= 620)
      assert.ok(gaps.afterNav >= 0 && gaps.afterNav < 24, `space below mobile navigation at ${width}px`);
    await checkWidth(`starter template shelf at ${width}px`);
  }
  const covers = examples.locator('img');
  assert.equal(await covers.count(), assemblyExamples.length);
  await covers.last().scrollIntoViewIfNeeded();
  await covers.evaluateAll(images => Promise.all(images.map(image => image.decode())));

  const longName = 'FrontSeriesResponsiveDesignSystem'.repeat(4).slice(0, 120);
  const names = ['星野设计工作室', '产品组件与动效', longName];
  await page.setViewportSize({ width: 1440, height: 1000 });
  for (const name of names) {
    await create.click();
    await page.getByRole('heading', { name: 'Front-Series', exact: true }).waitFor();
    await page.getByLabel('项目名称').fill(name);
    const typeCard = page.getByRole('radio', { name: '选择项目类型：作品集', exact: true });
    const continueButton = page.getByRole('button', { name: '进入组件选择 →', exact: true });
    assert.equal(await continueButton.isDisabled(), true, 'project type is required before continuing');
    const columnsAtWidth = async width => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      return page
        .locator('.wb-project-type-grid')
        .evaluate(grid => getComputedStyle(grid).gridTemplateColumns.split(' ').length);
    };
    for (const [width, columns] of [
      [1440, 3],
      [768, 3],
      [621, 2],
      [620, 2],
      [390, 2],
      [320, 2]
    ]) {
      assert.equal(await columnsAtWidth(width), columns);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal(await page.locator('.wb-project-type-card').count(), PROJECT_TYPE_OPTIONS.length);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await typeCard.focus();
    await page.keyboard.press('Space');
    assert.equal(await typeCard.isChecked(), true);
    const appType = page.getByRole('radio', { name: '选择项目类型：移动应用', exact: true });
    await appType.check();
    assert.equal(await appType.isChecked(), true);
    const activityType = page.getByRole('radio', { name: '选择项目类型：活动策划', exact: true });
    const educationType = page.getByRole('radio', { name: '选择项目类型：教育科技', exact: true });
    await activityType.check();
    assert.equal(await activityType.isChecked(), true);
    await educationType.check();
    assert.equal(await educationType.isChecked(), true);
    await typeCard.check();
    assert.equal(await typeCard.isChecked(), true);
    if (name === names[1]) {
      await appType.check();
      assert.equal(await appType.isChecked(), true);
    }
    if (name === longName) {
      await screenshot(page, 'project-setup');
      assert.equal(await columnsAtWidth(390), 2);
      await screenshot(page, 'project-setup-phone', true);
      await page.setViewportSize({ width: 1440, height: 1000 });
    }
    await button('进入组件选择 →').click();
    await page.getByRole('region', { name: '组件画廊', exact: true }).waitFor();
    await page.getByRole('link', { name: 'Front-Series 设计工作台主页' }).click();
    await page.getByText(name, { exact: true }).waitFor();
  }
  assert.ok(
    await page
      .locator('.wb-project-grid')
      .evaluate(grid =>
        Boolean(grid.compareDocumentPosition(document.querySelector('.wb-examples')) & Node.DOCUMENT_POSITION_FOLLOWING)
      )
  );

  for (const view of ['网格视图', '列表视图']) {
    await button(view).click();
    for (const width of [1440, 768, 621, 620, 390, 320]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
      await checkWidth(`${view} at ${width}px`);
      const checks = await page.locator('.wb-project-card').evaluateAll(cards =>
        cards.map(card => {
          const rect = selector => card.querySelector(selector).getBoundingClientRect();
          const open = rect('.wb-project-open'),
            actions = rect('.wb-project-card-actions'),
            title = rect('.wb-project-card-title'),
            progress = card.querySelectorAll('.wb-project-progress i'),
            projectType = card.querySelector('.wb-project-type-tag');
          return {
            clickableAreasSeparate: open.right <= actions.left + 1 || open.bottom <= actions.top + 1,
            titleFits: title.width > 0 && title.right <= rect('.wb-project-state').left + 1,
            projectTypeVisible: Boolean(projectType?.textContent.trim()),
            progressSegments: progress.length === 5
          };
        })
      );
      assert.equal(checks.length, names.length);
      assert.ok(
        checks.every(item => item.clickableAreasSeparate && item.titleFits && item.projectTypeVisible && item.progressSegments),
        `card contents collide in ${view} at ${width}px`
      );
      if ([390, 1440].includes(width)) {
        const suffix = width === 390 ? 'phone' : 'desktop';
        const screenshotName = view === '网格视图' ? 'project-board-' + suffix : 'project-board-list-' + suffix;
        await screenshot(page, screenshotName);
      }
    }
  }

  assert.equal(await page.locator('.wb-project-type-tag').filter({ hasText: '作品集' }).count(), 2);
  assert.equal(await page.locator('.wb-project-type-tag').filter({ hasText: '移动应用' }).count(), 1);
  await search.fill('作品集');
  assert.equal(await page.locator('.wb-project-card').count(), 2, 'search matches only portfolio projects');
  await search.fill('作品集 FrontSeries');
  assert.equal(await page.locator('.wb-project-card').count(), 1, 'multiple search terms intersect across name and type');
  await search.fill('移动应用');
  assert.equal(await page.locator('.wb-project-card').count(), 1, 'search matches the mobile-app project');
  assert.equal(await page.locator('.wb-project-card .wb-project-type-tag').innerText(), '移动应用');
  const sections = page.getByRole('navigation', { name: '项目分类' });
  await sections.getByRole('button', { name: '装配示例' }).click();
  await page.getByRole('heading', { level: 1, name: '装配示例' }).waitFor();
  assert.equal(await page.locator('.wb-project-card').count(), 0, 'example browsing must not mount a hidden project grid');
  await page.getByRole('searchbox', { name: '搜索示例' }).fill('订阅');
  await sections.getByRole('button', { name: /^项目/ }).click();
  assert.equal(await search.inputValue(), '移动应用', 'returning from examples preserves the separate project query');
  assert.equal(await page.locator('.wb-project-card').count(), 1);
  assert.equal(await button('列表视图').getAttribute('aria-pressed'), 'true');
  await search.fill('SaaS 产品');
  assert.equal(await page.locator('.wb-project-card').count(), 0, 'search excludes project types with no matches');
  await search.fill('FrontSeries');
  assert.equal(await examples.count(), 0);
  assert.equal(await page.locator('.wb-project-card').count(), 1);
  await search.fill('没有这样的项目');
  await page.getByRole('heading', { name: '没有匹配的项目' }).waitFor();
  await button('清除搜索').click();
  await page.getByRole('navigation', { name: '项目分类' }).getByRole('button', { name: /草稿/ }).click();
  await page.getByRole('heading', { name: '继续你的草稿' }).waitFor();
  page.once('dialog', dialog => dialog.accept());
  await button(`删除 ${longName}`).click();
  await page.getByRole('status').filter({ hasText: '已移入已删除' }).waitFor();
  await checkWidth('delete confirmation at 320px');
  await page.reload();
  await page.getByRole('button', { name: /已删除 1/ }).click();
  await button('恢复').click();
  await page.getByRole('status').filter({ hasText: '已恢复' }).waitFor();
  await checkWidth('restore confirmation at 320px');
  await page.getByRole('heading', { name: '这里还没有已删除的项目' }).waitFor();
  await button('最近').click();
  await page.getByText(longName, { exact: true }).waitFor();
}
