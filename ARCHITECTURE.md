# Architecture / 架构说明

[English](#english) · [简体中文](#简体中文)

This guide describes the current Front-Series source tree. File paths are repository-relative. For install and user workflows, see the [README](README.md); for security reporting, see [SECURITY.md](SECURITY.md).

<a id="english"></a>

## English

### Runtime map

```mermaid
flowchart LR
  B[Browser] --> R[React Router: /asset-wizard]
  R --> W[Lazy Workbench shell]
  W --> D[Lightweight project dashboard]
  D --> DS[Draft list: useDashboardSession]
  DS --> L[localStorage + IndexedDB]
  D -. open or create workspace .-> E[Lazy WorkbenchEditor]
  E --> M[Model + catalogue + pinned registry]
  E -. asset stage .-> G[Lazy asset galleries and editors]
  E -. layout stage .-> C[Lazy responsive Canvas]
  E --> S[Session journal and recovery]
  S --> L
  D --> I[Import trigger]
  I -. on click .-> IR[Lazy import/recovery dialog]
  D --> AT[Account trigger]
  E --> AT
  AT -. on first open .-> AP[Lazy AccountPanel]
  AP --> A[Optional account and share API]
  A --> DB[(SQLite workspace)]
  E -. development only .-> H[Loopback Git history helper]
```

The main site route is declared in `src/App.jsx` and lazy-loads `src/pages/AssetWizard.jsx`. The page-level workbench initially renders a lightweight dashboard; `WorkbenchEditor.jsx` and the model/registry graph are split behind the open/create workspace action. Canvas, account, import/recovery, and development history have their own interaction- or stage-driven loading boundaries. The standalone workbench build uses `workspace.html` and `vite.workspace.config.js`; `scripts/buildWorkspace.mjs` verifies the generated canonical entry before publishing `dist-workspace/index.html`.

### Workbench state and persistence

- `src/tools/asset-wizard/Workbench.jsx` is the dashboard shell and request router. It uses `ProjectDashboard.jsx`, `useDashboardSession.js`, and the data-only `exampleCatalog.js`; it does not import the full project model or registry.
- `ProjectDashboard.jsx` keeps the two search queries and project view preference. `projectShelfIndex.js` orders and indexes summary rows when the shelf changes. Browsing examples unmounts project cards rather than retaining a hidden grid.
- `npm run dev` opens the standalone workbench; `npm run dev:catalog` starts the companion site. Only the standalone build uses `workbench-public-assets.mjs` to emit gallery covers, demo images, and the upstream notice instead of copying the catalogue's public directory.
- `WorkbenchEditor.jsx` loads on open/create, `Candidates.jsx` on entering the asset stages, and `studioExample.js` on opening an example. The editor keeps `projectManifest.js` and the download helper available offline; HTML/brief and ZIP generation load on demand.
- The responsive `Canvas.jsx` is lazy-loaded at the layout stage; the development history panel is lazy-loaded in development. `AccountPanel.jsx` and the dashboard import/recovery dialog load on their respective user actions.
- `model.js` defines the project schema and reducer; `assetDomain.js` owns local primitives, semantic roles, registry asset normalization, and compatibility checks. User changes are recorded as journal actions; `workbenchSession.js` provides replay, undo, redo, and workspace IDs.
- `undoWindow.js` keeps at most 16 transient recent states for topology-preserving edits only when the topology is small and the estimated state footprint is at most 512 KiB. The journal remains the persisted/exported source of truth; structural edits and large states use full replay.
- `draftOwnership.js` holds a per-project browser lock from before reading a draft through editor cleanup and the final pending write. A competing tab must cancel or open a new ID; deleting a locked draft is rejected, and deletion also fails closed when lock support is unavailable. Environments without lock support never silently write to an existing ID. `loadLocalDraft.js` handles legacy snapshot selection separately.
- Dashboard cloud opens carry the fetched revision into the new editor session. A save uses that exact base revision and the service's compare-and-swap check; editor acknowledgements update the live session even when browser storage is unavailable.
- `storage.js` opens IndexedDB version 3 and adds a separate `draftSummaries` store without changing existing draft/archive records during upgrade. Save, trash, and restore write a draft and its summary in one transaction. Listing reads summary rows and draft keys, fetching full records only for missing or malformed summaries. Backfill is best effort, rechecks the current row inside its write transaction, and never replaces a valid concurrent summary. Version-change handlers close old connections; an older tab that blocks an upgrade must be closed or reloaded. `draftSummary.js` owns the display metadata and validation.
- `useDraftAutosave.js` stamps each edit once for both stores. `draftSnapshots.js` keeps unconfirmed writes under per-project localStorage keys; only an acknowledged IndexedDB write may rotate the shared mirror. `draftShelf.js` merges the two sources without replaying the editor. Opening an already mirrored version does not write it again. Cloud sync is a separate, explicit action.
- The model keeps candidate loading state, saved component/motion assets, page slots, per-device layouts, and binding plans as separate data. Editing geometry does not mutate asset props or bindings.
- `documentCodec.js` limits the final UTF-8 JSON to 16 MB and the expanded journal to 64 MB and 50,000 actions. Long journals are serialized once before compression to avoid an extra full-document copy. A compressible journal may cross the file limit in memory, but every file must still fit on the wire. Migration checks that its rewritten history can be saved. Cloud sync compares the decoded document, not its gzip bytes, and keeps its separate request limit.

### Rendering and asset trust boundary

- The editor uses generated asset labels, schemas and pinned revisions. The asset gallery loads the browsing descriptions and cover references. `archiveReader.js` validates imported ZIPs. Full ZIP exports use `installPlan.js` to resolve the registry installation dependencies.
- `assetDomain.js` owns the asset trust boundary used by `model.js` and `assemblyRuntime.js`; `catalog.js`, `sources.js`, `registrySchema.js`, and generated registry locks describe the selected public catalog snapshot, source variants, integrity data, dependencies, and supported props.
- `ReferenceGallery.jsx` and `AssetEditor.jsx` let users compare and configure candidates. A saved asset is not automatically inserted into a page.
- `Canvas.jsx` edits semantic placeholders and independently stored desktop, tablet, and phone geometry. It does not mount bound component implementations.
- `assemblyRuntime.js` validates each slot's latest saved component and motion layers. The canvas, static HTML, and implementation brief all consume the same preview-or-reason result. A blocked layer leaves the entire slot as a placeholder without falling back. The separate installable React export targets the selected registry variants, not the local preview adapters.
- Upstream work is distributed through pinned registry links and attribution/license metadata. ZIP import validates a bounded allowlist and replays project data; it does not execute imported scripts. `exportProjection.js` maps saved slots to the distribution assets, retaining per-asset props. `exportApp.js` packages that projection with the standalone JSX in `exportRuntimeTemplate.js` and the dependencies resolved by `installPlan.js`. Repeated bindings reuse eligibility checks only within a single render or export, keyed by saved asset, role, and kind.

### Local and optional services

- `local-git-service/` runs only in development through the Vite plugin. It binds to loopback, pairs with the UI, and operates on registered generated projects under the workspace projects root; it must not manage the source repository.
- `workspace-service/` provides optional account, project sync, and read-only share endpoints backed by SQLite. It binds to loopback by default; LAN binding is an explicit `--lan` choice. In LAN mode, account/session/private-project routes remain local-only while anonymous share reads are available to other devices. Session/share tokens are stored as digests, and share routes are read-only.
- Never put passwords, session cookies, share tokens, or private project data in issues, screenshots, or logs. See [SECURITY.md](SECURITY.md) and [SUPPORT.md](SUPPORT.md).

### Verification map

| Area                                                                  | Primary checks                                                                                                   |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Workbench model, registry, examples, ZIP import/export                | `npm run test:workbench`                                                                                         |
| Texture Lab camera lifecycle and restricted-storage session isolation | `npm run test:media` and `npm run test:session`                                                                  |
| Local Git helper and SQLite workspace service                         | `npm run test:local-git-service` and `npm run test:workspace-service`                                            |
| Docs links/anchors and formatting                                     | `npm run docs:check`, `npm run test:docs`, and `npm run format:check`                                            |
| Full repository and production builds                                 | `npm run lint`, `npm run build:workspace`, and `npm run build`                                                   |
| Browser flows and responsive preview                                  | `npm run test:workbench:e2e`, `npm run test:workbench:preview -- dist-workspace`, and account/router E2E scripts |

Browser end-to-end checks need local Chromium/Chrome; set `WORKBENCH_CHROME` if automatic discovery does not find it. A configured GitHub Actions workflow runs the non-interactive checks and both builds on branch pushes and pull requests.

The IndexedDB migration, index repair, concurrent writes, and atomic rollback checks run in a disposable Chromium context with `npm run test:workbench:storage`.

### Performance checks

```bash
npm run build:workspace
npm run build
npm run test:site:production:e2e -- dist dist-workspace
```

Each scenario starts in a fresh browser context. The test waits for live controls and compares script requests with browser resource timings. The budgets count encoded JavaScript response bodies. The standalone dashboard (`/`) has a 128 KiB budget. Clicking **New project** and waiting for the blank form has a 224 KiB cumulative budget, including the dashboard. The companion catalogue (`/` and `/asset-wizard`) has a 256 KiB budget per route; Texture Lab has a 640 KiB initial-load budget, a 600 KiB image-export-options budget, and a 768 KiB budget after selecting video export; video-codec probing and its media dependency load only on that selection. Lanyard is capped at 896 KiB. Each budget sums encoded same-origin JavaScript responses actually loaded by its production browser scenario.

`npm run bench:workbench:export` times React source, static HTML, and brief generation for 1,000 slots reusing one saved asset. `npm run bench:workbench:undo` compares complete history replay with the bounded undo window. `npm run bench:workbench:persistence` measures serialization, compression, and autosave for 12,002- and 26,002-action histories. Benchmarks report repeated-run medians in one process. The undo cache retains at most 16 recent states and is enabled only when the estimated state footprint is at most 512 KiB; these figures are not universal device-performance guarantees.

---

<a id="简体中文"></a>

## 简体中文

### 运行结构

```mermaid
flowchart LR
  B[浏览器] --> R[React Router：/asset-wizard]
  R --> W[懒加载 Workbench shell]
  W --> D[轻量项目列表]
  D --> DS[草稿列表：useDashboardSession]
  DS --> L[localStorage + IndexedDB]
  D -. 打开或新建工作区 .-> E[按需加载 WorkbenchEditor]
  E --> M[model + 素材目录 + 固定 registry]
  E -. 素材阶段 .-> G[按需加载素材画廊与配置]
  E -. 页面布局阶段 .-> C[懒加载响应式 Canvas]
  E --> S[会话日志与恢复]
  S --> L
  D --> I[导入入口]
  I -. 点击后 .-> IR[懒加载导入/恢复对话框]
  D --> AT[账号入口]
  E --> AT
  AT -. 首次打开后 .-> AP[懒加载 AccountPanel]
  AP --> A[可选账号与分享 API]
  A --> DB[(SQLite 工作区)]
  E -. 仅开发模式 .-> H[环回 Git 历史 helper]
```

主站路由定义在 `src/App.jsx`，并懒加载 `src/pages/AssetWizard.jsx`。工作台页面首屏先显示轻量项目列表；完整 `WorkbenchEditor.jsx` 与 model/registry 依赖只在打开或新建工作区后加载。Canvas、账号、导入/恢复和开发历史分别按阶段或用户操作加载。独立工作台构建使用 `workspace.html` 和 `vite.workspace.config.js`；`scripts/buildWorkspace.mjs` 会校验生成的规范入口，再发布 `dist-workspace/index.html`。

### 工作台状态与保存

- `src/tools/asset-wizard/Workbench.jsx` 是项目列表壳层与打开请求路由。它组合 `ProjectDashboard.jsx`、`useDashboardSession.js` 和纯数据目录 `exampleCatalog.js`，不导入完整项目 model 或素材 registry。
- `ProjectDashboard.jsx` 保留项目、示例各自的搜索词和项目视图。`projectShelfIndex.js` 每次项目摘要更新时排序、分组并生成搜索文本；切到示例页时卸载项目卡片，不创建隐藏的项目列表。
- `npm run dev` 打开独立工作台；`npm run dev:catalog` 启动配套目录站。仅独立构建使用 `workbench-public-assets.mjs` 输出画廊封面、示例图和上游许可，不复制目录站的整个 public 目录。
- 打开或新建工作区时加载 `WorkbenchEditor.jsx`，进入素材阶段时加载 `Candidates.jsx`，打开示例时加载 `studioExample.js`。编辑器内置 `projectManifest.js` 和下载助手，离线仍可导出 JSON；HTML、实施说明和 ZIP 则按操作加载。
- 响应式 `Canvas.jsx` 在进入页面布局阶段后懒加载；开发历史面板只在开发模式懒加载。`AccountPanel.jsx` 与 dashboard 导入/恢复对话框分别在用户点击对应入口后加载。
- `model.js` 定义项目 schema 与 reducer；`assetDomain.js` 独立维护本地原语、语义角色、registry 素材归一化和兼容性校验。用户操作记录为 journal actions；`workbenchSession.js` 提供重放、撤销、重做和工作区 ID。
- `undoWindow.js` 仅为不改变页面、槽位或资产结构且拓扑较小的编辑保留最多 16 个临时近期状态，并要求状态体积估算不超过 512 KiB；journal 仍是唯一持久化和导出的事实来源。结构性修改及大型状态继续完整重放。
- `draftOwnership.js` 在读取原稿之前获取项目级浏览器锁，并持有到编辑器关闭和最后一次写入结束。其他标签页必须取消或使用新 ID 创建副本；编辑期间会拒绝移入已删除。不支持浏览器锁时，删除也会失败关闭，且不会静默覆盖已有 ID。`loadLocalDraft.js` 独立处理旧快照的选择。
- 从项目首页打开云端稿时，把服务端返回的确切修订号传入新编辑器会话。保存基于该版本并通过服务端 compare-and-swap 校验；即使浏览器存储不可用，当前编辑器仍保留并更新修订号。
- `storage.js` 使用 IndexedDB 版本 3，升级时只新增独立的 `draftSummaries` 表，不改写已有草稿和原始版本。保存、移入已删除和恢复在同一事务内更新草稿与摘要。列表读取摘要和草稿键，仅为缺失或损坏的摘要读取全文。后台补建失败不影响列表；补建会在写事务内复核最新记录，不覆盖并发保存的有效摘要。版本变化时关闭旧连接；若旧标签页阻止升级，需要关闭或刷新该页。`draftSummary.js` 集中维护展示元数据与校验。
- `useDraftAutosave.js` 为两份草稿赋予同一保存版本。`draftSnapshots.js` 按项目保留 localStorage 快照，只有 IndexedDB 确认归档后才轮换共享镜像。`draftShelf.js` 合并列表，不重放编辑历史；打开两份一致的草稿不会重新写盘。云端同步仍需显式操作。
- `documentCodec.js` 限制最终 UTF-8 JSON 为 16 MB，展开的历史为 64 MB、50,000 次操作。长历史在压缩前只序列化一次，避免额外复制整份文档。可压缩的历史在内存中可以超过文件上限，写出和读入的文件仍然受限。迁移会检查改写后的历史能否再次保存；云端同步比较解压后的内容，并保留独立的请求上限。
- 模型将候选加载状态、已保存组件/动效资产、页面槽位、各断点布局和绑定方案分开保存。调整几何位置不会修改素材 props 或绑定。

### 渲染与素材信任边界

- 编辑器使用生成的素材名称、属性 schema 和版本锁定信息。素材画廊加载浏览用的描述和封面。`archiveReader.js` 校验导入的 ZIP，完整素材包导出时由 `installPlan.js` 解析 registry 安装依赖。
- `assetDomain.js` 为 `model.js` 与 `assemblyRuntime.js` 提供统一的素材信任边界；`catalog.js`、`sources.js`、`registrySchema.js` 和生成的 registry 锁定文件描述选定的公开素材快照、来源变体、完整性数据、依赖及受支持的 props。
- `ReferenceGallery.jsx` 与 `AssetEditor.jsx` 负责候选比较和素材配置。保存素材不会自动把它放入页面。
- `Canvas.jsx` 编辑语义占位，以及分别保存的桌面、平板和手机几何布局；此处不会挂载绑定组件实现。
- `assemblyRuntime.js` 校验每个槽位最新保存的组件和动效。画布、静态 HTML 与实施说明共用同一个可预览结果或原因；任意一层受阻则整槽占位，不退回旧方案。另行安装的 React 导出项目使用所选 registry 变体，而非工作台本地预览 adapter。
- 上游作品通过固定 registry 链接分发，并保留来源/许可元数据。ZIP 导入只读取受限文件列表、重放项目数据，不执行导入脚本。`exportProjection.js` 将槽位映射到选定的分发资产，并保留各自的属性。`exportApp.js` 组合这些数据、`exportRuntimeTemplate.js` 中的独立 JSX，以及 `installPlan.js` 解析出的依赖。仅在单次渲染或导出中复用校验结果，并区分保存的资产、槽位角色和组件或动效类型。

### 本地与可选服务

- `local-git-service/` 通过 Vite 插件仅在开发模式启动。服务只监听环回地址，需与界面配对，并且只能操作工作区 projects 根目录中登记的生成项目；不能管理源码仓库。
- `workspace-service/` 提供可选账号、项目同步和只读分享 API，数据由 SQLite 保存。默认只监听环回地址；局域网监听必须显式选择 `--lan`。局域网模式下账号/会话/私人项目接口仍只允许电脑本机访问，其他设备只可读取匿名分享；会话/分享令牌以摘要存储，分享接口为只读。
- Issue、截图和日志不得包含密码、会话 Cookie、分享令牌或私人项目数据。详见[安全政策](SECURITY.md)与[帮助指南](SUPPORT.md)。

### 验证索引

| 范围                                           | 主要检查                                                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 工作台模型、素材 registry、示例、ZIP 导入/导出 | `npm run test:workbench`                                                                                 |
| Texture Lab 摄像头生命周期与受限存储会话隔离   | `npm run test:media` 与 `npm run test:session`                                                           |
| 本机 Git helper 和 SQLite 工作区服务           | `npm run test:local-git-service` 与 `npm run test:workspace-service`                                     |
| 文档链接/锚点与格式                            | `npm run docs:check`、`npm run test:docs` 与 `npm run format:check`                                      |
| 全仓代码与生产构建                             | `npm run lint`、`npm run build:workspace` 与 `npm run build`                                             |
| 浏览器流程及响应式预览                         | `npm run test:workbench:e2e`、`npm run test:workbench:preview -- dist-workspace`，以及账号/路由 E2E 脚本 |

浏览器端到端检查需要本地 Chromium/Chrome；若未能自动发现，可设置 `WORKBENCH_CHROME`。GitHub Actions 分两个 job 运行：先做文档/链接/安全/lint/单测和两个构建，再在独立 Chrome job 中重建工作台并执行工作台、账号分享、路由与生产预览 E2E。

通过 `npm run test:workbench:storage` 在隔离 Chromium 上下文中验证 IndexedDB 迁移、索引修复、并发写入与事务回滚。

### 性能检查

```bash
npm run build:workspace
npm run build
npm run test:site:production:e2e -- dist dist-workspace
```

每个场景使用新的浏览器上下文。验收等待真实控件出现，再把浏览器资源计时记录与脚本请求逐一核对。预算按编码后的 JavaScript 响应体计算。独立工作台的项目列表 `/` 预算为 128 KiB，点击「新建项目」并等待空白表单就绪的累计预算为 224 KiB，包含项目列表的脚本。配套目录站 `/` 与 `/asset-wizard` 各为 256 KiB；Texture Lab 初次访问预算为 640 KiB，打开图片导出选项后为 600 KiB，选择视频导出后为 768 KiB；视频编码器探测及其媒体依赖仅在选择视频导出后加载。Lanyard 为 896 KiB。每项预算均按对应生产路由实际加载的同源脚本编码响应体累计。

`npm run bench:workbench:export` 测量 1,000 个槽位复用同一资产时，生成 React 文件、静态 HTML 和实施说明的耗时；`npm run bench:workbench:undo` 对比完整历史重放与有界撤销窗口；`npm run bench:workbench:persistence` 测量 12,002 与 26,002 条操作历史的序列化、压缩及自动保存耗时。基准在同一进程内多次运行并报告中位数；撤销缓存最多保留 16 个近期状态，并仅对估算不超过 512 KiB 的小型状态启用，不等同于所有设备上的性能承诺。
