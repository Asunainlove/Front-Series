<div align="center">
  <img src="src/assets/front-series-mark.svg" width="80" height="80" alt="Front-Series logo" />
  <h1>Front-Series</h1>
  <p><strong>面向真实交付的 React 组件与页面装配工作台</strong></p>
  <p>从资产发现、属性配置到响应式页面装配，把灵感变成可运行的前端项目。</p>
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

> **Front-Series 是独立开发和独立维护的产品。** 它不是 React Bits 官方产品，也不是用于向上游合并修改的分支。项目中的部分组件与动效来自 React Bits 的公开作品；对应条目会保留来源、版本和许可信息。

## 产品定位

Front-Series 解决的是前端开发中最容易反复消耗时间的一段流程：在组件灵感、属性调试、响应式布局、页面组合和可运行代码之间不断切换。

它把这些步骤组织成一条可追踪的工作流：

```text
发现资产 → 配置资产 → 创建页面 → 编辑语义布局 → 显式绑定 → 实时预览 → 导出项目
```

这不是一个只能看截图的组件展示页，而是一个可以在本地运行、编辑、保存和导出页面装配结果的 React 工作台。

## 核心能力

- **资产目录**：搜索、筛选、收藏和分页浏览组件与动效。
- **真实预览**：使用本地适配器渲染可预览资产，并明确显示不可预览原因。
- **多页面画布**：用语义化槽位组织页面结构，分别编辑桌面、平板和手机布局。
- **显式绑定**：将页面槽位与组件资产绑定，避免布局与实现互相污染。
- **装配示例**：内置九份可编辑示例，用于快速理解工作流和验证响应式效果。
- **导入导出**：支持工作台 JSON/ZIP 导入导出，便于备份、迁移和继续开发；历史记录会在需要时压缩保存，保持完整撤销与恢复能力。
- **可靠草稿**：草稿默认保存在当前浏览器；保存失败时保留当前编辑，并提供完整 JSON/ZIP 备份入口。账号、SQLite 同步和只读分享是可选能力。
- **按需加载**：项目列表保持轻量；完整编辑器、素材 registry、响应式画布、账号面板和导入模块按用户操作加载。
- **可验证交付**：包含 lint、文档检查、服务测试、工作台测试、构建和浏览器验收流程。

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

更多断点与流程预览：[组件画廊](docs/workbench-gallery/components-tablet.png) · [示例平板](docs/workbench-gallery/examples-nine-tablet.png) · [示例手机](docs/workbench-gallery/examples-nine-phone.png) · [示例 320px 窄屏](docs/workbench-gallery/examples-nine-320.png) · [项目设置](docs/workbench-gallery/project-setup.png) · [手机语义画布](docs/workbench-gallery/project-canvas-phone.png) · [只读分享](docs/workbench-gallery/shared-preview-phone.png)

## 快速开始

### 环境要求

- Node.js **22.21.0 或更高版本**
- npm
- 支持现代 JavaScript 的浏览器
- 端到端浏览器测试另需本机 Chrome 或 Chromium

### 安装并启动工作台

```bash
git clone https://github.com/Asunainlove/Front-Series.git
cd Front-Series

npm ci
npm run build:workspace
npm start
```

打开终端显示的本地地址，并进入：

```text
/asset-wizard
```

通常访问地址类似：

```text
http://127.0.0.1:<端口>/asset-wizard
```

`npm start` 会启动独立工作台服务。首次启动前必须执行 `npm run build:workspace`，因为该命令会生成工作台专用的生产构建。

### 开发模式

开发时使用 Vite 热更新：

```bash
npm run dev
```

然后访问终端输出的 Vite 地址及 `/asset-wizard`。开发模式会同时启动本地 registry watcher，适合修改界面、状态模型和素材适配器时实时查看效果。

### 局域网预览

在可信的私人 Wi-Fi 中，可以使用：

```bash
npm run start:lan
```

如果需要手机访问，请按 README 中的分享配置设置 `WORKSPACE_SHARE_ORIGIN`。公网部署必须使用 HTTPS 反向代理，并正确配置 `WORKSPACE_COOKIE_SECURE=true` 和 `WORKSPACE_TRUST_PROXY=true`。

## 工作台架构

