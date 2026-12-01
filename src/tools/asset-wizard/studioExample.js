import { restore, VERSION } from './model.js';
import { sourceRecord } from './sources.js';

function assetCommand([id, sourceId, name, props]) {
  const source = sourceRecord(sourceId, 'JS-CSS');
  return {
    type: 'saveAsset', id: `id-${id}`, sourceId, name, props,
    ...(source ? { variant: source.sourceVariant, integrity: source.integrity, sourceSnapshot: source.sourceSnapshot } : {})
  };
}

// Build editable examples using the same actions as manually assembled projects.
function assembleExample({ name, projectType, components, motions = [], pages }) {
  const journal = [
    { type: 'start', name, projectType },
    ...components.map(assetCommand), { type: 'continue' },
    ...motions.map(assetCommand), { type: 'continue', skip: !motions.length }
  ];
  for (const [pageKey, pageName, slots] of pages) {
    const pageId = `id-${pageKey}`;
    journal.push({ type: 'addPage', id: pageId, name: pageName });
    for (const [key, role, slotName, asset, desktop, tablet, phone, motions = []] of slots) {
      const slotId = `id-slot-${key}`;
      journal.push({ type: 'addSlot', pageId, id: slotId, role, name: slotName });
      for (const [device, [x, y, w, h]] of Object.entries({ desktop, tablet, phone })) {
        journal.push({ type: 'layout', slotId, device, box: { x, y, w, h } });
      }
      journal.push({
        type: 'plan', slotId, id: `id-plan-${key}`, name: slotName,
        componentId: `id-${asset}`, animationIds: motions.map(id => `id-${id}`)
      });
    }
  }
  journal.push({ type: 'continue' });
  return restore(JSON.stringify({ schemaVersion: VERSION, journal }));
}

const studio = {
  id: 'studio',
  name: '光栈 · 灵感索引',
  projectType: '作品集',
  description: '用聚光搜索按页面名或槽位名查找内容，再跳转到交互实验页。',
  openLabel: '打开装配示例',
  components: [
    ['hero', 'TextAnimations/GradientText', '渐变标题', {
      children: '灵感索引', colors: ['#ecfbc3', '#b6eccf', '#9bcaf5'], glow: 0.12
    }],
    ['search', 'local/search', '聚光搜索框', { placeholder: '搜索页面，例如「交互」' }],
    ['card', 'Components/SpotlightCard', '交互卡片', {
      children: '聚光卡片 · 移动指针，观察边缘的光线。', spotlightColor: '#b9e89a'
    }],
    ['about-title', 'TextAnimations/ShinyText', '关于页标题', { text: '交互实验室' }],
    ['toggle', 'Micro/SquishSwitch', '弹性开关', { label: '动态反馈', defaultChecked: true }]
  ],
  motions: [['reveal', 'local/rise', '标题入场', { durationMs: 350 }]],
  pages: [
    ['home', '索引首页', [
      ['heading', 'heading', '索引标题', 'hero', [7, 8, 86, 20], [7, 8, 86, 17], [5, 8, 90, 14], ['reveal']],
      ['search', 'search', '搜索入口', 'search', [7, 31, 86, 24], [7, 28, 86, 22], [5, 26, 90, 19]],
      ['card', 'card', '聚光卡片', 'card', [7, 56, 86, 32], [7, 53, 86, 28], [5, 49, 90, 29]]
    ]],
    ['about', '交互实验', [
      ['about', 'heading', '实验标题', 'about-title', [7, 12, 86, 23], [7, 10, 86, 18], [5, 10, 90, 16]],
      ['toggle', 'control', '反馈开关', 'toggle', [7, 42, 60, 24], [7, 34, 78, 19], [5, 32, 90, 18]]
    ]]
  ]
};

