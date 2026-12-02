<div align="center">
  <img src="src/assets/front-series-mark.svg" width="76" height="76" alt="Front-Series logo" />
  <h1>Front-Series</h1>
  <p><strong>面向真实交付的 React 组件与页面装配工作台</strong></p>
  <p>从资产发现、属性配置到响应式页面装配，把设计灵感推进为可运行、可追踪、可导出的前端项目。</p>
  <p>
    <a href="README.md">简体中文</a> ·
    <a href="README.en.md">English</a> ·
    <a href="CONTRIBUTING.zh-CN.md">参与贡献</a> ·
    <a href="SUPPORT.md">获取帮助</a>
  </p>
  <p>
    <a href="https://github.com/Asunainlove/Front-Series/actions/workflows/ci.yml"><img src="https://github.com/Asunainlove/Front-Series/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status" /></a>
    <img src="https://img.shields.io/badge/Node.js-%E2%89%A5_22.21.0-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22.21.0 or newer" />
    <img src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white" alt="React 19" />
    <img src="https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white" alt="Vite 8" />
  </p>
</div>

> **独立产品声明**：Front-Series 独立开发、独立维护，既不是 React Bits 官方产品，也不是等待向上游合并的分支。项目会使用部分公开 React Bits 作品作为可追溯的素材来源；相关条目会保留来源、版本、指纹和许可信息。

## Front-Series 是什么？

Front-Series 把前端工作中经常被拆散的几件事放进同一个可验证的工作流：

```text
发现资产 → 配置属性 → 创建页面 → 编辑响应式语义布局 → 显式绑定 → 最终装配预览 → 导出项目
```

它不是只展示截图的组件画廊，也不是把布局和实现揉在一起的单页编辑器，而是一个 **local-first 的 React 页面装配工作台**：布局可以先独立设计，组件可以单独配置和复用，只有通过校验的绑定方案才会进入最终装配。

### 项目速览

| 项目     | 当前实现                                           |
| -------- | -------------------------------------------------- |
| 产品形态 | 本地优先的 React 组件与页面装配工作台              |
| 核心入口 | `/asset-wizard`                                    |
| 前端栈   | React 19 · React Router 7 · Vite 8                 |
| 运行环境 | Node.js 22.21.0+ · npm · 现代浏览器                |
| 本地服务 | 独立工作台服务、可选 SQLite 同步与只读分享         |
| 交付方式 | JSON / ZIP 工作台项目与可运行 React 导出项目       |
| 质量保障 | 单元测试、服务测试、构建、文档检查与 Chromium 验收 |

## 为什么做它？

普通组件目录解决“我能不能找到一个好看的组件”，但真实项目还需要回答：它的 props 怎么锁定？它应该放在哪个页面？桌面、平板和手机布局如何分别调整？最终绑定是否真的可渲染？如何把结果交给下一个人继续开发？

Front-Series 把这些决策显式化，并保持几个重要边界：

- **目录、布局、实现分离**：保存资产不会自动创建页面，也不会偷偷改变布局。
- **布局先于实现**：画布使用抽象语义槽位，页面结构可以在选择具体组件之前完成。
- **绑定可审查**：每个槽位可以维护多个方案；最终装配只使用最新且可渲染的保存方案，不回退到旧方案。
- **响应式独立编辑**：桌面、平板和手机各自保存语义位置，组件绑定仍然共享。
- **来源可追踪**：外部资产保留来源 URL、版本、完整性信息和许可状态。
- **本地优先**：没有账号也可以完成探索、编辑、备份和导出；账号、SQLite 与只读分享是可选服务。

## 核心工作流

