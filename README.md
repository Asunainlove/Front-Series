<div align="center">
  <img src="src/assets/front-series-mark.svg" width="64" height="64" alt="Front-Series 标志" />
  <h1>Front-Series</h1>
  <p><strong>从界面素材到可运行的 React 项目——在浏览器里完成组合、响应式布局与交付。</strong></p>
  <p>Front-Series 是一个本地优先的视觉工作台。项目显式保存组件与动效绑定，并为桌面、平板和手机保留独立布局。无需账号即可编辑、保存和导出。</p>
  <p><a href="#快速开始">本地运行</a> · <a href="#从一个示例开始">试用示例</a> · <a href="#导出与交接">看交付物</a> · <a href="ARCHITECTURE.md#简体中文">架构</a> · <a href="README.en.md">English</a></p>
  <p><a href="https://github.com/Asunainlove/Front-Series/actions/workflows/ci.yml"><img src="https://github.com/Asunainlove/Front-Series/actions/workflows/ci.yml/badge.svg?branch=main" alt="main 分支的持续集成状态" /></a> <img src="https://img.shields.io/badge/Node.js-22.21%2B-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22.21 或更高版本" /> <img src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white" alt="React 19" /> <img src="https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white" alt="Vite 8" /> <a href="LICENSE.md"><img src="https://img.shields.io/badge/license-MIT%20%2B%20Commons%20Clause-1f2937" alt="MIT plus Commons Clause license" /></a></p>
</div>

<p align="center"><a href="docs/workbench-gallery/examples-nine-desktop.png"><img src="docs/workbench-gallery/front-series-workbench.webp" width="900" alt="Front-Series 工作台的装配示例页：交互控制台、选品页和阅读页都可以打开为自己的草稿" /></a></p>

**9 个[可编辑示例](src/tools/asset-wizard/exampleCatalog.js)** · **219 个[目录素材条目](src/tools/asset-wizard/registryLock.generated.js)** · **129 个[本地预览适配入口](src/tools/asset-wizard/previewEntries.generated.js)**。素材目录、可安全运行的预览适配与可导出的上游组件是不同概念；未经本地适配的条目会明确显示来源和限制。

## 产品能力

| 从设计到交接的工作流 | Front-Series 如何处理                                                                                 |
| -------------------- | ----------------------------------------------------------------------------------------------------- |
| 组合界面素材         | 按用途浏览组件和动效；保存后的素材是独立资产，不会被偷偷插入页面。                                    |
| 构建响应式页面       | 在同一项目中组织多页内容，并分别调整桌面、平板和手机布局。                                            |
| 检查预览边界         | 画布、静态 HTML 和实施说明共享同一预览检查；无法安全预览时说明原因，不回退到旧绑定。                  |
| 安全保存并交付       | 本机自动保存与操作历史无需账号；云同步明确操作；JSON、静态 HTML 与完整 React ZIP 按不同交付场景生成。 |

**独立产品，独立代码仓库。** Front-Series 可以单独克隆、启动和部署；默认使用独立工作台，不要求克隆其他项目或配置第三方 API。上游来源与许可保留在素材记录和导出清单中。

## 工作流一览

```mermaid
flowchart LR
    Project["项目草稿"] --> Assets["组件与动效素材"]
    Assets --> Binding["显式绑定到页面槽位"]
    Binding --> Layout["桌面 · 平板 · 手机独立布局"]
    Layout --> Check["共享预览检查"]
    Layout --> Backup["项目 JSON · 编辑历史"]
    Check --> Snapshot["静态 HTML · 实施说明"]
    Layout --> App["独立 React ZIP"]
```

同一份项目状态既能继续编辑，也能按评审、恢复或开发交接的需要生成不同交付物。

## 克隆后直接运行

Front-Series 是**独立仓库、独立入口、独立前端**：不需要先克隆 React Bits，不需要配置 API key，也不需要启动第三方服务。完成 `npm ci` 后，下面两种方式都会直接渲染 Front-Series 工作台：

| 方式     | 命令                                   | 适合场景                                 |
| -------- | -------------------------------------- | ---------------------------------------- |
| 开发模式 | `npm run dev`                          | Vite 热更新，快速查看和修改 React 前端   |
| 生产模式 | `npm run build:workspace && npm start` | 验证构建产物，以单一 HTTP 地址运行工作台 |

默认页面是 **「我的项目」** 和 **「装配示例」**。浏览器中的草稿、响应式画布、素材预览和导出流程都属于本仓库；React Bits 只作为部分素材的公开来源记录，不是运行时仓库依赖。

## 技术栈与边界