const digest = {
  id: 'digest',
  name: '晴屿 · 更新订阅',
  projectType: 'SaaS 产品',
  description: '试用邮箱订阅表单，查看更新内容在宽屏并排、手机纵向排列的效果。',
  openLabel: '打开订阅示例',
  components: [
    ['title', 'TextAnimations/GradientText', '周报标题', {
      children: '晴屿周报', colors: ['#ffe5a7', '#fcbf9d', '#ffeed3'], glow: 0.07
    }],
    ['summary', 'Components/SpotlightCard', '订阅介绍', {
      children: '每周一封邮件，收录新的设计工具、组件更新和一个可以动手试的例子。',
      spotlightColor: '#edb572', shape: 'beam'
    }],
    ['subscribe', 'local/subscribe', '周报邮箱', { buttonText: '订阅周报' }],
    ['issue', 'TextAnimations/ShinyText', '更新标题', { text: '本期更新', color: '#ddbd8b', shineColor: '#fff4dc' }],
    ['library', 'Components/SpotlightCard', '组件清单', {
      children: '组件清单 · 试用聚光卡片、弹性开关和带长按反馈的确认按钮。', spotlightColor: '#efb579'
    }],
    ['layout', 'Components/SpotlightCard', '布局笔记', {
      children: '布局笔记 · 试着切换手机预览，看看并排的两张卡片怎样改为纵向阅读。', spotlightColor: '#9db9f2'
    }]
  ],
  motions: [['fade', 'local/fade', '内容淡入', { durationMs: 450 }]],
  pages: [
    ['signup', '订阅首页', [
      ['title', 'heading', '周报标题', 'title', [7, 8, 86, 23], [7, 9, 86, 18], [5, 10, 90, 19]],
      ['summary', 'card', '订阅介绍', 'summary', [7, 35, 73, 28], [7, 32, 86, 24], [5, 32, 90, 24], ['fade']],
      ['subscribe', 'subscribe', '邮件订阅', 'subscribe', [7, 68, 73, 23], [7, 61, 86, 23], [5, 61, 90, 28]]
    ]],
    ['issue', '本期更新', [
      ['issue', 'heading', '本期标题', 'issue', [7, 8, 86, 23], [7, 9, 86, 18], [5, 10, 90, 19]],
      ['library', 'card', '组件清单', 'library', [7, 37, 41, 42], [7, 34, 41, 36], [5, 32, 90, 25]],
      ['layout', 'card', '布局笔记', 'layout', [52, 37, 41, 42], [52, 34, 41, 36], [5, 62, 90, 25]]
    ]]
  ]
};

const controls = {
  id: 'controls',
  name: '序列 · 交互控制台',
  projectType: '移动应用',
  description: '在控制台体验触控反馈，再进入偏好页调整灵敏度并演练保存反馈。',
  openLabel: '打开交互示例',
  components: [
    ['title', 'TextAnimations/GradientText', '控制台标题', {
      children: '交互控制台', colors: ['#d7f6fb', '#8cbfef', '#adf5d2'], glow: 0.08
    }],
    ['status', 'Micro/StatusMark', '就绪状态', { label: '本地预览已就绪', status: 'done', doneColor: '#9cdcb7' }],
    ['toggle', 'Micro/SquishSwitch', '触控反馈', { label: '触控反馈', defaultChecked: true, trackOnColor: '#87d3be' }],
    ['hold', 'Micro/HoldButton', '长按确认按钮', {
      children: '按住确认', doneLabel: '确认完成', holdTime: 850, fillColor: '#367473'
    }],
    ['note', 'Components/SpotlightCard', '操作提示', {
      children: '切换触控反馈，或按住确认按钮直至进度填满。松开稍等片刻，即可再次试用。', spotlightColor: '#8acbd5'
    }],
    ['prefs-title', 'TextAnimations/ShinyText', '触控偏好标题', {
      text: '触控偏好', color: '#d7f6fb', shineColor: '#adf5d2', trigger: 'hover'
    }],
    ['haptics', 'Micro/SquishSwitch', '触觉反馈', {
      label: '触觉反馈', defaultChecked: true, trackOnColor: '#87d3be'
    }],
    ['focus', 'Micro/SquishSwitch', '专注模式', {
      label: '专注模式', defaultChecked: false, trackOnColor: '#87d3be'
    }],
    ['sensitivity', 'Micro/WakeSlider', '触控灵敏度', {
      ariaLabel: '触控灵敏度', fillColor: '#8cc9bc', trackColor: '#304440', bars: 18, step: 5, showValue: true
    }],
    ['save', 'Micro/HoldButton', '保存偏好', {
      children: '按住保存偏好', doneLabel: '偏好已保存', holdTime: 700, fillColor: '#367473'
    }],
    ['prefs-note', 'Components/SpotlightCard', '偏好说明', {
      children: '原型演示，不改系统设置。',
      spotlightColor: '#8acbd5'
    }]
  ],
  pages: [
    ['console', '控制台', [
      ['title', 'heading', '控制台标题', 'title', [7, 8, 86, 23], [7, 8, 86, 18], [5, 9, 90, 17]],
      ['status', 'status', '就绪状态', 'status', [7, 34, 67, 13], [7, 30, 72, 12], [5, 28, 90, 10]],
      ['toggle', 'control', '触控反馈', 'toggle', [7, 49, 32, 16], [7, 45, 40, 14], [5, 41, 90, 11]],
      ['hold', 'button', '长按确认', 'hold', [40, 49, 38, 16], [49, 45, 44, 14], [5, 55, 90, 13]],
      ['note', 'card', '操作提示', 'note', [7, 69, 78, 25], [7, 64, 86, 24], [5, 71, 90, 24]]
    ]],
    ['preferences', '触控偏好', [
      ['prefs-title', 'heading', '触控偏好标题', 'prefs-title', [7, 8, 86, 20], [7, 8, 86, 18], [5, 8, 90, 13]],
      ['prefs-status', 'status', '偏好状态', 'status', [7, 32, 86, 10], [7, 29, 86, 10], [5, 24, 90, 8]],
      ['prefs-note', 'card', '偏好说明', 'prefs-note', [7, 47, 86, 20], [7, 43, 86, 21], [5, 34, 90, 22]],
      ['haptics', 'control', '触觉反馈', 'haptics', [7, 72, 41, 12], [7, 69, 41, 12], [5, 58, 90, 8]],
      ['focus', 'control', '专注模式', 'focus', [52, 72, 41, 12], [52, 69, 41, 12], [5, 67, 90, 8]],
      ['sensitivity', 'control', '触控灵敏度', 'sensitivity', [7, 87, 41, 10], [7, 84, 41, 12], [5, 76, 90, 9]],
      ['save', 'button', '保存偏好', 'save', [52, 87, 41, 10], [52, 84, 41, 12], [5, 87, 90, 10]]
    ]]
  ]
};

