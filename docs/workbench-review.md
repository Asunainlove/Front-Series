# 设计素材工作台 · 审查与改进计划

目标是让开发者从公开组件目录保存可编辑资产，给语义槽位选择实际使用的方案，再交付可独立运行的 React 项目。用户在 2026-11-19 确认开放链接分发与资产参数修改。此决定更新了旧交接中“所有条目锁定”和“修改必须另存”的要求。

| 优先级 | 审查发现                                                                                     | 修复与验收依据                                                                                                                           |
| ------ | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| P0     | 旧 reducer 只接受 local/\*。新增适配器时把输入的任意键混入 props，还会接收对象原型上的名称。 | 源 ID 来自公开 registry 的精确匹配。编辑器和导入共用字段白名单，拒绝未定义字段。保存、原位编辑、重新打开与已激活方案使用相同的 assetId。 |
| P0     | 按显示名拼写安装地址遗漏条目。StarBorder 的源码在 Animations 下，工作台中的用途是按钮。      | 从 componentMetadata 和实际 registry JSON 生成逐 variant 的文件摘要、入口与依赖。用 registry 快照校验命令检查全部条目。                  |
| P0     | 以前的最终导出只提供 HTML 快照。用默认表单兜底会渲染错误实现。                               | 最终画布及导出应用共用 active 解析规则。测试未激活、失效引用、多个方案和动效顺序，实际编译并打开导出的 Vite 应用。                       |
| P0     | JSON 恢复和撤销会把旧项目写成新的 schemaVersion。历史面板没有把浏览器设计数据送入 Git。      | 保留导入原件和源版本。显式迁移为副本。Git 初始提交、手动提交和保护恢复均保存实际 journal 并可恢复到页面。                                |
| P1     | 两个候选共用一次大加载，单项失败或重试会清空另一个候选的输入。重播只更新按钮上的数字。       | 分别管理两个模块的 loading / ready / error，保留另一侧编辑状态。重播重新挂载实例，离开候选时卸载。                                       |
| P1     | ZIP 及外部项目可能包含自己的脚本、无效引用和额外目录项。                                     | 导入仅从受限结构读取 project.json，再经过 reducer 验证。导入测试覆盖容量、目录属性、重复路径、无效 ID、引用及损坏内容。                  |
| P1     | 全局站点公告遮挡工作台，编辑画布与预览的资源开销混在一起。                                   | 独立加载工作台路由。在桌面和手机检查阶段按钮、表单、双候选、语义画布和预览。                                                             |

## 每次发布的执行顺序

1. 资产目录维护者对照上游公开仓库、实际 registry item 与依赖，运行 registry 快照检查。标记变体、源修订和字段差异，保留上一版素材包。
2. 组件维护者给新字段配置类型、范围、默认值和用途。核对真实 JSX 和 TS 变体。通过双候选编辑、保存、回放与减少动效测试后开放预览。
3. 工作台维护者检查 undo / redo、同资产多页使用、断点独立、显式激活和删除引用保护。对不完整的方案保留语义占位。
4. 交付维护者把新旧项目各导出一次，检查分离清单，导入 ZIP，使用匹配的 registry 安装并运行独立应用。上游版本变化时保留原件并展示差异，让使用者决定迁移。
5. 本地历史维护者在临时 projects 根验证并发修改、未暂存数据的保护和按指定版本恢复。检查源码仓库和用户暂存文件的边界。
6. 发布前运行本页末尾的验证命令，记录渲染环境、通过数量与实际覆盖。每个后续修改都添加对应的回归场景。

## 2026-11-23 响应式布局复审

使用独立 Chromium 会话检查了 320 至 1440 CSS 像素的浏览器窗口。素材画廊重点检查三列、两列和单列布局。项目首页另测了 620px 侧栏切换点两侧、搜索空状态，以及三份草稿在网格和列表中的排列。页面、素材和项目名称都用过 120 字符的样本。

- **首页对齐。** 搜索图标与输入文字原先上下相差 30px。调整样式加载顺序和搜索框布局后，两者垂直居中。视图切换与「新建项目」也在同一行居中。窄屏导航按内容高度排列。
- **文字和卡片。** 项目名在状态标签前省略，保存时间与流程阶段可换行。列表为操作按钮分配独立空间。删除长名称项目时，修复前 320px 窗口中的页面宽度达到 1271px。现在删除和恢复提示均在可用宽度内换行。刷新后，从「已删除」可恢复同一份草稿。
- **画布和导出。** 页面名称保留完整可访问文本，小槽位优先显示名称。桌面、平板和手机画板按 16∶10、3∶4 和 390∶844 缩放。编辑器、独立 React 应用和 HTML 快照共用画板尺寸定义。

`npm run test:workbench:preview -- <构建目录> <截图目录>` 使用独立浏览器数据生成带草稿的首页截图。`scripts/workbench-shelf-layout.mjs` 检查搜索和工具栏对齐、卡片点击区域、页面横向滚动以及删除和恢复。`npm run test:workbench:e2e` 覆盖素材编辑、断点切换、从首页重新打开草稿及导出的页面。

[桌面项目首页](workbench-gallery/project-board.png) · [手机项目首页](workbench-gallery/project-board-phone.png) · [手机画布](workbench-gallery/project-canvas-phone.png)

## 2026-11-25 示例扩展与键盘验收

- 新增「余波 · 动效实验室」，使用已核验并单独安装的波形网格、带边框按钮、点击火花、评分控件和波形滑杆；桌面、平板、手机各自保存布局，并提供本地原创的暖色工作台封面。
- 项目侧栏新增独立「装配示例」页面，可按名称、类型和说明的多个词筛选。首次项目空白入口与最近项目中的原有示例卡片均保留。卡片网格在桌面、平板和手机上分别使用四列、两列和一列。
- 「光栈 · 灵感索引」继续使用项目多页搜索；导出 React 应用现在也会列出匹配页面，并可直接导航到结果，而不是仅回显搜索词。
- 项目类型改为与可视卡片同源的原生单选组，Tab、空格、方向键和必填校验都直接作用于可见控件；移除重复的隐藏下拉框及其不可见焦点。
- 验证增加示例搜索、四端断点溢出、动效实验室滑杆/键盘评分，以及 ZIP 交付的真实页面搜索能力断言。
- 截图： [桌面](workbench-gallery/examples-desktop.png) · [平板](workbench-gallery/examples-tablet.png) · [手机](workbench-gallery/examples-phone.png)。