<table>
  <thead>
    <tr>
      <th>阶段</th>
      <th>你可以做什么</th>
      <th>产出</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>01 · Discover</strong></td>
      <td>搜索、筛选、分页浏览组件与动效资产，查看来源和许可状态。</td>
      <td>候选资产</td>
    </tr>
    <tr>
      <td><strong>02 · Configure</strong></td>
      <td>通过真实适配器预览组件，配置并锁定可复用 props。</td>
      <td>组件 / 动效资产</td>
    </tr>
    <tr>
      <td><strong>03 · Compose</strong></td>
      <td>创建多页面，用语义槽位搭建页面结构并分别编辑三个断点。</td>
      <td>响应式语义布局</td>
    </tr>
    <tr>
      <td><strong>04 · Bind</strong></td>
      <td>显式把已保存资产绑定到槽位，可维护多个兼容方案。</td>
      <td>可校验的装配方案</td>
    </tr>
    <tr>
      <td><strong>05 · Preview</strong></td>
      <td>在最终装配阶段渲染真实组件；缺少可渲染绑定时展示原因明确的占位状态。</td>
      <td>可审查的页面预览</td>
    </tr>
    <tr>
      <td><strong>06 · Export</strong></td>
      <td>导出工作台备份、素材清单、布局与可运行 React 装配项目。</td>
      <td>可继续开发的交付物</td>
    </tr>
  </tbody>
</table>

## 能力亮点

- **资产目录**：搜索、筛选、收藏和分页浏览组件与动效。
- **真实预览**：支持的条目通过本地 adapter 渲染；不支持时说明原因，而不是显示虚假的成功状态。
- **九份可编辑示例**：从现成的页面装配开始，快速理解工作流和响应式行为。
- **导入与导出**：支持工作台 JSON/ZIP 备份、恢复和迁移；导出内容保留布局、装配、安装计划、来源与许可信息。
- **可靠草稿**：草稿默认保存在当前浏览器；持久化失败时仍保留当前编辑状态，并提供完整备份入口。
- **按需加载**：项目列表、完整编辑器、素材 registry、响应式画布、导入模块和账号面板按用户动作加载。
- **历史保护**：undo/redo 与恢复共用可校验的 journal 回放路径；历史达到 50,000 条时暂停新修改，撤销释放空间后再继续，不静默丢历史。
- **可选服务**：开发模式可使用本机 Git 历史 helper；账号、SQLite 同步和只读分享不影响本地优先工作流。

## 项目预览

<table>
  <thead>
    <tr>
      <th>01 · 发现并配置组件</th>
      <th>02 · 探索动效资产</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td width="50%"><a href="docs/workbench-gallery/components-desktop.png"><img src="docs/workbench-gallery/components-desktop.png" alt="Front-Series 组件画廊与实时预览" width="100%" /></a></td>
      <td width="50%"><a href="docs/workbench-gallery/motion-desktop.png"><img src="docs/workbench-gallery/motion-desktop.png" alt="Front-Series 动效资产画廊" width="100%" /></a></td>
    </tr>
    <tr>
      <th>03 · 管理项目与草稿</th>
      <th>04 · 从示例开始装配</th>
    </tr>
    <tr>
      <td width="50%"><a href="docs/workbench-gallery/project-board.png"><img src="docs/workbench-gallery/project-board.png" alt="Front-Series 项目工作台" width="100%" /></a></td>
      <td width="50%"><a href="docs/workbench-gallery/examples-nine-desktop.png"><img src="docs/workbench-gallery/examples-nine-desktop.png" alt="九份可编辑响应式装配示例" width="100%" /></a></td>
    </tr>
  </tbody>
</table>

更多断点和流程预览：

- [组件画廊（平板）](docs/workbench-gallery/components-tablet.png) · [组件画廊（手机）](docs/workbench-gallery/components-phone.png)
- [九份示例（平板）](docs/workbench-gallery/examples-nine-tablet.png) · [九份示例（手机）](docs/workbench-gallery/examples-nine-phone.png) · [九份示例（320px）](docs/workbench-gallery/examples-nine-320.png)
- [项目设置](docs/workbench-gallery/project-setup.png) · [语义画布（手机）](docs/workbench-gallery/project-canvas-phone.png) · [只读分享（手机）](docs/workbench-gallery/shared-preview-phone.png)

## 两个明确分开的运行面

仓库保留两个有意分开的前端入口，避免素材目录与产品工作台互相污染：

