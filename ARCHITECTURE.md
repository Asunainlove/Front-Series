# Architecture / 架构说明

[English](#english) · [简体中文](#简体中文)

This guide describes the current Front-Series source tree. File paths are repository-relative. For install and user workflows, see the [README](README.md); for security reporting, see [SECURITY.md](SECURITY.md).

<a id="english"></a>

## English

### Runtime map

```mermaid
flowchart LR
  B[Browser] --> R[React Router: /asset-wizard]
  R --> W[Lazy Workbench]
  W --> D[Project dashboard and setup]
  W --> G[Asset galleries and editors]
  W --> C[Semantic canvas and final assembly]
  W --> X[Import, export, and delivery]
  G --> M[Catalog and pinned registry metadata]
  D --> S[Session journal and local drafts]
  C --> M
  X --> M
  S --> L[localStorage + IndexedDB]
  W -. development only .-> H[Loopback Git history helper]
  W --> A[Optional account and share API]
  A --> DB[(SQLite workspace)]
```

The main site route is declared in `src/App.jsx` and lazy-loads `src/pages/AssetWizard.jsx`. The standalone workbench build uses `workspace.html` and `vite.workspace.config.js`; `scripts/buildWorkspace.mjs` verifies the generated canonical entry before publishing `dist-workspace/index.html`.

### Workbench state and persistence

- `src/tools/asset-wizard/Workbench.jsx` coordinates dashboard, setup, candidate stages, canvas, delivery, and optional account/history panels.
- `model.js` defines the schema and reducer. User changes are recorded as journal actions; `workbenchSession.js` provides replay, undo, redo, and workspace IDs.
- `useWorkbenchSession.js` persists the latest recoverable snapshot to browser localStorage and archives drafts in IndexedDB through `persistence.js` / `storage.js`. Account/cloud sync is a separate, explicit action; it is not the default draft store.
- The model keeps candidate loading state, saved component/motion assets, page slots, per-device layouts, and binding plans as separate data. Editing geometry does not mutate asset props or bindings.

### Rendering and asset trust boundary

- `catalog.js`, `sources.js`, `registrySchema.js`, and generated registry locks describe the selected public catalog snapshot, source variants, integrity data, dependencies, and supported props.
- `ReferenceGallery.jsx` and `AssetEditor.jsx` let users compare and configure candidates. A saved asset is not automatically inserted into a page.
- `Canvas.jsx` edits semantic placeholders and independently stored desktop, tablet, and phone geometry. It does not mount bound component implementations.
- `assemblyRuntime.js` validates renderer and role compatibility. Final assembly renders only the slot’s latest saved plan when every layer has a verified local preview adapter; a missing or unsupported layer remains an explanatory placeholder rather than falling back to an older plan.
- Upstream work is distributed through pinned registry links and attribution/license metadata. ZIP import validates a bounded allowlist and replays project data; it does not execute imported scripts. `archive.js` packages files, `installPlan.js` resolves installable references, and `exportApp.js` generates the independent Vite + React application.

### Local and optional services

- `local-git-service/` runs only in development through the Vite plugin. It binds to loopback, pairs with the UI, and operates on registered generated projects under the workspace projects root; it must not manage the source repository.
- `workspace-service/` provides optional account, project sync, and read-only share endpoints backed by SQLite. It binds to loopback by default; LAN binding is an explicit `--lan` choice. In LAN mode, account/session/private-project routes remain local-only while anonymous share reads are available to other devices. Session/share tokens are stored as digests, and share routes are read-only.
- Never put passwords, session cookies, share tokens, or private project data in issues, screenshots, or logs. See [SECURITY.md](SECURITY.md) and [SUPPORT.md](SUPPORT.md).

### Verification map

| Area                                                   | Primary checks                                                                                                   |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Workbench model, registry, examples, ZIP import/export | `npm run test:workbench`                                                                                         |
| Local Git helper and SQLite workspace service          | `npm run test:local-git-service` and `npm run test:workspace-service`                                            |
| Docs links/anchors and formatting                      | `npm run docs:check`, `npm run test:docs`, and `npm run format:check`                                            |
| Full repository and production builds                  | `npm run lint`, `npm run build:workspace`, and `npm run build`                                                   |
| Browser flows and responsive preview                   | `npm run test:workbench:e2e`, `npm run test:workbench:preview -- dist-workspace`, and account/router E2E scripts |

Browser end-to-end checks need local Chromium/Chrome; set `WORKBENCH_CHROME` if automatic discovery does not find it. A configured GitHub Actions workflow runs the non-interactive checks and both builds on branch pushes and pull requests.

---

<a id="简体中文"></a>

## 简体中文

### 运行结构

```mermaid
flowchart LR
  B[浏览器] --> R[React Router：/asset-wizard]
  R --> W[懒加载工作台]
  W --> D[项目架与新建项目]
  W --> G[素材画廊与配置]
  W --> C[语义画布与最终装配]
  W --> X[导入、导出与交付]
  G --> M[目录与固定 registry 元数据]
  D --> S[会话历史与本地草稿]
  C --> M
  X --> M
  S --> L[localStorage + IndexedDB]
  W -. 仅开发模式 .-> H[环回 Git 历史 helper]
  W --> A[可选账号与分享 API]
  A --> DB[(SQLite 工作区)]
```

主站路由定义在 `src/App.jsx`，并懒加载 `src/pages/AssetWizard.jsx`。独立工作台构建使用 `workspace.html` 和 `vite.workspace.config.js`；`scripts/buildWorkspace.mjs` 会校验生成的规范入口，再发布 `dist-workspace/index.html`。

### 工作台状态与保存

- `src/tools/asset-wizard/Workbench.jsx` 负责组合项目架、新建项目、候选阶段、画布、交付，以及可选账号/历史面板。
- `model.js` 定义项目 schema 与 reducer。用户操作记录为 journal actions；`workbenchSession.js` 提供重放、撤销、重做和工作区 ID。
- `useWorkbenchSession.js` 将最近可恢复的快照写入浏览器 localStorage，并通过 `persistence.js` / `storage.js` 将草稿归档到 IndexedDB。账号/云端同步必须由用户显式操作，不是默认草稿存储方式。
- 模型将候选加载状态、已保存组件/动效资产、页面槽位、各断点布局和绑定方案分开保存。调整几何位置不会修改素材 props 或绑定。

### 渲染与素材信任边界

- `catalog.js`、`sources.js`、`registrySchema.js` 和生成的 registry 锁定文件描述选定的公开素材快照、来源变体、完整性数据、依赖及受支持的 props。
- `ReferenceGallery.jsx` 与 `AssetEditor.jsx` 负责候选比较和素材配置。保存素材不会自动把它放入页面。
- `Canvas.jsx` 编辑语义占位，以及分别保存的桌面、平板和手机几何布局；此处不会挂载绑定组件实现。
- `assemblyRuntime.js` 校验 renderer 与槽位角色兼容性。最终装配只有在最新保存的方案中所有层都具备已验证的本地预览 adapter 时才渲染组件；缺失或不支持的层会显示原因，不会退回旧方案。
- 上游作品通过固定 registry 链接分发，并保留来源/许可元数据。ZIP 导入只读取受限 allowlist 并重放项目数据，不执行导入脚本。`archive.js` 负责打包，`installPlan.js` 解析可安装引用，`exportApp.js` 生成独立 Vite + React 应用。

### 本地与可选服务

- `local-git-service/` 通过 Vite 插件仅在开发模式启动。服务只监听环回地址，需与界面配对，并且只能操作工作区 projects 根目录中登记的生成项目；不能管理源码仓库。
- `workspace-service/` 提供可选账号、项目同步和只读分享 API，数据由 SQLite 保存。默认只监听环回地址；局域网监听必须显式选择 `--lan`。局域网模式下账号/会话/私人项目接口仍只允许电脑本机访问，其他设备只可读取匿名分享；会话/分享令牌以摘要存储，分享接口为只读。
- Issue、截图和日志不得包含密码、会话 Cookie、分享令牌或私人项目数据。详见[安全政策](SECURITY.md)与[帮助指南](SUPPORT.md)。

### 验证索引

| 范围                                           | 主要检查                                                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 工作台模型、素材 registry、示例、ZIP 导入/导出 | `npm run test:workbench`                                                                                 |
| 本机 Git helper 和 SQLite 工作区服务           | `npm run test:local-git-service` 与 `npm run test:workspace-service`                                     |
| 文档链接/锚点与格式                            | `npm run docs:check`、`npm run test:docs` 与 `npm run format:check`                                      |
| 全仓代码与生产构建                             | `npm run lint`、`npm run build:workspace` 与 `npm run build`                                             |
| 浏览器流程及响应式预览                         | `npm run test:workbench:e2e`、`npm run test:workbench:preview -- dist-workspace`，以及账号/路由 E2E 脚本 |

浏览器端到端检查需要本地 Chromium/Chrome；若未能自动发现，可设置 `WORKBENCH_CHROME`。GitHub Actions 分两个 job 运行：先做文档/链接/安全/lint/单测和两个构建，再在独立 Chrome job 中重建工作台并执行工作台、账号分享、路由与生产预览 E2E。