## 2026-11-26 最终构建与浏览器验收

完成源码范围 ESLint、60 项工作台测试、生产工作台构建、生产浏览器画廊与示例测试、完整项目端到端及账号/手机只读分享端到端测试。跨设备示例画廊和动效实验室功能均在真实 Chromium 浏览器中验收。构建保留 React Bits 现有大分块提示；本次无新增运行错误。

### 320px 示例排版复查

示例页在 320px 窄屏改为纵向卡片：封面横跨卡片，标题、说明、操作按钮按阅读顺序排列。增加实际 320px 生产浏览器边界断言，覆盖图像宽度、内容边距、文案与操作区次序、无重叠和页面宽度，并将全页截图保存为 [320px 示例画廊](workbench-gallery/examples-320.png)。`npm run test:workbench:preview -- dist-workspace <截图目录>` 通过。

## 2026-11-26 导出 npm 依赖冲突防护

独立应用所选资产的 npm `dependencies` 先前按遍历顺序写入普通对象；同名依赖的后出现版本会静默覆盖早先版本。现在通过直接锁定的 SemVer 解析兼容范围，并将互相可满足的范围写成交集；空交集或无效范围会在构造素材包前明确失败，不再输出安装后必然冲突的 package.json。回归测试覆盖相交范围、根应用固定版本、互斥范围、非法范围以及当前 876 个公开 registry variants 的聚合安装计划。

## 2026-11-28 依赖安装计划与兼容安全更新

- 独立素材应用不再按遍历顺序静默覆盖同名 npm package 版本。锁定 `semver@6.3.2`，把来自多个 registry records 和根应用的 range 进行交集校验；不兼容版本和非法范围在打包前明确报错。
- 回归加入 scoped npm 名称、兼容交集、根应用 React 固定条件、冲突/无效范围，以及全部 876 个固定公开 registry variants 的聚合计划。实际 ZIP app E2E 已重新安装依赖、构建并渲染。
- 针对 public npm audit 在不使用 `--force` 的情况下更新兼容依赖：`fflate` 精确版本提升到 `0.8.3`（ZIP 读取路径），lock 同时刷新与项目范围兼容的传递依赖，包括 `concurrently` `9.2.5`、`shell-quote` `1.12.0`、`react-router-dom` `6.30.6`。直接组件与构建工具没有被提升到不兼容的大版本。
- 2026-11-28 `npm audit --registry=https://registry.npmjs.org`：从先前 32 项（含 4 项 critical）降到 11 项（0 critical，2 low、3 moderate、6 high）。剩余通告包括旧版 `mathjs`、`face-api.js` / 其 `node-fetch` 依赖、`sharp`、Vite 5、`vgpu`、以及 React Router 6 的跨大版本升级修复；这需要针对图像工具、数学编辑器、WebGL 背景、路由和安全测试分阶段升级，未执行 `npm audit fix --force`。
- 变更后验证：`npm run test:workbench` 67/67、`npm run lint:workbench`、`npm run build:workspace`、`npm run test:workbench:e2e`（独立 ZIP app build/render）、`npm run test:workbench:account`、`npm run test:local-git-service`（8/8）、`npm run test:workspace-service`（23 passed、1 platform skip）与 `npm run test:workbench:preview -- dist-workspace <截图目录>` 均通过。

### 大版本升级边界（移除未使用依赖之前的审计快照）

上一步兼容范围更新后的 public npm audit 曾为 11 项（0 critical：2 low、3 moderate、6 high）；随后下文记录移除了未使用的 mathjs 与 face-api.js npm dependencies，当前审计快照见下节。剩余需逐项评估 Vite、React Router、sharp、vgpu/MCP 等依赖的大版本升级或替代，不使用 `npm audit fix --force` 代替迁移测试。当前默认 npm registry 镜像未实现 npm audit 端点，复核命令需显式使用 `--registry=https://registry.npmjs.org`。

### 2026-11-28 清理未使用的直接依赖

检查整个源码和脚本后，确认 `mathjs` 没有被应用、构建或测试导入，`face-api.js` 的 npm 包也没有被本仓库导入；从根 package manifest 删除两项未使用直接依赖。GridScan 的可选摄像头功能仍保留原有固定版本 CDN loader 与模型来源，它是浏览器运行时加载而非 npm 包；因此 npm audit 清除的是包安装/lock 中的 `face-api.js` / `node-fetch` / `mathjs` 告警，不代表改变或宣称消除了其 CDN/runtime 信任边界。public registry 审计目前为 7 项（0 critical、4 high、3 moderate、0 low），剩余项均需后续独立评估大版本迁移。

## 2026-11-28 React Router 7 安全迁移

React Router 6 的公开 advisory 修复需要升级主版本。本项目采用 Declarative Routing、当前使用的 nuqs 也随包提供 Router 7 adapter，因此将 `react-router-dom` 升级至 `7.18.7` 并切换 `NuqsAdapter` 对应 adapter；保留现有 v6 风格的路由配置与导航 API。新增 `npm run test:router:e2e`，用独立 Chromium 和完整 Vite 开发 app 覆盖 `/asset-wizard`、组件深链、Nuqs provider 与 query 保留。生产全站 `npx vite build --outDir dist-router-review` 也通过，SEO 单测 8/8、工作台单测、ZIP app E2E、账号/分享 E2E、生产预览 E2E 和 lint 均通过。

迁移后 2026-11-28 public npm audit 曾为 5 项（0 critical、4 high、1 moderate）；最新迁移状态与当前公开 audit 数见第 25–26 节。保留 Node `>=22.21.0` 与 React 19 的当前项目基线，Vite / Rolldown 变化分独立兼容测试，不与 Router 迁移混为一个无边界大改。

## 2026-11-28 Vite build artifact check

While rebuilding after the lockfile refresh, a standalone workspace build exposed a Vite/HTML-entry assumption in the custom output plugin. The plugin now emits the standalone entry as the canonical `dist-workspace/index.html` through Rollup's emitted-asset API, and the production preview E2E asserts there is exactly one root HTML page and no stale `workspace.html`. The production output contains `index.html` and the 129-entry local preview manifest; the prior debugging build error is resolved. This verifies the exact directory expected by `npm start` / `npm run start:lan`, rather than only a successful Rollup exit.