const motionLab = {
  id: 'motion-lab',
  name: '余波 · 动效实验室',
  projectType: '创意工作室',
  description: '点击星轨按钮触发火花，再用方向键操作波形滑杆和评分控件。',
  openLabel: '打开动效示例',
  components: [
    ['title', 'TextAnimations/GradientText', '实验室标题', {
      children: '余波动效实验室', colors: ['#ffe7cc', '#ffa887', '#efc4aa'], glow: 0.09
    }],
    ['grid', 'Backgrounds/ShapeGrid', '舞台网格', {
      cellSize: 32, lineColor: '#584134', hoverColor: '#f6ac89', speed: 0, fade: 0.82, intro: false
    }],
    ['trigger', 'Animations/StarBorder', '星轨按钮', {
      children: '点亮火花', color: '#ffc08e', duration: 3.2, sparkle: false
    }],
    ['tip', 'Components/SpotlightCard', '点击实验说明', {
      children: '试着点击或用键盘触发按钮。点击火花作为动效绑定在按钮外层，可以在布局中换掉它。',
      spotlightColor: '#ffa878', intensity: 0.23
    }],
    ['control-title', 'TextAnimations/ShinyText', '控件实验标题', {
      text: '波形与节奏', color: '#f5cdb2', shineColor: '#fff2de', trigger: 'hover'
    }],
    ['slider', 'Micro/WakeSlider', '波形滑杆', {
      ariaLabel: '波形强度', fillColor: '#ffb28e', trackColor: '#3d3028', bars: 24, step: 5, showValue: true
    }],
    ['rating', 'Micro/PeekRating', '节奏评分', {
      ariaLabel: '节奏评分', shape: 'bolt', activeColor: '#ffc38f', size: 30
    }],
    ['keys', 'Components/SpotlightCard', '键盘操作说明', {
      children: '聚焦滑杆后按方向键调节强度。用方向键给下方的闪电评分。', spotlightColor: '#edab83'
    }]
  ],
  motions: [['spark', 'Animations/ClickSpark', '点击火花', { sparkColor: '#ffd7aa', sparkCount: 10, ring: true }]],
  pages: [
    ['spark', '点击反馈', [
      ['grid', 'background', '舞台背景', 'grid', [2, 3, 96, 66], [2, 3, 96, 60], [2, 3, 96, 56]],
      ['title', 'heading', '实验室标题', 'title', [8, 11, 84, 23], [8, 11, 84, 19], [6, 12, 88, 14]],
      ['trigger', 'button', '星轨触发区', 'trigger', [7, 39, 70, 23], [7, 36, 77, 22], [5, 33, 90, 21], ['spark']],
      ['tip', 'card', '点击实验说明', 'tip', [7, 72, 82, 24], [7, 67, 86, 24], [5, 63, 90, 27]]
    ]],
    ['wave', '波形控件', [
      ['control-title', 'heading', '控件实验标题', 'control-title', [7, 8, 86, 22], [7, 8, 86, 17], [5, 8, 90, 14]],
      ['keys', 'card', '键盘操作说明', 'keys', [7, 33, 41, 43], [7, 27, 86, 22], [5, 24, 90, 22]],
      ['slider', 'control', '波形强度滑杆', 'slider', [52, 34, 41, 20], [7, 53, 86, 17], [5, 50, 90, 18]],
      ['rating', 'control', '节奏评分', 'rating', [52, 58, 41, 18], [7, 74, 86, 15], [5, 73, 90, 17]]
    ]]
  ]
};