| 层级       | 实现                                                        |
| ---------- | ----------------------------------------------------------- |
| 前端       | React 19 · Vite 8 · 响应式工作台                            |
| 状态与恢复 | 可回放编辑历史 · IndexedDB 草稿库 · localStorage 快照       |
| 交付       | JSON 备份 · 静态 HTML · `workbench.zip` 独立 React 应用     |
| 可选服务   | Node.js HTTP 工作台 · SQLite 同步 · 本机 Git 历史与只读分享 |

## 快速开始

需要 **Node.js 22.21.0 或更高版本**、npm 和现代浏览器。首次安装依赖需要网络。

```bash
git clone https://github.com/Asunainlove/Front-Series.git
cd Front-Series
npm ci
npm run dev
```

打开终端打印的 **Local** 地址。看到「我的项目」和「装配示例」就表示 React 前端已正常渲染。不需要 API 密钥、云服务或额外克隆素材仓库。

运行生产版：

```bash
npm run build:workspace
npm start
```

打开 **http://127.0.0.1:8787/asset-wizard**。修改源码后重新构建；工作台需要 HTTP 服务。导出的 `assembly.html` 可以直接在浏览器打开。

| 运行方式     | 命令                                    | 用途                               |
| ------------ | --------------------------------------- | ---------------------------------- |
| 开发工作台   | `npm run dev`                           | 源码热更新，直接渲染 React 前端    |
| 生产工作台   | `npm run build:workspace` → `npm start` | 静态前端与可选本地服务使用同一地址 |
| 局域网预览   | `npm run start:lan`                     | 在可信网络查看分享预览，需先构建   |
| 组件适配开发 | `npm run dev:catalog`                   | 打开配套目录与工具站               |

## 从一个示例开始

1. 在「我的项目」打开 **序列 · 交互控制台**。工作台会创建独立草稿，内置示例保持原样。
2. 切到「触控偏好」试用开关。在「页面布局」移动手机上的一个槽位，再切回桌面：同一个组件绑定在两个设备上可以有不同的位置。
3. 返回「装配与交付」导出静态 HTML，在工作台之外打开。需要继续开发交互时，导出完整 ZIP，运行里面的 React 应用。

| 在工作台做什么                   | 项目实际保存什么                                                                                                                       |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 比较组件和动效，配置后保存       | 素材变体、属性、版本与来源；保存素材不会自动插入页面。                                                                                 |
| 为每页安排标题、表单、控件等槽位 | 每个槽位在桌面、平板和手机的独立坐标。                                                                                                 |
| 把一个组件和有序动效绑定到槽位   | 多个命名方案。画布只检查最新保存的方案；任意一层无法预览时说明原因，不回退旧方案。                                                     |
| 关闭、重开或移交项目             | 可回放的编辑历史。没有账号也能撤销、恢复和导出；另一标签页编辑时不能覆盖；无法确认其他标签页状态时也会禁止删除，打开时可选择独立副本。 |

## 界面预览

<p align="center">
  <a href="docs/workbench-gallery/controls-preferences-desktop.png"><img src="docs/workbench-gallery/controls-preferences-desktop.png" width="68%" alt="桌面交互控制台：触控偏好页面" /></a>
  <a href="docs/workbench-gallery/controls-preferences-phone.png"><img src="docs/workbench-gallery/controls-preferences-phone.png" width="27%" alt="同一项目在手机上的触控偏好页面" /></a>
</p>

[组件画廊](docs/workbench-gallery/component-gallery-overview.webp) · [桌面装配](docs/workbench-gallery/controls-preferences-desktop.png) · [手机画布](docs/workbench-gallery/project-canvas-phone.png) · [只读分享预览](docs/workbench-gallery/shared-preview-phone.png)

桌面与手机使用同一组件绑定，各自保留布局。图片来自实际运行的工作台；点击可查看原图。

## 导出与交接

| 需要交给谁   | 导出什么        | 接收方怎么用                                                                   |
| ------------ | --------------- | ------------------------------------------------------------------------------ |
| 下一位编辑者 | `project.json`  | 从「导入项目」恢复为独立草稿，继续编辑。含操作历史，请勿当作公开预览分享。     |
| 评审者       | `assembly.html` | 浏览器直接打开静态快照，按窗口宽度切换布局；表单不提交，外部组件标出安装信息。 |
| 实施者       | `AI-BRIEF.md`   | 查看每页当前绑定与占位原因，以及独立的素材和安装清单。                         |
| React 开发者 | `workbench.zip` | 包含以上项目 JSON、资产与布局清单、来源许可和独立的 `app/` 源码。              |