## 2026-11-29 Vite 8 / Rolldown 构建迁移

- 将构建链更新到 Vite `8.4.0`、`@vitejs/plugin-react` `6.3.0` 与 `@tailwindcss/vite` `4.3.5`，使用 Node `22.21.0` 实机完整生产构建。新的 build reporter 明确显示 Vite 8 / Rolldown；剩余 >500 kB chunk 提示保留，未为消警而调宽阈值。
- `scripts/buildWorkspace.mjs` 保留 standalone workspace HTML 发布步骤；Vite 的 `generateBundle` 通过确切 `originalFileName + workspace.html fileName` 识别入口并通过 `emitFile(index.html)` 发布 canonical 输出，不再修改 Rolldown 的 bundle map。独立测试验证正常发布、缺入口失败和源/目标 mismatch 不破坏原文件；`buildWorkspace.test.mjs` 已纳入 `npm run test:workbench`。
- `studioExample.test.js` 将已移除的 `transformWithEsbuild` 替换为内置 `transformWithOxc`。Sound Lab 生成器改用同一个基于 Oxc 的 `soundCompiler.js`，保留 JS/TS 200 条 sound 输出生成、Prettier 格式、`sounds:check` 的无漂移检验和 Dot / Pebble / 完整引擎 goldens；不重新引入 esbuild。
- `npm run build` 完整通过：PropTable 检查 4,243 项，registry build 1,278 项，llms/sitemap/RSS 生成，Vite 8 生产站点 12,961 modules，OG 路由及 471 个 SEO 文档检查通过。公开 `Holo Mosaic` metadata 之前已有源码但生成索引/RSS 滞后；build 更新了 `llms.txt`、RSS 和 sitemap 的对应生成内容。
- 验证包括 63 项工作台测试 + 独立 build entry 与 sound tests、scoped ESLint、完整工作台/ZIP 导出 app E2E、账号/分享 E2E、生产画廊测试、独立 Router v7 smoke、SEO 8/8、Shape Magic 4/4 与全站生产 build。
- 最新 public npm audit 仍需以 `npm audit --registry=https://registry.npmjs.org` 复核；Vite 大版本迁移旨在消除旧 Vite/esbuild 路径中的 advisory，不代表所有图像/图形依赖告警自动消失。

## 2026-11-29 更新 Vite 与移除剩余未受支持的工具依赖

- 从 Vite 5 / plugin-react 4 / Tailwind Vite plugin 4.1 升级到 Vite `8.4.0`、`@vitejs/plugin-react` `6.3.0`、`@tailwindcss/vite` `4.3.5`。以 Rolldown/Oxc 的入口和插件行为重验 standalone 与完整文档站构建；保留已有 React Router 7/nuqs v7 路由适配。
- 移除暴露高危 libvips/libheif/librsvg 传递告警的 sharp 0.34.5，升级至 sharp `0.35.5`；增加媒体兼容测试覆盖 raw+alpha、去 alpha pixel read、JPEG/MozJPEG 和 WebP/alpha 输出，并验证使用的 libvips 版本。
- pin `vgpu@0.3.0`，使 ShapeWaves/AeroShards 保留真实上游 WebGPU 预览 API，同时去掉其客户端不需要的 `@modelcontextprotocol/server@2.0.0` 开发服务子包及相关安全通告。生产 Vite build 与所有预览测试重新验收。
- Vite 8 不再内置 esbuild；`generateSounds.js` 与代码生成 smoke test 统一使用 Oxc；sound recipes 和音频 engine source 有 golden tests。
- 最新 `npm audit --registry=https://registry.npmjs.org` 结果为 0 条（0 critical/high/moderate/low）。全站 build 还报告 React Virtualized 中的无关模块级 directive 及大型代码 chunk 提示，这些 warning 保留并已记录，未调阈值或屏蔽。
- 当次全量 `npm run build`、standalone `npm run build:workspace` 和生产 Chromium 预览均在最后锁定的 Vite `8.4.0` 上通过。`workspace.html` → `index.html` 校验在 Rollup asset emission 后运行；测试覆盖入口缺失及源/产物不同的失败分支。
- sound registry 由 Oxc 转译 TypeScript engine；`sounds:check`、音效 JS/TS golden 和 Sharp `0.35.5` 实际 raw/JPEG/WebP pipeline 测试通过。无需将 esbuild 加回主项目。

## 2026-11-29 ZIP 项目工具链与仓库工具链保持一致

独立导出项目模板此前仍固定使用 Vite 5 / `@vitejs/plugin-react` 4，虽然工作台本身和全站已升级到 Vite 8。`exportApp.js` 已同步 pin Vite `8.4.0`、plugin-react `6.3.0` 及 Tailwind Vite/Tailwind `4.3.5`，并保留 CSS-only 项目不安装 Tailwind 的行为。新测试将 ZIP 模板版本与仓库所用工具版本及公开 peer range 对照；真实 ZIP browser E2E 已在干净临时目录通过 npm install 和 Vite 8 build/render。

## 2026-11-29 装配示例页工作流说明

- 在独立「装配示例」页增加三步工作流说明：检查素材、安排响应式页面、绑定并交付。明确打开示例会创建新草稿，避免误以为会修改样例。首页原有紧凑示例区保持不变。
- 说明卡片在宽屏、平板和手机分别采用三列、两列、单列；补充生产预览 E2E 对步骤内容、结构和布局列数的断点断言。
- 验收：npm run test:workbench 67/67，npm run lint:workbench 通过，独立 Vite 8 工作台构建成功，生产 gallery E2E 通过；另以新建的截图目录检查桌面、390px 手机与 320px 窄屏布局。

## 2026-11-29 示例库扩充：零售选品与编辑阅读

- 新增「木白 · 日用选品」与「临页 · 慢读书目」两份两页样例，涵盖商品目录/心愿清单、专题搜索/文章阅读等真实交互；为两份样例制作独立 SVG 界面封面。工作台示例总数从 4 增至 6。
- 桌面卡片网格改为三列，与 6 个样例形成两行；平板为 2 列、手机为 1 列。README、AGENT 和首页示例卡片文案同步更新。
- 每份样例仍经同一真实 reducer 生成，覆盖三个断点、渲染方案解析、ZIP 导入/导出往返；增加对各自独立应用 JSON 资产清单和 Oxc JSX 编译的逐样例检查。生产浏览器 E2E 覆盖新入口、封面解码、五种视口无溢出，以及收藏开关、评分、心愿按钮和阅读页搜索导航。
- 验收：npm run test:workbench 69/69、npm run lint:workbench、独立 Vite 8 workspace 构建、生产 gallery E2E 均通过。桌面、390px 手机和 320px 窄屏截图在专用临时目录视觉复核，未替换仓库中已有的历史画廊截图。