| 运行面                      | 入口与命令                                                 | 用途                                                         |
| --------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------ |
| **Front-Series 独立工作台** | `workspace.html` · `npm run build:workspace` · `npm start` | 产品主体验：项目、资产、响应式画布、装配、导入导出与可选服务 |
| **完整素材目录与工具站**    | `index.html` · `npm run dev` / `npm run build`             | 浏览组件文档、工具和公开 registry；用于素材来源与适配器开发  |

如果你的目标是直接使用 Front-Series 产品，请优先使用独立工作台命令。完整素材目录是同一代码库中的配套开发面，不代表 Front-Series 是上游项目的 fork 或待合并分支。

## 快速开始

### 环境要求

- Node.js **22.21.0 或更高版本**
- npm
- 支持现代 JavaScript 的浏览器
- 运行浏览器验收测试时，需要本机 Chrome 或 Chromium

### 运行独立工作台

这是最接近实际使用的方式：构建工作台专用 bundle，再启动本地服务。

```bash
git clone https://github.com/Asunainlove/Front-Series.git
cd Front-Series

npm ci
npm run build:workspace
npm start
```

打开终端打印的地址，然后进入：

```text
/asset-wizard
```

通常地址类似：

```text
http://127.0.0.1:<端口>/asset-wizard
```

> `npm start` 不会自动构建工作台。首次启动、依赖更新或源码变更后，请重新执行 `npm run build:workspace`。

### 开发模式（Vite 热更新）

修改界面、状态模型或素材适配器时使用：

```bash
npm run dev
```

然后访问终端输出的 Vite 地址，并追加 `/asset-wizard`。开发模式会同时启动本地 registry watcher。

### 局域网预览

在可信的私人 Wi-Fi 中，先构建工作台，再使用局域网监听：

```bash
npm run build:workspace
npm run start:lan
```

局域网模式使用明文 HTTP，仅适合可信网络。手机分享请按实际部署配置 `WORKSPACE_SHARE_ORIGIN`；公网部署必须使用 HTTPS 反向代理，并正确设置 `WORKSPACE_COOKIE_SECURE=true` 与 `WORKSPACE_TRUST_PROXY=true`。

### 第一次打开后做什么？

1. 进入 **Asset Wizard**，创建项目或打开内置示例。
2. 在组件和动效阶段搜索候选资产，查看真实预览和来源信息。
3. 保存需要复用的资产，再进入页面阶段创建语义布局。
4. 在画布中分别调整桌面、平板和手机位置，并通过右键菜单显式绑定方案。
5. 进入最终装配预览，确认可渲染结果后导出 JSON/ZIP 或 React 项目。

## 导出内容

Front-Series 的导出不是一张截图，而是一组可以继续审阅和开发的交付物：

- **Workbench JSON / ZIP**：项目状态、页面、断点布局、资产库、绑定方案和版本信息。
- **Component / animation library**：公开来源 URL、实现变体、props、依赖和许可元数据。
- **Layout library**：与具体组件实现分离的语义布局和断点规则。
- **Assembly plan**：槽位到组件与动效的显式映射，以及兼容性信息。
- **Runnable React app**：独立的 Vite + React 项目与安装计划，方便继续开发。
- **AI brief / prompts / asset records**：用于交接、复盘和后续自动化的上下文资料。

外部素材以官方 registry 引用为主，导出的应用安装和运行可能需要网络；具体条目的使用和再分发请以条目级许可信息为准。

## 工作台架构

```text
React Router
    └── /asset-wizard（懒加载路由）
        └── Workbench dashboard（轻量项目列表）
            ├── 打开/新建项目 → WorkbenchEditor（按需加载）
            │   ├── model + registry + 资产配置
            │   ├── 页面布局 → 响应式 Canvas（进入布局阶段后加载）
            │   └── 校验绑定 → 最终装配预览 → React 项目导出
            ├── 导入项目 → 导入/恢复模块（点击后加载）
            └── 账号入口 → 账号面板（点击后加载）→ 可选 SQLite 同步与只读分享
```

首页项目列表不会预先下载完整素材 registry、编辑器或 Canvas；浏览器 E2E 会持续检查这些首屏资源边界。重型 WebGL/Canvas 实现只在对应资产真正进入预览或导出页面时加载。