const shop = {
  id: 'shop',
  cover: 'shop.svg',
  name: '木白 · 日用选品',
  projectType: '电商品牌',
  description: '把系列介绍、商品卡与收藏交互装进一份可编辑的零售页面。',
  openLabel: '打开选品示例',
  components: [
    ['hero', 'TextAnimations/GradientText', '选物标题', {
      children: '日常所用，留一点余白', colors: ['#f2d7a1', '#efe9d0', '#bfd0a7'], glow: 0.05
    }],
    ['intro', 'Components/SpotlightCard', '店铺介绍', {
      children: '小批量器物。自然材料，简单耐用。', spotlightColor: '#d2b57e', shape: 'beam'
    }],
    ['vase', 'Components/SpotlightCard', '玻璃花器', {
      children: '风径 · 手作玻璃花器\n￥ 268', spotlightColor: '#d5b887'
    }],
    ['cup', 'Components/SpotlightCard', '陶土咖啡杯', {
      children: '原野 · 陶土咖啡杯\n￥ 128', spotlightColor: '#b4c69f'
    }],
    ['favorites', 'Micro/SquishSwitch', '收藏开关', {
      label: '收藏这一组', defaultChecked: false, trackOnColor: '#9eb58d'
    }],
    ['detail', 'TextAnimations/ShinyText', '单品标题', {
      text: '原野 · 陶土咖啡杯', color: '#e7d9b8', shineColor: '#fff3d3', trigger: 'hover'
    }],
    ['story', 'Components/SpotlightCard', '制作说明', {
      children: '手工拉坯与窑烧留下细微纹理。每只杯子的釉色，都有自己的变化。', spotlightColor: '#b59a79'
    }],
    ['rating', 'Micro/PeekRating', '器物体验评分', {
      ariaLabel: '器物体验评分', shape: 'star', activeColor: '#e7bd73', size: 27
    }],
    ['wishlist', 'Animations/StarBorder', '加入心愿清单', {
      children: '加入心愿清单', color: '#e7bd73', duration: 3.2, sparkle: false
    }]
  ],
  motions: [['clicks', 'Animations/ClickSpark', '点击反馈', { sparkColor: '#f2d497', sparkCount: 8, ring: true }]],
  pages: [
    ['market', '今日选物', [
      ['hero', 'heading', '日常选物标题', 'hero', [7, 8, 86, 18], [7, 8, 86, 17], [5, 8, 90, 14]],
      ['intro', 'card', '品牌介绍', 'intro', [7, 29, 86, 16], [7, 27, 86, 16], [5, 25, 90, 16]],
      ['vase', 'card', '玻璃花器', 'vase', [7, 51, 40, 30], [7, 49, 41, 31], [5, 45, 90, 19]],
      ['cup', 'card', '陶土咖啡杯', 'cup', [52, 51, 41, 30], [52, 49, 41, 31], [5, 66, 90, 19]],
      ['favorites', 'control', '收藏这一组', 'favorites', [7, 87, 86, 10], [7, 86, 86, 10], [5, 88, 90, 8]]
    ]],
    ['product', '单品笔记', [
      ['detail', 'heading', '咖啡杯标题', 'detail', [7, 8, 86, 18], [7, 8, 86, 17], [5, 8, 90, 14]],
      ['story', 'card', '材质与手感', 'story', [7, 33, 86, 28], [7, 29, 86, 28], [5, 27, 90, 26]],
      ['rating', 'control', '器物体验评分', 'rating', [7, 68, 40, 14], [7, 65, 45, 14], [5, 61, 90, 13]],
      ['wishlist', 'button', '加入心愿清单', 'wishlist', [55, 68, 38, 16], [54, 64, 40, 16], [5, 79, 90, 13], ['clicks']]
    ]]
  ]
};

