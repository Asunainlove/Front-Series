# Changelog / 更新日志

Notable changes to Front-Series are documented here. This branch has not been tagged as a release; entries remain under **Unreleased** until a release is published.

Front-Series is an independent project. Some catalog assets are adopted from React Bits; see [README](README.md) and [SECURITY](SECURITY.md) for attribution and reporting guidance.

## Unreleased

### Added

- A bilingual architecture guide documents the workbench module map, state/data flow, rendering boundaries, local services, and verification commands.
- The standalone workbench entry has a regression guard against upstream analytics and remote script tags; the documentation site and local workbench remain separate entry points.
- LAN workspace mode keeps account, session, private-project, and share-management APIs local-only; other devices can access only anonymous read-only shares, with the HTTP/HTTPS boundary documented in the startup guidance.
- Browser requests for anonymous share previews omit account credentials, so a logged-in browser does not attach its session cookie to a bearer share read.
- A local React design workbench for selecting and configuring component/motion assets, arranging semantic pages across desktop/tablet/phone breakpoints, saving explicit binding plans, and previewing/exporting assembled projects.
- Split the lightweight dashboard from the registry-backed editor; defer the editor/model graph, responsive Canvas, account panel, and import/recovery dialog until their corresponding workspace stage or user action. Browser E2E tests guard the initial resource boundary.
- Eight project categories are selectable during setup, including the event and education categories used by the assembly examples; regression tests keep setup options aligned with every example type.
- Nine editable assembly examples, including a city-weekend event experience and an education learning path; examples exercise multi-page layouts, native search/subscribe primitives, interactive controls, registry-backed components, and responsive exports.
- Bilingual Chinese/English project documentation, contribution guides, security, support, and community-conduct policies, issue forms, pull-request template, and repository CI workflow.
- Production screenshots for the workbench and example gallery, plus the Front-Series SVG mark in the project documentation.

### Improved

- Registry-only export dependency projection now preserves wildcard, upper-bound, hyphenated, OR, and prerelease npm range intersections instead of rejecting compatible plans or widening them incorrectly.

- Texture Lab defers its export dialog and encoder interface until export is requested, reducing the initial route payload.
- Texture Lab cancels superseded camera starts, waits for usable frame dimensions, and always stops partially acquired tracks; rapid media changes no longer leave an unused camera stream active.
- Texture Lab's browser video fallback now settles only once, detaches failed media, and rejects a source that never exposes a usable duration instead of leaving the player loading indefinitely.
- When browser session storage is blocked, local media snapshots use a stable, tab-local ephemeral identifier instead of a shared sentinel, preventing tabs from colliding over private IndexedDB records.
- Production browser acceptance now enforces encoded JavaScript budgets for the standalone workbench, catalogue routes, Texture Lab, and Lanyard.
- Production browser acceptance opens Texture Lab's real sample video through both the native decoder path and the HTML video fallback, and fails on a loading error instead of checking bundle size alone.
- Opening the project form defers catalogue descriptions and the registry installation index. ZIP import loads its own reader. Production browser checks cover the new project form's JavaScript budget and a ZIP import followed by export.
- Malformed JSON imports now have browser regression coverage: the active draft and read-only archive list remain unchanged when validation fails.
- JSX usage snippets update only matching component tags, including nested tags inside template-literal expressions; regular-expression literals remain untouched, configured strings are preserved, and block-followed regex scans avoid repeated prefix rescans.
- Project lists read lightweight draft summaries instead of deserializing every edit history. IndexedDB upgrades retain existing drafts; summary repair is best effort, and save/trash/restore updates are atomic.
- The bilingual README includes desktop and phone captures, explicit development and production commands, export package contents, and links to reproducible checks.

- Restricted browser storage no longer blanks the companion component index or its workbench route. Star widgets ignore malformed cache entries and share a single pending request; if no count is available they show a dash, not an invented number.
- The workbench sorts project summaries once per shelf refresh and unmounts project cards while browsing examples. Whitespace-only searches keep the empty-library create action available.
- Cold-route budgets now include the standalone dashboard, not only the companion site. The catalogue home no longer fetches its hidden announcement, and a malformed cached animation quality setting cannot blank the page.
- Compressible edit histories can cross 16 MB in memory and still round-trip through JSON, ZIP, draft storage, migration, and account sync. Unsavable documents do not overwrite the previous backup. The account panel compares the acknowledged content, not whether it arrived compressed.
- Exported CardSwap and Folder components retain their authored text instead of showing upstream examples. Editing a search field clears stale results. A production ZIP browser check exercises both behaviors.
- Repeated bindings in the canvas, static HTML, implementation brief, and React export reuse per-asset validation within each pass. `npm run bench:workbench:export` reproduces the repeated-binding workload.