```text
workbench.zip
├── project.json                  # 可再次导入的项目与历史
├── component-library/manifest.json
├── animation-library/manifest.json
├── layout-library/layout.json    # 页面、槽位与三个断点
├── assembly/                     # 显式绑定方案
├── app/                          # 独立 React 应用源码
├── AI-BRIEF.md
├── ASSETS.md
└── LICENSES.md
```

在解压后的 `app` 目录运行：

```bash
npm install
npm run assets
npm run dev
```

导出应用需要 Node.js 22.12.0 或更高版本。它会安装选用的上游组件，不依赖工作台服务。静态 HTML 不会执行这些组件，不能用它代替完整交互验收。

## 架构与验证

- **草稿列表**：列表优先读取独立摘要，打开项目时再加载完整历史。保存、删除和恢复会同时更新草稿及摘要；旧草稿按需建立索引。
- **加载边界**：项目列表不加载完整编辑器。进入素材阶段才加载候选界面，进入布局阶段才加载画布；当前项目的 JSON 备份不依赖这些模块。
- **构建边界**：独立构建只打包工作台使用的预览、封面和示例图，不复制配套工具站及完整 registry；首页、画布、账号面板和导出模块按需要分块加载。
- **草稿恢复与并发编辑**：快照与项目库共用保存版本；有条件时用浏览器锁从读取到最后一次写入串行保护同一草稿。另一标签页须取消或明确选择独立副本；持有锁时拒绝删除编辑中的草稿，不支持锁的环境则拒绝删除以避免竞态。旧快照无法判断先后时会保留双方并让你选择。两侧都不可写时，请保持标签页打开并下载含历史的完整 JSON。清除浏览器数据前，请另存一份。
- **服务边界**：账号、SQLite 同步与只读分享是可选功能。SQLite 默认位于 `~/.front-series/workspace.sqlite`。`npm run start:lan` 用于已构建工作台的可信局域网预览，普通 HTTP 不适合传递敏感内容。

| 验证内容                                        | 命令                                                                                |
| ----------------------------------------------- | ----------------------------------------------------------------------------------- |
| 工作台模型、历史回放、示例与素材包往返          | `npm run test:workbench`                                                            |
| JSX 属性注入与代码示例生成                      | `npm run test:code-injection`                                                       |
| Texture Lab 摄像头权限/释放、媒体竞态与会话隔离 | `npm run test:media`、`npm run test:session`                                        |
| 本机 Git 历史、SQLite 服务与只读分享            | `npm run test:local-git-service`、`npm run test:workspace-service`                  |
| npm 依赖漏洞审计                                | `npm run audit:security`                                                            |
| 生产前端、响应式画布、离线备份与下载回放        | `npm run build:workspace` 后运行 `npm run test:workbench:preview -- dist-workspace` |
| 从 ZIP 构建 React 应用，核对作者内容与搜索导航  | `npm run test:workbench:export`                                                     |
| 旧版数据库升级、摘要修复与保存回滚              | `npm run test:workbench:storage`                                                    |
| 代码与文档                                      | `npm run lint`、`npm run format:check`、`npm run docs:check`                        |

浏览器验收需要 Chrome 或 Chromium，可通过 `WORKBENCH_CHROME` 指定路径。完整检查清单见 [CI 配置](.github/workflows/ci.yml)，模块图和服务边界见[架构说明](ARCHITECTURE.md#简体中文)。

独立工作台的 JavaScript 下载预算为「我的项目」**128 KiB**，打开「新建项目」表单累计 **224 KiB**；配套目录站首页和资产工作台各 **256 KiB**，Texture Lab 与 Lanyard 分别为 **768 KiB** 和 **896 KiB**。CI 在浏览器中运行生产构建，等待对应界面就绪后统计同源脚本的编码响应体大小。见[性能检查与复现命令](ARCHITECTURE.md#性能检查)。

## 来源与许可

Front-Series 是独立维护的产品，不是 React Bits 官方项目。一部分预览使用 [React Bits](https://github.com/DavidHDev/react-bits) 的组件与动效；条目记录了上游版本、完整性指纹与许可。仓库还保留了用于适配开发的素材目录和工具站（`npm run dev:catalog`），它们不是 Front-Series 的默认入口。

上游文件保留其[原始许可及版权声明](LICENSE.md)，不能视作无条件的 MIT 素材包。Front-Series 的独立仓库身份不会改变这些条件；再分发组件、工具或声音，或将上游工具作为托管服务之前，请核对相应许可。导出的素材包附带 `LICENSES.md` 和来源清单。

[贡献指南](CONTRIBUTING.zh-CN.md) · [更新日志](CHANGELOG.md) · [问题与支持](SUPPORT.md) · [私下报告安全问题](SECURITY.md)