const readingRoom = {
  id: 'reading-room',
  cover: 'reading-room.svg',
  name: '临页 · 慢读书目',
  projectType: '创意工作室',
  description: '用专题目录、阅读偏好和短文详情，演示一套安静的编辑出版界面。',
  openLabel: '打开阅读示例',
  components: [
    ['masthead', 'TextAnimations/ShinyText', '刊物标识', {
      text: '临页 / FIELD NOTES', color: '#e2c9a1', shineColor: '#f7ebce', trigger: 'hover'
    }],
    ['hero', 'TextAnimations/GradientText', '专题标题', {
      children: '把注意力，留给一页书', colors: ['#f0d6a8', '#e7c6a9', '#c8d8c4'], glow: 0.04
    }],
    ['search', 'local/search', '专题搜索', { placeholder: '搜索专题或阅读页' }],
    ['feature', 'Components/SpotlightCard', '本期专题', {
      children: '散步的尺度\n从一条街，读到一座城。', spotlightColor: '#cda987', shape: 'beam'
    }],
    ['essay', 'Components/SpotlightCard', '随笔选读', {
      children: '窗边的慢时间\n关于光线、纸张与不被打断的午后。', spotlightColor: '#96ad9a'
    }],
    ['quiet', 'Micro/SquishSwitch', '专注阅读', {
      label: '专注模式', defaultChecked: true, trackOnColor: '#a8c8ac'
    }],
    ['article-title', 'TextAnimations/ShinyText', '文章标题', {
      text: '窗边的慢时间', color: '#e4ceb0', shineColor: '#fff2d7', trigger: 'hover'
    }],
    ['excerpt', 'Components/SpotlightCard', '阅读片段', {
      children: '午后的光线沿着书页移动。读得慢一些，句子便有了停留的地方。', spotlightColor: '#c6a684'
    }],
    ['rating', 'Micro/PeekRating', '阅读感受', {
      ariaLabel: '阅读感受', shape: 'star', activeColor: '#e6c185', size: 27
    }]
  ],
  motions: [['rise', 'local/rise', '标题轻入', { durationMs: 320 }]],
  pages: [
    ['index', '专题目录', [
      ['masthead', 'heading', '刊物标识', 'masthead', [7, 7, 86, 12], [7, 7, 86, 11], [5, 7, 90, 10]],
      ['hero', 'heading', '专题标题', 'hero', [7, 21, 86, 18], [7, 20, 86, 18], [5, 20, 90, 15], ['rise']],
      ['search', 'search', '专题搜索', 'search', [7, 43, 86, 15], [7, 42, 86, 15], [5, 39, 90, 15]],
      ['feature', 'card', '本期专题', 'feature', [7, 62, 41, 27], [7, 61, 41, 28], [5, 58, 90, 18]],
      ['essay', 'card', '随笔选读', 'essay', [52, 62, 41, 27], [52, 61, 41, 28], [5, 78, 90, 18]]
    ]],
    ['article', '阅读片段', [
      ['article-masthead', 'heading', '刊物标识', 'masthead', [7, 7, 86, 12], [7, 7, 86, 11], [5, 7, 90, 10]],
      ['article-title', 'heading', '文章标题', 'article-title', [7, 24, 86, 17], [7, 23, 86, 17], [5, 22, 90, 15]],
      ['excerpt', 'card', '阅读片段', 'excerpt', [7, 46, 86, 25], [7, 44, 86, 26], [5, 42, 90, 25]],
      ['quiet', 'control', '专注阅读', 'quiet', [7, 77, 40, 12], [7, 76, 45, 12], [5, 74, 90, 11]],
      ['rating', 'control', '阅读感受', 'rating', [55, 77, 38, 12], [54, 76, 40, 12], [5, 87, 90, 10]]
    ]]
  ]
};