## 2026-11-29 装配示例筛选与窄屏复核

- 独立「装配示例」页新增按项目类型筛选的胶囊按钮：全部、作品集、SaaS 产品、移动应用、创意工作室、电商品牌。筛选与原有多词搜索可组合使用，首页紧凑示例区不增加额外控件。
- 筛选控件使用 `aria-pressed` 表达当前状态，桌面横向排列，窄屏自动换行；按钮保持可触控尺寸和现有绿色强调色系统。
- 生产 E2E 增加筛选数量、单类结果和恢复全部列表的断言，并重新复核桌面、手机和 320px 页面无横向溢出。
- 验收：npm run test:workbench 69/69、npm run lint:workbench、独立 Vite 8 workspace build、生产 gallery E2E 均通过；最新截图位于 dist-filter-gallery-shots-20261129/。

## 2026-11-29 示例卡片补充资产规模信息

- 六份示例卡片的元数据由示例定义自动计算资产数量，并在项目类型、页数后显示「N 项资产」，让用户在打开草稿前能判断示例的复杂度。
- 资产数量来自组件资产与动效资产的真实 journal 定义，不复制另一套手工统计；单元测试逐示例校验元数据与回放后的状态一致。
- 生产工作台构建与 gallery E2E 重新通过，手机截图确认新增信息在窄卡片中仍能自然换行且不造成横向溢出。

## 2026-11-29 示例搜索与类型筛选的空状态修复

- 当关键词与项目类型组合后没有结果时，空状态按钮现在会同时清除搜索词和类型筛选，不会留下不可见的筛选条件。
- 生产 E2E 增加了「电商品牌 + 动效」无结果场景，以及「清除搜索和筛选」后恢复六份示例的断言。
- 重新完成工作台单测、Vite 8 workspace build 和生产 gallery E2E，保留原有断点与视觉检查。

## 2026-11-29 示例库新增 SaaS 经营分析场景

- 新增「微澜 · 经营看板」两页可编辑项目，补足 SaaS 数据分析场景：经营总览、演示数据状态、页面搜索、三项经营指标、渠道表现与可操作的渠道对比开关。
- 新样例由真实工作台素材和绑定方案构成，使用本地可预览的公开组件与工作台搜索 primitive；为搜索结果导航、开关状态、七份封面加载以及桌面/平板/手机三断点布局添加回归检查，并制作独立 SVG 看板封面。
- README 与 AGENT 当前说明同步到七份示例。生产 Chromium 验收实际打开样例、搜索并跳转到渠道页、操作控件；首页卡片、类别筛选与窄屏布局一并复核。
- 验收：npm run test:workbench 70/70、npm run lint:workbench、独立 Vite 8 workspace build、production gallery E2E 全部通过；桌面、手机、320px 截图在专用构建目录完成视觉复核。

## 2026-11-29 七份示例画廊截图

- 将七份示例最新 production gallery 截图另存为 `examples-seven-{desktop,tablet,phone,320}.png`，原先六份画廊的截图保留不覆盖。
- 桌面三列布局最后一张卡片居中；新增 E2E 几何断言保护单结果/孤行筛选状态的对齐。README 预览入口更新到七份示例图。

- 七份示例的生产预览截图现另存为 `examples-seven-{desktop,tablet,phone,320}.png` 并由 README 引用；既有六份截图仍保留。桌面单卡/孤行的中线对齐由 Chromium E2E 几何断言验证。

## 2026-11-29 独立 ZIP 应用回归复验

- 在七份示例与新画廊布局完成后重新运行 `npm run test:workbench:e2e`。隔离浏览器完整通过项目初始化、候选预览失败恢复、资产保存、绑定与未绑定占位、Git 检查点、ZIP 导入及旧 schema 显式迁移。
- 导出的独立 React 应用使用 Vite 8 安装并生产构建成功；Chromium 验证 JS-CSS、TS-TW 和空槽位均按导出状态渲染。
- 测试中的 StarBorder 模块请求失败是 E2E 主动注入的预览恢复场景，随后重试成功；整个命令最终以 PASS 结束。

## 2026-11-29 经营看板示例的独立 ZIP 运行验收

- 扩展 `scripts/workbench-e2e.mjs`：除既有的真实用户流程导出应用之外，还从「微澜 · 经营看板」样例生成第二份独立 ZIP，在临时目录安装其公开 registry 素材与 npm 依赖、运行 Vite 8 生产构建，并用 Chromium 实际打开。
- 浏览器验证经营总览渲染、搜索结果导航至渠道表现页、渠道开关操作，以及所有已绑定槽位都能渲染；同时断言导出页数和资产清单与示例元数据一致，ZIP round-trip 状态不变。
- `npm run test:workbench:e2e` 通过，最后输出 `PASS metrics ZIP`。新导出包构建显示一个 531.59 kB 的 chunk-size warning；工作台原有阈值未调整，该 warning 如实保留。

## 2026-11-29 Git helper 无效恢复请求不再写保护检查点

- 新增回归测试后发现：restore 对不存在的 commit 先写入保护检查点，再返回 404；无效请求因此会改变项目 HEAD。现将 revision 解析与目标树 allowlist 校验提前，在确认目标有效后才建立保护检查点并执行恢复。
- 新测试确认不存在的 commit 返回 404，HEAD 不变，工作区设计仍保持原值且状态差异仍可见；已有的恢复锁、恢复删除、暂存隔离和路径检查仍然通过。
- 验证：`npm run test:local-git-service` 9/9、helper scoped ESLint、`git diff --check` 均通过。

## 2026-11-29 搜索与类型筛选的完整分类导航

