<div align="center">
  <img src="src/assets/front-series-mark.svg" width="64" height="64" alt="Front-Series 标志" />
  <h1>Front-Series</h1>
  <p><strong>在浏览器里装配响应式页面，交付能独立运行的 React 项目。</strong></p>
  <p>Front-Series 是一个本地优先的设计工作台。桌面、平板和手机共用组件与动效，各自保留布局。无需账号即可编辑和导出。</p>
  <p><a href="#快速开始">本地运行</a> · <a href="#从一个示例开始">试用示例</a> · <a href="#导出与交接">看交付物</a> · <a href="ARCHITECTURE.md#简体中文">架构</a> · <a href="README.en.md">English</a></p>
  <p><a href="https://github.com/Asunainlove/Front-Series/actions/workflows/ci.yml"><img src="https://github.com/Asunainlove/Front-Series/actions/workflows/ci.yml/badge.svg?branch=main" alt="main 分支的持续集成状态" /></a></p>
</div>

<p align="center"><a href="docs/workbench-gallery/examples-nine-desktop.png"><img src="docs/workbench-gallery/front-series-workbench.webp" width="900" alt="Front-Series 工作台的装配示例页：交互控制台、选品页和阅读页都可以打开为自己的草稿" /></a></p>

**9 个[可编辑示例](src/tools/asset-wizard/exampleCatalog.js)** · **219 个[公开素材条目](src/tools/asset-wizard/registryLock.generated.js)** · **129 个[本地预览入口](src/tools/asset-wizard/previewEntries.generated.js)**。条目不等于可运行预览：没有本地适配的素材会显示安装来源和限制。

## 快速开始

需要 **Node.js 22.21.0 或更高版本**、npm 和现代浏览器。首次安装依赖需要网络。

```bash
git clone https://github.com/Asunainlove/Front-Series.git
cd Front-Series
npm ci
npm run dev
```

打开终端打印的 **Local** 地址。看到「我的项目」和「装配示例」就表示 React 前端已正常渲染。不需要 API 密钥、云服务或额外克隆素材仓库。

要运行**生产版**，在同一目录执行 `npm run build:workspace`，再运行 `npm start`。默认入口是 `http://127.0.0.1:8787/asset-wizard`，修改源码后需要重新构建。工作台通过 HTTP 运行；下文导出的 `assembly.html` 才是可以双击打开的文件。

## 从一个示例开始

1. 在「我的项目」打开 **序列 · 交互控制台**。工作台会创建独立草稿，内置示例保持原样。
2. 切到「触控偏好」试用开关。在「页面布局」移动手机上的一个槽位，再切回桌面：同一个组件绑定在两个设备上可以有不同的位置。
3. 返回「装配与交付」导出静态 HTML，在工作台之外打开。需要继续开发交互时，导出完整 ZIP，运行里面的 React 应用。

| 在工作台做什么                   | 项目实际保存什么                                                                   |
| -------------------------------- | ---------------------------------------------------------------------------------- |
| 比较组件和动效，配置后保存       | 素材变体、属性、版本与来源；保存素材不会自动插入页面。                             |
| 为每页安排标题、表单、控件等槽位 | 每个槽位在桌面、平板和手机的独立坐标。                                             |
| 把一个组件和有序动效绑定到槽位   | 多个命名方案。画布只检查最新保存的方案；任意一层无法预览时说明原因，不回退旧方案。 |
| 关闭、重开或移交项目             | 可回放的编辑历史。没有账号也能撤销、恢复和导出。                                   |

[组件画廊](docs/workbench-gallery/component-gallery-overview.webp) · [桌面装配](docs/workbench-gallery/controls-preferences-desktop.png) · [手机画布](docs/workbench-gallery/project-canvas-phone.png) · [只读分享预览](docs/workbench-gallery/shared-preview-phone.png)

## 导出与交接