const metrics = {
  id: 'metrics',
  cover: 'metrics.svg',
  name: '微澜 · 经营看板',
  projectType: 'SaaS 产品',
  description: '用指标卡、状态提示和页面搜索搭建一份轻量经营分析台。',
  openLabel: '打开数据示例',
  components: [
    ['title', 'TextAnimations/GradientText', '经营总览标题', {
      children: '本周经营总览', colors: ['#c9e8b7', '#e9d7a4', '#a8d9ca'], glow: 0.04
    }],
    ['status', 'Micro/StatusMark', '数据状态', {
      label: '演示数据已更新', status: 'done', doneColor: '#96c9a3'
    }],
    ['search', 'local/search', '看板页面搜索', { placeholder: '搜索渠道页或指标' }],
    ['users', 'Components/SpotlightCard', '活跃用户指标', {
      children: '活跃用户 · 24,860 · 较上周 +12.8%', spotlightColor: '#a8c9a2', shape: 'beam', intensity: 0.2
    }],
    ['activation', 'Components/SpotlightCard', '用户激活指标', {
      children: '用户激活 · 68.4% · 较上周 +4.2%', spotlightColor: '#92c7bc', shape: 'circle', intensity: 0.2
    }],
    ['revenue', 'Components/SpotlightCard', '月收入指标', {
      children: '月经常性收入 · ¥386k · 较上周 +9.6%', spotlightColor: '#d6bd86', shape: 'beam', intensity: 0.2
    }],
    ['channel-title', 'TextAnimations/ShinyText', '渠道分析标题', {
      text: '渠道表现', color: '#e7ebdf', shineColor: '#c8e7bd', trigger: 'hover', speed: 3.5
    }],
    ['organic', 'Components/SpotlightCard', '自然搜索渠道', {
      children: '自然搜索 · 41.2% · 访问占比 +6.8%', spotlightColor: '#9dc69e', shape: 'beam'
    }],
    ['direct', 'Components/SpotlightCard', '直接访问渠道', {
      children: '直接访问 · 28.7% · 访问占比 +3.1%', spotlightColor: '#8abdb1', shape: 'circle'
    }],
    ['email', 'Components/SpotlightCard', '邮件回访渠道', {
      children: '邮件回访 · 18.9% · 本周保持稳定', spotlightColor: '#d4bd8b', shape: 'beam'
    }],
    ['compare', 'Micro/SquishSwitch', '渠道对比开关', {
      label: '显示渠道对比', defaultChecked: false, trackOnColor: '#96c9a3'
    }]
  ],
  pages: [
    ['overview', '经营总览', [
      ['overview-title', 'heading', '本周经营总览', 'title', [7, 7, 86, 17], [7, 5, 86, 12], [5, 5, 90, 9]],
      ['status', 'status', '数据更新状态', 'status', [7, 25, 34, 10], [7, 19, 86, 7], [5, 15, 90, 6]],
      ['search', 'search', '看板页面搜索', 'search', [57, 24, 36, 12], [7, 28, 86, 8], [5, 23, 90, 8]],
      ['users', 'card', '活跃用户指标', 'users', [7, 43, 27, 34], [7, 39, 86, 16], [5, 34, 90, 12]],
      ['activation', 'card', '用户激活指标', 'activation', [36.5, 43, 27, 34], [7, 58, 86, 16], [5, 48, 90, 12]],
      ['revenue', 'card', '月收入指标', 'revenue', [66, 43, 27, 34], [7, 77, 86, 16], [5, 62, 90, 12]]
    ]],
    ['channels', '渠道表现', [
      ['channel-title', 'heading', '渠道表现标题', 'channel-title', [7, 7, 86, 16], [7, 5, 86, 12], [5, 5, 90, 9]],
      ['compare', 'control', '显示渠道对比', 'compare', [7, 26, 50, 12], [7, 19, 86, 9], [5, 15, 90, 8]],
      ['organic', 'card', '自然搜索渠道', 'organic', [7, 44, 27, 33], [7, 34, 86, 16], [5, 28, 90, 13]],
      ['direct', 'card', '直接访问渠道', 'direct', [36.5, 44, 27, 33], [7, 54, 86, 16], [5, 44, 90, 13]],
      ['email', 'card', '邮件回访渠道', 'email', [66, 44, 27, 33], [7, 74, 86, 16], [5, 60, 90, 13]]
    ]]
  ]
};