- 搜索词过滤结果时，类型筛选项现在仍以完整七份示例目录生成，不会因当前命中结果暂时隐藏其他类别，便于直接组合搜索与筛选。
- 结果计数改为以完整目录为分母，例如搜索命中 1 个时显示「1 / 7 个示例」。
- 生产 E2E 验证搜索“动效”后仍显示六个筛选按钮和 1/7 计数，随后选择电商品牌得到空状态，清除搜索与筛选后恢复全部示例。
- 验收：70 项工作台单测、workbench lint、独立 Vite 8 build、production gallery E2E 全部通过。

## 2026-11-29 项目架支持按类型和组合关键词搜索

- 本地草稿摘要新增安全的 `projectType` 字段。新保存草稿直接携带类型；已存在的旧草稿可从其 `start` journal action 读取类型，摘要仍不暴露原始 journal。
- 项目搜索现在将名称与类型合并并按空格拆词作交集匹配；项目卡片同时展示类型标签。示例搜索逻辑和示例类型筛选保持独立。
- 回归覆盖类型元数据写入、旧草稿迁移、journal 隐私、纯类型搜索、跨名称和类型的多词搜索及排除不匹配类型。
- 验收：工作台测试 71/71、lint、独立 workspace build 和生产 Chromium gallery/project-shelf E2E 全通过；桌面与手机项目卡片截图已复核。

## 2026-11-29 项目架的类型检索与卡片标签

- 本地草稿摘要增加 `projectType` 安全元数据：新快照直接写入类型，既有 journal 从 start action 兼容恢复；列表摘要不回传 journal。
- 项目架搜索把名称和类型作为统一字段，按空格拆词进行交集匹配；卡片元信息加入柔和的项目类型标签，搜索提示和空状态说明同步更新。
- 生产 Chromium 测试覆盖仅按「作品集」查找、名称+类型跨字段组合搜索、其他类型无匹配，并检查网格/列表视图各断点的标签与溢出；桌面和手机列表截图已在临时验收目录视觉检查。
- 验收：`npm run test:workbench` 71/71、`npm run lint:workbench`、独立 Vite 8 workspace build、production preview E2E 通过。

## 2026-11-29 项目类型搜索的兼容性与 Git 恢复安全复核

- 项目类型进入草稿列表搜索与卡片标签；新项目摘要保存类型，旧草稿可从 start journal 兼容恢复。按类型、多词跨名称/类型匹配及无匹配场景在生产浏览器中通过。
- Git helper 新增对“存在但包含受控路径符号链接模式”的恶意检查点回归：目标树模式校验先于保护提交；拒绝时返回 400，HEAD 与工作区设计内容均未改变。
- 验收：工作台测试 71/71；`npm run test:local-git-service` 10/10；生产 workspace build、Chromium preview E2E、helper/工作台 lint 和 scoped diff check 均通过。桌面及手机列表视图已复核类型标签与操作区布局。

## 2026-11-29 多类别项目检索生产验收

- 项目架生产 E2E 现在保留不同类别的真实草稿，不再仅用同类型样本验证搜索：作品集返回 2 项、移动应用返回 1 项、SaaS 产品返回 0 项；名称与类型组合查询交集缩小到指定项目。
- 项目搜索提示收短为「搜索名称或类型…」，在桌面搜索栏可读性更好；卡片类型标签在网格/列表视图下均可见。
- 验收：工作台测试 71/71、lint、独立 workspace build、production preview E2E；视觉检查桌面和手机网格/列表四种画面。

## 2026-11-29 本机 Git 项目创建失败可安全重试

- 项目初始化在首次 Git 检查点失败时此前会删掉内存登记、却遗留同名半成品目录，使用户用同一 ID 重试时撞上 `EEXIST`。现在仅对本次成功创建且尚未完成登记的目录执行验证后清理：确认路径仍位于项目根、真实路径未变、顶层条目属于受控清单且无链接/硬链接异常，再原子移入随机隔离名并清理。
- 如果路径或内容已偏离创建事务预期，helper 不递归删除该目录，而是拒绝清理并把原因附到错误信息。
- 登记文件快照移入串行写队列执行，避免并发创建时后排写入使用排队前的旧 registry 快照。成功响应在登记持久化后发送，避免响应发送异常触发错误回滚。
- 回归注入首次 initial checkpoint 失败，确认没有注册项目或残留目录，随后同 ID 重试成功。`npm run test:local-git-service` 11/11，workbench lint 与 scoped diff check 通过。

## 2026-11-29 第八份可编辑示例与示例画廊收尾

- 新增「拾光 · 城市周末节」活动策划草稿，含周末活动介绍、双日日程、邮箱名额预约、免费场次开关和期待评分；日期使用相对周末标签，避免静态演示内容过期。
- 为活动页设计 desktop/tablet/phone 独立槽位布局，并制作与真实内容对应的 SVG 封面。README 与维护说明同步到八份示例。
- 三列桌面画廊的最后两张卡片现作为一组居中，单卡孤行继续单独居中；生产浏览器 E2E 校验末行中点、分类数量、八个封面加载、活动开关/预约预览及 1440/768/390/320px 响应式布局。新增单测保证所有示例跨页面槽位 ID 唯一，并检查城市活动示例每页每断点的槽位不重叠。
- 验收：`npm run test:workbench`、`npm run lint`、`npm run build:workspace`、production preview Chromium E2E 全通过；最新八示例截图位于 `docs/workbench-gallery/examples-eight-{desktop,tablet,phone,320}.png`。

## 2026-11-29 第九份教育科技学习路径示例

- 新增「知序 · 学习路径」双页草稿，演示课程地图搜索、Grid 练习页跳转、完成状态、星级反馈和学习提醒邮箱；桌面、平板、手机布局分开保存。
- 增加独立 SVG 封面、教育科技类型筛选、Production E2E 交互检查，以及每个页面/断点槽位互不重叠的回归测试。
- README 同步为九份示例，画廊截图更新为 `examples-nine-{desktop,tablet,phone,320}.png`。
- 验收：工作台测试 74/74、全仓 lint、standalone build、Production Chromium gallery E2E 通过。

## 2026-11-30 新建项目类型与装配示例保持一致

