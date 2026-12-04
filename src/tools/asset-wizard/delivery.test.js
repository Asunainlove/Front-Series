import assert from 'node:assert/strict';
import test from 'node:test';
import { brief, staticPreview } from './delivery.js';
import { replayJournal } from './model.js';

const slotId = 'id-title-slot';
const readyPlan = {
  type: 'plan',
  slotId,
  id: 'id-ready',
  name: '可预览方案',
  componentId: 'id-title',
  animationIds: []
};
function withPlan(latest) {
  return replayJournal([
    { type: 'start', name: '导出检查', projectType: '作品集' },
    { type: 'saveAsset', id: 'id-title', sourceId: 'local/heading', name: '已绑定标题', value: '标题正文' },
    {
      type: 'saveReferenceAsset',
      id: 'id-ring',
      sourceId: 'TextAnimations/CircularText',
      name: '环形文字',
      variant: 'JS-CSS',
      roles: ['heading']
    },
    { type: 'continue' },
    {
      type: 'saveReferenceAsset',
      id: 'id-motion',
      sourceId: 'Animations/ScrollExpand',
      name: '展开 <旧版>',
      variant: 'JS-CSS'
    },
    { type: 'continue' },
    { type: 'addPage', id: 'id-page', name: '首页' },
    { type: 'addSlot', pageId: 'id-page', id: slotId, role: 'heading', name: '页首' },
    readyPlan,
    ...(latest ? [{ ...readyPlan, id: 'id-latest', ...latest }] : []),
    { type: 'continue' }
  ]);
}

for (const [layer, latest, reason] of [
  ['component', { componentId: 'id-ring' }, '环形文字：此版本缺少完整的安全参数配方'],
  ['motion', { animationIds: ['id-motion'] }, '展开 <旧版>：此版本缺少完整的安全参数配方']
]) {
  test(`static HTML and the implementation brief keep a placeholder for a blocked ${layer}`, () => {
    const state = withPlan(latest);
    const html = staticPreview(state);
    const instructions = brief(state);
    const slotLine = instructions.split('\n').find(line => line.startsWith('- 页首：'));
    assert.ok(slotLine?.includes('占位'), slotLine);
    assert.ok(slotLine.includes(reason), slotLine);
    assert.doesNotMatch(slotLine, /已绑定标题/);
    assert.doesNotMatch(html, /标题正文|class="asset-(?:link|motion)"|<旧版>/);
    assert.ok(html.includes(reason.replace('<旧版>', '&lt;旧版&gt;')), 'HTML includes the escaped preview reason');
    assert.ok(html.includes('id="s0-0"'), 'the slot still occupies its layout box');
    assert.ok(instructions.includes('Animations/ScrollExpand'), 'the independent asset library is preserved');
  });
}

test('a ready slot keeps its body in the snapshot and its component in the brief', () => {
  const state = withPlan();
  assert.match(staticPreview(state), /<h2>标题正文<\/h2>/);
  assert.match(brief(state), /- 页首：已绑定标题（heading）/);
});