const cityWeekend = {
  id: 'city-weekend',
  cover: 'city-weekend.svg',
  name: '拾光 · 城市周末节',
  projectType: '活动策划',
  description: '把街区漫游、周末市集与电子票预约，装进一份可编辑的城市活动页。',
  openLabel: '打开活动示例',
  components: [
    ['hero', 'TextAnimations/GradientText', '活动主标题', {
      children: '周末，去城市里走走', colors: ['#e79d78', '#e8c98f', '#9eb7a2'], glow: 0.04
    }],
    ['status', 'Micro/StatusMark', '活动时间地点', {
      label: '本周末 · 上海西岸', status: 'done', doneColor: '#91ad91'
    }],
    ['intro', 'Components/SpotlightCard', '活动介绍', {
      children: '沿着河岸散步，遇见独立出版、手作器物和一杯慢慢喝完的咖啡。', spotlightColor: '#d99a74', shape: 'beam'
    }],
    ['route', 'Components/SpotlightCard', '周六街区漫游', {
      children: '周六 · 10:30 出发\n旧仓库 — 河岸步道 — 社区咖啡馆', spotlightColor: '#8eaaa0', shape: 'circle'
    }],
    ['market', 'Components/SpotlightCard', '周日慢闪市集', {
      children: '周日 · 11:00 — 18:00\n独立杂志、手作器物与街角音乐。', spotlightColor: '#d7b77f', shape: 'beam'
    }],
    ['register', 'local/subscribe', '预约活动名额', { buttonText: '预约活动名额' }],
    ['free', 'Micro/SquishSwitch', '免费场次筛选', {
      label: '只看免费场次', defaultChecked: false, trackOnColor: '#91ad91'
    }],
    ['rating', 'Micro/PeekRating', '活动期待值', {
      ariaLabel: '活动期待值', shape: 'heart', activeColor: '#e0a36f', size: 27
    }]
  ],
  motions: [['arrival', 'local/rise', '标题轻入', { durationMs: 360 }]],
  pages: [
    ['overview', '周末活动', [
      ['hero', 'heading', '活动主标题', 'hero', [7, 7, 86, 16], [7, 7, 86, 15], [5, 6, 90, 14], ['arrival']],
      ['status', 'status', '活动时间地点', 'status', [7, 26, 86, 9], [7, 24, 86, 8], [5, 23, 90, 7]],
      ['intro', 'card', '活动介绍', 'intro', [7, 40, 53, 28], [7, 36, 86, 22], [5, 34, 90, 19]],
      ['route', 'card', '周六街区漫游', 'route', [7, 73, 53, 20], [7, 62, 41, 26], [5, 56, 90, 17]],
      ['register', 'subscribe', '预约活动名额', 'register', [66, 45, 27, 20], [52, 62, 41, 26], [5, 76, 90, 15]]
    ]],
    ['schedule', '活动日程', [
      ['schedule-title', 'heading', '活动主标题', 'hero', [7, 7, 86, 16], [7, 7, 86, 15], [5, 6, 90, 14]],
      ['schedule-route', 'card', '周六街区漫游', 'route', [7, 31, 41, 25], [7, 30, 86, 18], [5, 25, 90, 19]],
      ['market', 'card', '周日慢闪市集', 'market', [52, 31, 41, 25], [7, 52, 86, 18], [5, 48, 90, 19]],
      ['free', 'control', '只看免费场次', 'free', [7, 64, 41, 13], [7, 75, 86, 10], [5, 71, 90, 9]],
      ['rating', 'control', '活动期待值', 'rating', [52, 64, 41, 13], [7, 88, 86, 9], [5, 83, 90, 9]]
    ]]
  ]
};