```text
React Router
    └── /asset-wizard（懒加载路由）
        └── Workbench dashboard（轻量项目列表）
            ├── 打开/新建项目 → WorkbenchEditor（按需加载）
            │   ├── model + registry + 资产配置
            │   ├── 页面布局 → 响应式 Canvas（进入布局阶段后加载）
            │   └── 校验绑定 → 实时预览 → React 项目导出
            ├── 导入项目 → 导入/恢复模块（点击后加载）
            └── 账号入口 → 账号面板（点击后加载）→ 可选 SQLite 同步与只读分享
```

首页项目列表不会预先下载完整素材 registry、编辑器或 Canvas；浏览器 E2E 会持续检查这些首屏资源边界。

核心设计原则：

1. **目录、布局和实现分离**：保存资产不会自动创建页面或绑定组件。
2. **布局使用抽象槽位**：页面结构可以先于具体实现独立编辑。
3. **绑定必须经过校验**：只有最新且可渲染的绑定方案才会进入最终装配。
4. **本地优先，服务可选**：没有账号也可以完成本地探索、编辑和导出。
5. **来源可追溯**：外部素材记录来源版本、指纹和许可状态。

完整的数据流和服务边界见 [ARCHITECTURE.md](ARCHITECTURE.md)。

## 主要目录

```text
src/tools/asset-wizard/   工作台 UI、资产目录、状态模型、画布、导入导出
workspace-service/        可选的账号、SQLite 项目同步与分享 API
local-git-service/        开发模式下的本机项目历史服务
scripts/                  registry、构建、媒体和验收脚本
docs/workbench-gallery/   README 使用的工作台截图
public/r/                 生成的组件 registry 条目
```

## 常用命令

```bash
# 本地开发
npm run dev

# 构建并启动独立工作台
npm run build:workspace
npm start

# 代码质量与安全检查
npm run lint
npm run format:check
npm run audit:security
npm run docs:check

# 工作台与服务测试
npm run test:workbench
npm run test:local-git-service
npm run test:workspace-service

# 构建完整站点
npm run build
```

完整 CI 流程还会执行组件文档、SEO、声音、媒体、路由和 Chrome 浏览器验收。Chrome 测试可通过 `WORKBENCH_CHROME` 指定本机浏览器路径。

## 数据、安全与部署边界

- 本地草稿默认只保存在当前浏览器。
- 开启账号和分享服务后，用户数据会保存在运行服务电脑的 SQLite 数据库中，默认路径为 `~/.front-series/workspace.sqlite`。
- 局域网分享适用于可信网络；不要在公共或不可信 Wi-Fi 中分享敏感项目。
- 导入边界经过显式限制：项目 JSON 与 ZIP 素材包均不超过 16 MB；解压后的项目历史最多 50,000 条，编辑素材清单合计最多 12,000 条，版本差异报告最多展示 2,000 条。历史记录采用带校验的压缩封装，异常或过大的文件会在重放前拒绝；编辑历史达到 50,000 条时，工作台会暂停新修改，撤销后即可继续，不会静默丢弃历史。
- 公网部署请使用 HTTPS 反向代理，并仅将流量转发到环回监听的工作区服务。
- 安全漏洞请通过 [Security Advisory](https://github.com/Asunainlove/Front-Series/security/advisories/new) 私下报告，不要直接公开提交敏感细节。

## 项目状态

Front-Series 当前聚焦于本地优先的组件发现、页面装配和可运行项目导出。后续方向包括：

- 扩展可直接预览的资产适配器覆盖范围。
- 增强跨项目的资产复用、版本记录和迁移体验。
- 完善团队协作、评论和审阅流程。
- 增加更多导出目标与部署模板。

## 来源与许可

- Front-Series 的产品名称、品牌、工作台流程和新增代码由本项目独立维护。
- 部分组件与动效采用 React Bits 公开作品，并在工作台条目中保留来源、版本和许可元数据。
- 仓库中的 `LICENSE.md` 包含上游 React Bits 的 MIT + Commons Clause 许可文本；它不代表仓库中所有第三方素材，也不应被理解为所有代码和素材都适用同一许可。
- 使用或再分发具体素材前，请核对对应文件、registry 条目及上游许可条件。

## 参与贡献

欢迎提交可复现的问题、功能建议和代码贡献。开始之前请阅读：

- [中文贡献指南](CONTRIBUTING.zh-CN.md)
- [English contribution guide](CONTRIBUTING.md)
- [行为准则](CODE_OF_CONDUCT.md)
- [安全政策](SECURITY.md)

如果这个项目对你的前端工作有帮助，欢迎点一个 Star，或者分享你的装配案例。