- 新建项目类型目录新增「活动策划」和「教育科技」，让城市周末节与学习路径示例使用的类别也可用于空白项目；类别定义集中在 `projectTypes.js`，旧草稿的自定义类别仍会继续显示。
- 新增单元测试，断言所有装配示例的类别均可选择、类型无重复且自定义旧类别兼容；生产浏览器流程覆盖新类别的可见性/选择，并在 320px 窄屏复核八类双列布局。
- 同步 `AGENT.md` 中的示例数量与类型模块职责；CHANGELOG 中英文条目同步更新。
- 对独立工作台入口增加隐私回归：`workspace.html` 不允许引入上游 Google Analytics/gtag 或远程 `<script>`；主站文档页仍保留既有统计逻辑，但 `/asset-wizard` 与 standalone build 不经过该入口。
- `--lan` 工作区服务进一步收紧：非本机请求只能访问 `/info` 与匿名只读分享，账号、会话、项目列表、保存、删除和分享管理 API 全部保持本机可用；启动日志明确提示明文 HTTP 与 HTTPS 反向代理边界，并补充路由策略测试。
- 只读分享请求在浏览器端显式使用 `credentials: omit`，不会把当前账号 Cookie 带到分享读取；`accountSync.test.js` 增加回归断言。
- 验收：`npm run test:workbench` 78/78、`npm run lint:workbench`、`npm run test:local-git-service` 11/11、`npm run test:workspace-service` 24 passed / 1 platform skip、当前源码的 `npm run build:workspace`、`npm run test:workbench:e2e` 和 `npm run test:workbench:preview -- dist-workspace dist-continue-preview-20261130` 全部通过；生产截图已复核 320px 类型卡片双列布局。

## 2026-12-01 当前工作树完整验收

- 新项目类型目录与九份装配示例对齐；工作台回归覆盖 320px 类型双列、两类新增类别选择、隐私入口、LAN 路由限制和匿名分享不携带账号 Cookie。
- 当前工作树验证：`npm run test:workbench` 78/78；`npm run test:local-git-service` 11/11；`npm run test:workspace-service` 24 passed、1 项 Windows 文件 symlink 权限限制跳过；全仓 lint、文档格式/链接检查、prop-docs、code-injection、shape-magic、boot、SEO、media、sounds 测试均通过；`npm run audit:security` 报告 0 vulnerabilities。
- 浏览器验收：开发版完整装配/Git/ZIP E2E 通过，并对两种导出 ZIP 实际安装依赖、构建和打开；生产预览 129 项画廊、模块重试、示例响应式布局和项目导入通过；账号注册/登出/登录、云同步、分享授权/撤销、匿名手机预览和主站 Router 直达路由均通过。独立生产构建在 `dist-acceptance-20261201/` 完成；桌面和手机截图保存在 `dist-acceptance-shots-20261201/` 并经人工查看。
- 为保护工作区已有约 483 MB 的 `dist/`，完整 `npm run build` 在 TEMP 中由当前工作树的隔离副本运行：12,963 modules、8,457 files、471 个 SEO route documents，canonical metadata、internal links、sitemap 与 404 验证成功。独立工作台和全站构建都仍报告若干 minified chunks 大于 500 kB；这是已知体积警告，不是构建失败。
- 此轮未改依赖、未提交或推送。账号、云端项目与公网服务仍是可选项；LAN 只读分享为明文 HTTP，敏感分享须走受信任的 HTTPS 代理。全站依赖审计为本次当前锁文件快照，不构成未来更新的保证。

## 2026-12-01 Git helper ACL 与路径竞态回归

- Windows discovery 目录现在设置为仅当前 SID 可访问并移除继承 ACL；ACL 配置失败时启动中止并清理临时配对目录。当前 Windows 实机测试确认只有当前用户的完全控制 ACE，且没有继承 ACE。
- Git 启动前同步复验 projects 根目录、项目目录和 `.git` 目录的精确文件 identity、canonical path、reparse 状态及受控 Git 配置；Git 使用相对 `.git`/worktree 路径，避免子进程启动后再次通过绝对项目路径寻址。
- 新增攻击回归：在 checkpoint 通过异步项目解析后，将项目路径短暂换成指向隔离源码仓库的 junction；最终 spawn guard 拒绝该操作，源码 HEAD 与工作区保持不变。
- Git 命令白名单移除未使用的 `checkout` 和 `symbolic-ref`，新增拒绝测试，保持服务仅开放当前流程实际使用的操作。
- 验收：`npm run test:local-git-service` 16/16、`npm run lint:workbench`、`npm run test:workbench:e2e`、`git diff --check` 通过。Windows 子进程工作目录固定行为另由临时目录探测确认。
- 残余边界：Node 的路径式文件操作及 `spawn(cwd)` 都不能将同步 identity 检查与后续文件打开/重命名或 Windows `CreateProcess` 原子绑定；拥有相同用户权限的恶意进程仍可能竞争最后的检查/操作窗口。因此本轮缩小并回归覆盖了 Git 启动 TOCTOU，但不构成对所有文件操作或同身份本机攻击者的完全隔离保证。

## 2026-12-01 projects root、registry 与失败清理复核

- 保留 createGitService 原有的递归建根目录行为，但改为从最近的既有普通目录锚定 CWD，逐层相对创建并验证 canonical path 和目录 identity；创建结束后再次核对最终目录 identity。新增深层缺失 root 创建和服务重启后 registry 恢复测试。
- registry 读取使用锚定目录中的相对文件名、lstat 与打开后 descriptor identity 复核；更新通过同目录独占临时文件、fsync 和原子 rename。移除重复的 root-CWD helper 和未使用变量。
- 失败项目清理改为 projects root 下的同步相对操作，重命名前后比较目录 identity；递归验证生成文件的精确 allowlist，并对 .git 树拒绝 reparse 点和多硬链接。新增 app/src 深层未知文件注入回归，确认清理被拒绝且文件保留。
- 验收：local Git helper 19/19、workbench lint、git diff --check、完整 workbench E2E 均通过；两个导出 ZIP 均安装依赖、生产构建并通过浏览器交互。指标导出出现既有 531.59 kB chunk warning，构建成功。
- 残余边界：目录 identity 检查不能与 Windows/Node 后续路径操作或递归删除原子绑定；具备同等本机权限的恶意进程仍可能竞争最后的检查/操作窗口。.git 元数据允许自身普通文件结构，helper 不提供 OS 级同身份进程隔离。

## 2026-12-01 registry 历史快照与差异报告