| 需要交给谁   | 导出什么        | 接收方怎么用                                                                   |
| ------------ | --------------- | ------------------------------------------------------------------------------ |
| 下一位编辑者 | `project.json`  | 从「导入项目」恢复为独立草稿，继续编辑。含操作历史，请勿当作公开预览分享。     |
| 评审者       | `assembly.html` | 浏览器直接打开静态快照，按窗口宽度切换布局；表单不提交，外部组件标出安装信息。 |
| 实施者       | `AI-BRIEF.md`   | 查看每页当前绑定与占位原因，以及独立的素材和安装清单。                         |
| React 开发者 | `workbench.zip` | 包含以上项目 JSON、资产与布局清单、来源许可和独立的 `app/` 源码。              |

在解压后的 `app` 目录运行：

```bash
npm install
npm run assets
npm run dev
```

导出应用需要 Node.js 22.12.0 或更高版本。它会安装选用的上游组件，不依赖工作台服务。静态 HTML 不会执行这些组件，不能用它代替完整交互验收。

## 架构与验证

- **加载边界**：项目列表不加载完整编辑器。进入素材阶段才加载候选界面，进入布局阶段才加载画布；当前项目的 JSON 备份不依赖这些模块。
- **构建边界**：独立构建只打包工作台使用的预览、封面和示例图，不复制配套工具站及完整 registry。本次构建目录合计约 7.4 MB（所有文件的未压缩体积，不是首屏流量）。
- **草稿恢复**：快照与项目库共用保存版本。即使只有一侧写入成功，也能从「我的项目」重开；无法判断先后的旧草稿会让你选择副本。两侧都不可写时，请保持标签页打开，下载含历史的完整 JSON。这份备份可离线导出；清除浏览器数据前，请另存一份。
- **服务边界**：账号、SQLite 同步与只读分享是可选功能。SQLite 默认位于 `~/.front-series/workspace.sqlite`。`npm run start:lan` 用于已构建工作台的可信局域网预览，普通 HTTP 不适合传递敏感内容。

| 验证内容                                       | 命令                                                                                |
| ---------------------------------------------- | ----------------------------------------------------------------------------------- |
| 工作台模型、历史回放、示例与素材包往返         | `npm run test:workbench`                                                            |
| 本机 Git 历史、SQLite 服务与只读分享           | `npm run test:local-git-service`、`npm run test:workspace-service`                  |
| 生产前端、响应式画布、离线备份与下载回放       | `npm run build:workspace` 后运行 `npm run test:workbench:preview -- dist-workspace` |
| 从 ZIP 构建 React 应用，核对作者内容与搜索导航 | `npm run test:workbench:export`                                                     |
| 代码与文档                                     | `npm run lint`、`npm run format:check`、`npm run docs:check`                        |

浏览器验收需要 Chrome 或 Chromium，可通过 `WORKBENCH_CHROME` 指定路径。完整检查清单见 [CI 配置](.github/workflows/ci.yml)，模块图和服务边界见[架构说明](ARCHITECTURE.md#简体中文)。

`npm run bench:workbench:export` 测量 1,000 个槽位复用同一资产时，生成 React 文件、静态 HTML 和实施说明的耗时。输出是各运行七次的中位数，不含安装、构建或磁盘读写。

## 来源与许可

Front-Series 是独立维护的产品，不是 React Bits 官方项目。一部分预览使用 [React Bits](https://github.com/DavidHDev/react-bits) 的组件与动效；条目记录了上游版本、完整性指纹与许可。仓库还保留了用于适配开发的素材目录和工具站（`npm run dev:catalog`），它们不是 Front-Series 的默认入口。

上游文件保留其[原始许可及版权声明](LICENSE.md)，不能视作无条件的 MIT 素材包。Front-Series 的独立仓库身份不会改变这些条件；再分发组件、工具或声音，或将上游工具作为托管服务之前，请核对相应许可。导出的素材包附带 `LICENSES.md` 和来源清单。

[贡献指南](CONTRIBUTING.zh-CN.md) · [更新日志](CHANGELOG.md) · [问题与支持](SUPPORT.md) · [私下报告安全问题](SECURITY.md)