const learningPath = {
  id: 'learning-path',
  cover: 'learning-path.svg',
  name: '知序 · 学习路径',
  projectType: '教育科技',
  description: '从课程地图进入短练习，记录完成状态和学习反馈。',
  openLabel: '打开学习示例',
  components: [
    ['hero', 'TextAnimations/GradientText', '学习路径标题', {
      children: '为学习留一条清晰路径', colors: ['#b9d7c5', '#d9c48c', '#a9cbe2'], glow: 0.04
    }],
    ['progress', 'Micro/StatusMark', '本周学习进度', {
      label: '本周完成 3 / 5 课', status: 'done', doneColor: '#87b999'
    }],
    ['search', 'local/search', '课程地图搜索', { placeholder: '搜索课程、主题或练习' }],
    ['grid-card', 'Components/SpotlightCard', 'Grid 布局练习', {
      children: 'Grid 布局练习 · 12 分钟\n用两列轨道搭出一个自适应作品墙。', spotlightColor: '#a6c7b4', shape: 'beam'
    }],
    ['type-card', 'Components/SpotlightCard', '字体层级练习', {
      children: '字体层级练习 · 8 分钟\n给标题、副标题和正文安排阅读节奏。', spotlightColor: '#d4b57e', shape: 'circle'
    }],
    ['lesson-title', 'TextAnimations/ShinyText', '练习标题', {
      text: 'Grid，让内容自己找到位置', color: '#d5e8d9', shineColor: '#f4e6bd', trigger: 'hover'
    }],
    ['lesson-note', 'Components/SpotlightCard', '练习内容', {
      children: '十二分钟练习：定义列轨道、留出间距，再把卡片放进网格。试着缩窄画布，观察列数如何变化。',
      spotlightColor: '#a4c8b0', shape: 'beam'
    }],
    ['completed', 'Micro/SquishSwitch', '课程完成状态', {
      label: '本课已完成', defaultChecked: false, trackOnColor: '#84b994'
    }],
    ['rating', 'Micro/PeekRating', '学习反馈', {
      ariaLabel: '学习反馈', shape: 'star', activeColor: '#d9bd78', size: 27
    }],
    ['reminder', 'local/subscribe', '学习提醒邮箱', { buttonText: '订阅学习提醒' }]
  ],
  motions: [['settle', 'local/fade', '内容淡入', { durationMs: 380 }]],
  pages: [
    ['map', '课程地图', [
      ['hero', 'heading', '学习路径标题', 'hero', [7, 7, 86, 16], [7, 7, 86, 14], [5, 7, 90, 13], ['settle']],
      ['progress', 'status', '本周学习进度', 'progress', [7, 27, 86, 9], [7, 24, 86, 8], [5, 23, 90, 8]],
      ['search', 'search', '课程地图搜索', 'search', [7, 42, 86, 12], [7, 39, 86, 11], [5, 37, 90, 11]],
      ['grid-card', 'card', 'Grid 布局练习', 'grid-card', [7, 61, 41, 26], [7, 57, 41, 25], [5, 54, 90, 17]],
      ['type-card', 'card', '字体层级练习', 'type-card', [52, 61, 41, 26], [52, 57, 41, 25], [5, 74, 90, 17]]
    ]],
    ['lesson', 'Grid 布局', [
      ['lesson-title', 'heading', '练习标题', 'lesson-title', [7, 7, 86, 16], [7, 7, 86, 14], [5, 7, 90, 13]],
      ['lesson-note', 'card', 'Grid 布局练习', 'lesson-note', [7, 30, 86, 30], [7, 27, 86, 28], [5, 25, 90, 26]],
      ['completed', 'control', '本课已完成', 'completed', [7, 67, 40, 12], [7, 64, 42, 12], [5, 58, 90, 10]],
      ['rating', 'control', '学习反馈', 'rating', [53, 67, 40, 12], [52, 64, 41, 12], [5, 72, 90, 10]],
      ['reminder', 'subscribe', '学习提醒邮箱', 'reminder', [7, 84, 86, 11], [7, 82, 86, 11], [5, 86, 90, 10]]
    ]]
  ]
};

export const assemblyExamples = [studio, digest, controls, motionLab, shop, readingRoom, metrics, cityWeekend, learningPath].map(example => {
  const { id, cover, name, projectType, description, openLabel, components, motions = [], pages } = example;
  return {
    id,
    cover: cover || id + '.webp',
    name,
    projectType,
    description,
    openLabel,
    pageCount: pages.length,
    assetCount: components.length + motions.length,
    create: () => assembleExample(example)
  };
});

export function createStudioExample() {
  return assembleExample(studio);
}