- 资产来源快照现在保留经验证的完整 props schema；快照重建仅接受允许字段，并以当前全部 876 个 registry variant 回归验证创建、往返和不可变性。
- 版本比较涵盖 source/registry identity、variant、entry、revision、fingerprint、依赖、完整 props schema 与已保存参数的当前 contract。旧快照没有 schema 时明确报告无法完整比较；原历史资产只读保留，当前条目另存为新资产。
- 浏览器验收实际导入历史 registry 资产，确认编辑表单不可用、“查看当前版本并另存”定位公开目录、另存后旧资产仍保留。`npm run test:workbench` 84/84、`npm run lint:workbench`、`git diff --check` 与完整 `npm run test:workbench:e2e` 通过。
- 两个 ZIP 导出应用均安装并生产构建；指标应用保留 531.59 kB chunk-size warning。临时 E2E 产物位于 `C:\Users\loasu\AppData\Local\Temp\rb-acceptance-4o6c7J`。

## 2026-12-01 高成本 WebGL 源快照

- `resourceCleanup.test.js` 新增规范化 LF 后的 SHA-256 源快照，锁定 Aurora、FluidGlass、Lanyard 三个高成本 WebGL/Three adapter；源变化会要求先审查 mount/unmount cleanup，再显式更新快照。现有资源释放标记测试仍覆盖 58 个 Canvas 与 43 个 WebGL adapter。
- 这属于源级变更审查门禁，不等同于浏览器运行时 GPU 资源 teardown 测试。
- 验收：资源清理定向测试 4/4、`npm run test:workbench` 85/85、`npm run lint:workbench` 和 `git diff --check` 通过。

## 2026-12-01 独立导出依赖组合验收

- `scripts/workbench-e2e.mjs` 现在用正式 reducer 创建真实 JS-CSS 导出夹具：FallingText/Matter、Lanyard/Three，以及包裹本地标题的 AnimatedContent/GSAP；先验证 ZIP 往返、渲染绑定、npm 依赖、CSS target 文件和不引入 Tailwind，再通过官方固定 registry 镜像安装并执行独立 Vite production build。
- E2E 另用生产 installer 模板和真实 SoundPebble registry item 安装递归依赖 SoundEngine，检查两份固定 registry entry 均落入 vendor 目录。
- 验收：`npm run test:workbench:e2e`、`npm run lint:workbench`、`node --check scripts/workbench-e2e.mjs`、`node --test src/tools/asset-wizard/installPlan.test.js`（5/5）和 `git diff --check` 通过。Three 依赖导出应用构建成功，产生 1,118.69 kB 的既有阈值告警；没有在浏览器中挂载 Lanyard，因此本项不覆盖 GPU runtime teardown。
- 临时验收目录 `C:\Users\loasu\AppData\Local\Temp\rb-acceptance-Qfmbps` 保留；本轮没有清理其他产物、提交或推送。

## 2026-12-01 独立导出按资产懒加载

- `exportApp.js` 将每个已绑定 registry 实现生成独立动态导入；runtime 缓存 `React.lazy` 类型，以 Suspense 展示加载状态，并用局部错误边界提供刷新重试。
- 浏览器 E2E 故意阻断真实 GradientText chunk，验证加载失败提示与刷新恢复；两页指标导出验证首页不请求第二页的 ShinyText/SquishSwitch，导航后再加载对应模块。
- Matter/Three/GSAP JS-CSS ZIP 完整安装、构建成功。最新输出的入口为 368,565 bytes（gzip 112.26 kB），Matter、GSAP、Three 分别独立成 chunk；Lanyard/Three chunk 仍为 540.33 kB 并触发 Vite 500 kB 警告，但不再属于入口 chunk。没有在浏览器中挂载 Lanyard，故不覆盖 WebGL teardown。
- 验收：`npm run test:workbench` 85/85、完整 `npm run test:workbench:e2e`、`npm run lint:workbench`、导出单测 5/5、`npm run docs:check` 和 `git diff --check` 通过。临时目录 `C:\Users\loasu\AppData\Local\Temp\rb-acceptance-xNcCk1` 保留。

## 2026-12-01 Git helper 配置来源隔离

- `runGit` 以大小写不敏感方式清除继承的 `GIT_*` 环境变量；调用方额外环境只允许 helper 实际使用的 `GIT_DIR`、`GIT_WORK_TREE`、`GIT_INDEX_FILE`，拒绝 `GIT_CONFIG_COUNT` 等配置注入键。
- 项目 `.git/config` 的严格工作台配置校验拒绝 `[include]`，避免把仓库配置扩展到外部文件。回归验证继承的 `color.status=always` 不影响输出，并确认包含配置的项目在启动 Git 前被拒绝。
- 验收：`npm run test:local-git-service` 21/21、Git helper 两文件 ESLint、`git diff --check` 通过。
- 此项不消除 Node/Windows 路径检查与后续文件操作之间的同权限进程 TOCTOU 窗口；现有限制仍以第 48、49 项记录为准。未提交、未推送、未操作远端。

## 2026-12-01 高成本 WebGL 预览运行时卸载

- 完整 Chromium E2E 在独立空白测试页真实挂载并卸载 Aurora、FluidGlass、Lanyard，按 WebGL handle identity 检查 program、shader、buffer、VAO、texture、framebuffer 的释放，并核对动画帧、Resize/Intersection/MutationObserver 和组件全局/canvas 事件监听回到基线。
- 三个组件的应用自有 WebGL 资源均在卸载时释放；Lanyard 的环境 PMREM target 与 CanvasTexture 也未留下应用来源的 handle。对 Three.js 0.180.0 的源码核对确认，测试剩余仅来自 `WebGLState` 创建的最多四个内部占位纹理，以及 `WebGLRenderer` 创建的最多三个内部 framebuffer；测试按 allocation stack 分类并设上限，避免将库内部对象误报为 Lanyard 资产泄漏。
- 此观测不测 GPU 驱动实际内存，也不证明 Three.js 内部 handle 的长期回收策略；没有通过私有 API 删除它们或强制丢失 renderer context。
- 验收：`npm run test:workbench:e2e` 完整通过（包含用户流程、WebGL 卸载、两个导出应用安装/构建/交互和递归 registry dependency）；资源夹具及 E2E ESLint、`node --check scripts/workbench-e2e.mjs` 通过。Lanyard 独立异步 chunk 的 540.33 kB Vite 警告仍存在。

## 2026-12-01 主站工作台代码分块边界