- Reopening a draft reconciles localStorage and IndexedDB by save revision, including after an undo. A project with only a local snapshot remains on the dashboard. Navigation waits for pending saves; when neither store accepts an edit, the complete offline JSON backup remains available. Reopening an unchanged, mirrored draft no longer writes either store.

- `npm run dev` now opens the standalone Front-Series dashboard. The dedicated production build ships only workbench media, not the full catalogue, tools, or public registry.
- Static HTML and the implementation brief now agree with the canvas when a component or motion layer cannot preview. Both manual and emergency JSON backups work offline once the editor is loaded.

- The full repository now passes the configured ESLint rules; component hook dependencies and previously stale lint suppressions were corrected. Local documentation links and embedded image assets are checked automatically.
- Code-example prop injection is isolated and covered by focused tests.
- Exported React apps use the project name in the browser tab title with HTML escaping.
- Registry generation handles case-sensitive filesystem paths, and documentation test fixtures are portable across operating systems.
- The local Git helper creates missing projects-root ancestors through a validated directory chain, anchors registry reads and atomic writes, and refuses failed-project cleanup when recursive contents fall outside the managed file list.
- The local Git helper validates every managed working-tree file as a single-link regular file before `status` or `diff`, then repeats the check synchronously immediately before spawning Git to reject files replaced after the asynchronous preflight.
- The development workbench now checks the loopback Git helper through a same-origin health endpoint before pairing, reports a clear unavailable state, and verifies recovery through an explicit reconnect action.
- Project import, migration, and new asset saves now enforce the combined 12,000-item component/animation limit. Existing assets remain editable, historical journal replay stays compatible, and saved-asset lists render 48 items per page.
- Project import and migration bound historical metadata depth, asset-library size, and rendered diff entries before replay or display, keeping malformed JSON/ZIP files from exhausting the browser stack or UI.
- IndexedDB archive reads now reject blocked opens and aborted cursor transactions, close stale connections on version changes, and report archive-list failures without blocking a valid project import.
- Large workbench journals now use a bounded, checksummed gzip envelope for browser autosave, JSON/ZIP export, and cloud sync; the editor keeps the full in-memory history, pauses new recorded changes at 50,000 entries until an undo frees space, and shows a direct backup action when persistence is unavailable.
- Journal restore, undo, and redo share a page-aware replay path; large multi-page histories no longer rebuild the page array for every replayed command.
- Repository Topics, private vulnerability reporting, and README navigation/status badges are configured for project discovery and maintenance.
- Added weekly grouped npm and GitHub Actions version-update rules; scheduled update PRs start when this configuration reaches the default branch. Repository-level Dependabot security fixes are enabled. CI actions are pinned to verified release commits and remain Dependabot-updatable. CI verifies production route chunk boundaries after the full-site build and runs a separate Chrome job for the workbench, account/share, router, and production-preview browser suites.

### Verified

- Workbench state, asset registry, import/export, and local services have automated tests.
- A documentation link checker verifies local README links, embedded assets, and Markdown section anchors. CI runs formatting, link validation, a pinned npm security audit, repository lint, unit/service tests, standalone/full-site builds, and desktop/phone browser acceptance.
- Production browser checks cover the responsive gallery, example interactions, project import, and desktop/tablet/phone/narrow-phone layouts.
- The dashboard’s initial browser request graph is regression-checked to exclude the editor/model graph, Canvas, account implementation, and import/recovery dialog. The editor loads when a workspace opens, Canvas loads at the layout stage, and account/import modules load on demand; the Three-backed Lanyard remains page-lazy-loaded. The generated registry chunk remains the main editor-stage bundle-size trade-off and is covered by browser request-boundary checks.

---

## 中文说明

Front-Series 的重要变更记录在此。当前功能分支尚未打版本标签；正式发布前，变更统一列在 **Unreleased（未发布）** 下。

Front-Series 是独立项目，目录中的部分素材采用 React Bits 上游作品。来源说明见 [中文 README](README.md)，安全反馈方式见 [安全政策](SECURITY.md)。

### 新增