完整的数据流、模块边界和服务边界见 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 质量与验证

常用本地检查：

```bash
# 代码与文档
npm run lint
npm run format:check
npm run docs:check
npm run audit:security

# 工作台与可选服务
npm run test:workbench
npm run test:local-git-service
npm run test:workspace-service

# 构建
npm run build:workspace
npm run build
```

工作台 reducer 还包含固定随机种子的生命周期差分测试，覆盖资产删除与 ID 重用、页面复制、槽位、断点布局和多方案回放；每组历史都用普通 reducer 建立基准，并核对索引回放的最终状态，防止性能优化改变历史语义。

需要 Chrome/Chromium 时，还可以运行：

```bash
npm run test:workbench:e2e
npm run test:workbench:account
npm run test:router:e2e
npm run test:workbench:preview -- dist-workspace
npm run test:site:production:e2e -- dist
```

CI 会在 GitHub Actions 中执行依赖审计、文档与格式检查、全仓 lint、服务和工作台测试、独立工作台构建、完整站点构建，以及浏览器验收。`WORKBENCH_CHROME` 可用于指定本机 Chrome 或 Chromium 路径。

## 主要目录

```text
src/tools/asset-wizard/   工作台 UI、目录、状态模型、画布、导入导出
workspace-service/        可选的账号、SQLite 同步与只读分享 API
local-git-service/        开发模式下的本机项目历史服务
scripts/                  registry、构建、媒体和验收脚本
docs/workbench-gallery/   README 使用的工作台截图
public/r/                 生成的组件 registry 条目
```

## 数据、安全与部署边界

- 本地草稿默认只保存在当前浏览器。
- 开启账号和分享服务后，用户数据会保存在运行服务电脑的 SQLite 数据库中，默认路径为 `~/.front-series/workspace.sqlite`。
- 局域网分享适用于可信网络；不要在公共或不可信 Wi-Fi 中分享敏感项目。
- 导入与保存边界经过显式限制：项目 JSON 和 ZIP 素材包均不超过 16 MB；解压后的项目历史最多 50,000 条；组件与动效素材合计最多 12,000 条。工作台会在保存时执行同一上限，达到上限后仍可编辑现有资产；已保存资产列表每页显示 48 项。版本差异报告最多展示 2,000 条。
- 历史记录采用带校验的压缩封装，异常或过大的文件会在重放前拒绝；达到 50,000 条编辑历史时暂停新修改，撤销后即可继续，不会静默丢弃历史。
- 公网部署请使用 HTTPS 反向代理，并仅将流量转发到环回监听的工作区服务。
- 安全漏洞请通过 [Security Advisory](https://github.com/Asunainlove/Front-Series/security/advisories/new) 私下报告，不要直接公开提交敏感细节。

## 项目状态与路线图

Front-Series 当前聚焦于本地优先的资产发现、响应式页面装配和可运行项目导出。后续方向包括：

- 扩展可直接预览的组件与动效适配器覆盖范围。
- 增强跨项目资产复用、版本记录和迁移体验。
- 完善团队协作、评论和审阅流程。
- 增加更多导出目标与部署模板。

## 来源与许可

- Front-Series 的产品名称、品牌、工作台流程和新增代码由本项目独立维护。
- 部分组件与动效采用 React Bits 公开作品，并在工作台条目中保留来源、版本和许可元数据。
- 仓库中的 `LICENSE.md` 保留上游 React Bits 的 MIT + Commons Clause 许可文本；它不代表仓库中所有第三方素材，也不应被理解为所有代码和素材都适用同一许可。
- 使用或再分发具体素材前，请核对对应文件、registry 条目及上游许可条件。

## 参与贡献

欢迎提交可复现的问题、功能建议和代码贡献。开始之前请阅读：

- [中文贡献指南](CONTRIBUTING.zh-CN.md)
- [English contribution guide](CONTRIBUTING.md)
- [行为准则](CODE_OF_CONDUCT.md)
- [安全政策](SECURITY.md)

如果 Front-Series 对你的前端工作有帮助，欢迎点一个 Star，或者分享你用它完成的页面装配案例。