- 当前工作树的隔离全站 Vite sourcemap 构建中，`account` chunk 为 436.07 kB minified、Vite 估算 gzip 118.96 kB；sourcemap 主要归因到固定 registry 锁数据（约 374 kB 源码），其后是 `Canvas.jsx` 与工作台模型。该 chunk 不是账号面板自身的体积指标。
- 它属于懒加载的 `/asset-wizard` 路由依赖；用户进入该路由或对其链接触发意图预取时才加载，不在首页初始路由中。`react-router-e2e.mjs` 现在覆盖主页不请求工作台模块、直达工作台会加载对应模块。
- Vite 的 500 kB 提示按 minified 未压缩字节数计算，不等同于实际 gzip 传输成本。本次没有为消除提示而改警告阈值或重构同步工作台模型；若要拆分 registry 数据，应以路由级网络与交互测量证明收益后再做。

## 2026-12-01 导出项目按页面延迟加载 Three

- 独立导出应用的 Lanyard sourcemap chunk 约 540.18 kB minified、139.75 kB gzip；只包含 `three.core.js`、`three.module.js` 与 Lanyard registry 实现，没有额外误入的应用依赖。源码映射产物保留在 `C:\Users\loasu\AppData\Local\Temp\front-series-lanyard-source-map-20261201`。
- `scripts/workbench-e2e.mjs` 将 Three 资产放在第二个导出页面：生产首页不请求 Lanyard chunk；导航到 3D 页面后才请求，并在 Chromium 中实际创建 canvas 且无 page error。
- 最新完整 `npm run test:workbench:e2e` 通过；导出入口 368,610 bytes，Three/Lanyard 保持独立异步加载。Vite 仍报告该 chunk 超过 500 kB minified 阈值；由于其是用户打开 3D 页面时才加载的功能本体，本轮保留告警而不改阈值或替换上游实现。

## 2026-12-01 Git 工作树读取拒绝外部硬链接

- `/status` 与 `/diff` 会让 Git 读取受控工作区文件；此前这两个只读接口没有复用 checkpoint/restore 的单硬链接检查。用 `project.json` 指向项目外文件的硬链接可复现 `/status` 返回 200。
- `checkedGit` 在运行 `status` 或 `diff` 前复用 `currentManagedFiles`，并通过 `runGit` 的同步 `assertPath` 回调在 `spawn` 前复验受控文件；拒绝链接数不为 1、reparse 或非普通文件。回归覆盖预检后的硬链接替换，并确认接口返回 400 且响应不包含项目外哨兵内容。
- 验收：`npm run test:local-git-service` 23/23、`npm run lint:workbench`、格式检查、文档链接检查及 `git diff --check` 通过。检查不能消除最终同步检查与 Git 实际打开文件之间同权限进程可竞争的 TOCTOU 窗口。

## 2026-12-01 当前工作树 CI 与浏览器复验

- 依赖审计为 0 vulnerabilities；全仓 ESLint、PropTable 4,243 项检查、格式与文档链接检查均通过。专项测试：workbench 85/85、local Git helper 23/23、workspace service 24 passed / 1 Windows symlink-permission skip、docs 5/5、code injection 3/3、Shape Magic 4/4、boot 13/13、SEO 8/8、media 1/1、sounds 3/3。
- CI 四条 Chromium 流程在当前工作树全部通过：完整工作台与 ZIP app E2E、账号/分享 E2E、主站 Router 7 E2E、独立生产预览 E2E；覆盖真实注册/登录、云端保存和分享撤销、响应式画廊、项目导入、ZIP 安装/构建，以及页面按需加载 Three/Lanyard。
- 独立工作台生产构建通过；完整 `npm run build` 也在由当前 HEAD、全部 tracked diff 和 4 个 untracked source files 组成的 TEMP 隔离副本中通过：12,963 modules、8,457 个输出文件、471 个 SEO route documents。内部链接、canonical metadata、sitemap 与 404 检查均成功。原工作区 `dist` 在构建前后保持 8,457 个文件、483,328,423 bytes，未被覆盖。
- Vite 仍报告 standalone workbench 的 account 543.98 kB 与 Lanyard 540.19 kB minified chunk 提示；指标导出入口为 374.69 kB，未触发该提示。Three/Lanyard 只在打开对应 3D 页面时加载。主站构建仍有若干大型按需加载 chunk 与 React Virtualized 的第三方 module-directive warning，均未通过调阈值或屏蔽方式隐藏。
- 独立 Chromium 生产预览记录首页 202,095、`/asset-wizard` 343,203、`/tools/texture-lab` 739,444、`/components/lanyard` 839,976 encoded JavaScript body bytes，四页均无 page error。首页与工作台没有请求 TextureLab、Three 或 LanyardDemo chunk；对应工具/组件路由才加载。新增 `scripts/site-production-e2e.mjs` 将这些边界纳入 full-site build 后的 CI 检查。

## 2026-12-01 移动应用示例补全触控偏好流程

- 保留「序列 · 交互控制台」的原有触控开关和长按确认，在第二页增加触觉反馈、专注模式、灵敏度滑杆与长按保存；桌面、平板和手机断点布局均独立定义。
- 模型测试校验两页和全部绑定槽位，并检查布局不重叠；生产预览 E2E 实际切换页面、操作两个开关和滑杆，并完成长按保存。
- 保存按钮只演示长按成功反馈，不写入设备系统设置；页面说明已明确这一原型边界。README 展示的桌面、手机和 320px 窄屏截图由生产预览生成。
- 验收：工作台单测 86/86、工作台 lint 和 production gallery Chromium E2E 通过；E2E 覆盖页面切换、两个开关、键盘调节滑杆、长按保存、320px 无横向滚动及说明卡不裁切，并生成桌面/手机/320px 截图。

## 2026-12-01 本机 Git 历史启动状态与重连

- 历史面板连接前通过 Vite 同源端点检查 loopback helper 健康状态；健康检查限定本机来源、无缓存并带超时，不暴露配对码或访问令牌。服务未启动时显示明确状态，重试期间禁用重复连接并标记忙碌。
- 完整浏览器 E2E 模拟 helper 暂不可用，再恢复健康检查并确认用户可重新连接、继续项目流程。
- 验收：`npm run test:local-git-service` 23/23；完整浏览器 E2E、工作台 lint、格式与文档链接检查通过。