- 新增双语架构说明，介绍工作台模块图、状态/数据流、渲染边界、本地服务和验证命令。
- 独立工作台入口增加统计脚本与远程脚本回归保护；文档主站与本地工作台继续使用分离入口。
- 局域网工作区模式将账号、会话、私人项目和分享管理接口限制在电脑本机，其他设备只可读取匿名分享，并在启动提示中说明 HTTP/HTTPS 边界。
- 浏览器读取匿名分享预览时不携带账号凭据，已登录浏览器不会把会话 Cookie 附加到持有者分享链接请求。
- React 设计工作台：挑选并配置组件/动效资产，在桌面、平板、手机断点编辑语义页面，保存显式绑定方案，并预览或导出装配项目。
- 将轻量项目列表与依赖素材 registry 的编辑器拆分；完整编辑器/model、响应式 Canvas、账号面板和导入/恢复对话框分别按工作阶段或用户操作加载，并通过浏览器 E2E 保护首屏资源边界。
- 新建项目提供八种类型选择，包含活动策划与教育科技；回归测试确保所有装配示例类别都可在新建流程中选择。
- 九份可编辑装配示例，包含「城市周末节」活动体验和「知序 · 学习路径」教育科技示例；移动应用交互示例现包含控制台与触控偏好两个页面。覆盖多页面布局、本地搜索/订阅原语、交互控件、registry 组件和响应式导出。
- 中英文项目说明与贡献指南、安全、帮助与社区行为准则、Issue 表单、Pull Request 模板及 GitHub CI 工作流。
- 工作台和示例画廊生产截图，以及 Front-Series 自有 SVG 标识的文档展示。

### 改进

- registry-only 导出的依赖计划现在正确保留 npm 通配、上界、连字符、OR 和 prerelease 范围的交集，避免把兼容计划误判为冲突或错误放宽范围。

- 超过 16 MB 的可压缩编辑历史现在可以完成 JSON、ZIP、草稿、迁移和云端同步往返。仍然过大的文档不会覆盖旧备份。账号面板按实际内容显示同步状态，不再把压缩方式误认为编辑。
- `npm run dev` 默认打开 Front-Series 工作台；独立生产构建只包含工作台素材，不再捎带完整目录、工具和公共 registry。
- 组件或动效受阻时，静态 HTML 和实施说明与画布一致。编辑器加载后，即使断网或浏览器存储写入失败，仍可下载项目 JSON。

- 全仓 ESLint 检查已通过；修正组件 Hook 依赖并清理失效的 lint 抑制注释。增加本地文档链接与嵌入图片路径检查。
- 将代码示例 props 注入逻辑模块化；更新时仅改动目标 JSX 组件，跳过正则表达式字面量，覆盖模板字符串插值中的嵌套组件，并避免代码块后的正则扫描重复回扫源码前缀。
- 导出的 React 应用以项目名称作为浏览器标签标题，并对特殊字符进行 HTML 转义。
- registry 生成兼容大小写敏感文件系统，文档测试夹具兼容不同操作系统。
- 本机 Git helper 从已校验的目录逐层递归创建缺失 projects root；registry 读写锚定到受检目录并原子替换。失败项目清理会递归验证受控文件清单，遇到未知内容则保留并报告。
- 本机 Git helper 在运行 `status` 或 `diff` 前校验所有受控工作区文件均为单硬链接普通文件，并在启动 Git 前同步复验，拒绝异步预检后被替换的文件。
- 开发工作台现在会在配对前通过同源 loopback 健康端点检查 Git helper，服务不可用时显示明确状态，并通过显式重连动作验证恢复。
- 项目导入与迁移会在恢复或展示前限制历史元数据深度、素材清单数量和差异条目数，避免异常 JSON/ZIP 文件耗尽浏览器调用栈或拖垮界面。
- 大型工作台 journal 现在通过有上限且带校验的 gzip 封装支持浏览器自动保存、JSON/ZIP 导出和云端同步；编辑器保留内存中的完整历史，在达到 50,000 条前暂停新的可记录修改，撤销后即可继续；持久化不可用时直接提供备份操作。
- 历史恢复、撤销和重做共用按页面优化的回放路径，大量多页面历史不再为每条命令重复构造页面数组。
- 配置项目 Topics、私下漏洞报告，以及 README 导航与状态徽章。
- 新增每周分组的 npm 与 GitHub Actions 版本更新规则；配置合入默认分支后开始定期生成更新 PR。仓库级 Dependabot 自动安全修复已启用。CI Action 固定到已核验的发布提交，并保留 Dependabot 更新能力；全站构建后检查生产路由代码块边界，另设独立 Chrome job 运行工作台、账号/分享、路由和生产预览浏览器测试。

### 验证

- 自动化测试覆盖工作台状态、素材 registry、导入/导出与本机服务。
- 新增文档链接检查器，验证 README 本地链接、嵌入资源和章节锚点。CI 执行格式检查、链接检查、固定版本 npm 安全审计、全仓 lint、单元/服务测试、构建，以及桌面/手机浏览器验收。
- 生产浏览器测试覆盖响应式素材画廊、示例交互、项目导入，以及桌面/平板/手机/320px 窄屏布局。
- 浏览器首屏资源回归会确认项目列表不请求编辑器/model、Canvas、账号实现或导入/恢复对话框。打开工作区后加载编辑器，进入页面布局阶段后加载 Canvas，账号和导入模块按需加载；Three 驱动的 Lanyard 仍按页面懒加载。素材 registry chunk 仍是编辑阶段的主要构建体积取舍，并由浏览器请求边界回归保护。
