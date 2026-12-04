# 参与 Front-Series 贡献

[简体中文](CONTRIBUTING.zh-CN.md) · [English](CONTRIBUTING.md) · [获取帮助 / Support](SUPPORT.md)

感谢你帮助改进 Front-Series。欢迎提交可复现的问题、聚焦的改进、文档更新和代码贡献。

## 开始之前

- 提交前先搜索现有 [Issues](https://github.com/Asunainlove/Front-Series/issues)，避免重复。
- 请在所有项目交流空间遵守[社区行为准则](CODE_OF_CONDUCT.md)。
- 较大的改动建议先开 Issue，讨论范围和实现方向。
- 如发现疑似安全漏洞，请遵循 [SECURITY.md](SECURITY.md) 的私下报告流程，不要提交公开 Issue。
- Front-Series 是独立项目。素材目录中的部分条目链接至 React Bits 作品；请保留每项素材的来源、版本、署名和适用许可，不要将上游作品描述为 Front-Series 原创。

## 本地运行

需要 Node.js 22.21.0 或更高版本及 npm：

```bash
npm ci
npm run build:workspace
npm start
```

开发工作台时运行 `npm run dev`，打开 Vite 打印的本机地址。只有修改配套素材目录或使用其 registry watcher 时，才需要 `npm run dev:catalog`。

## 保持产品边界

- 保持素材发现、已保存资产、语义布局、绑定方案和最终装配为彼此独立的工作流阶段。
- 布局画布使用抽象占位；真实组件只应出现在候选比较和最终装配预览中。
- 保留来源/许可元数据，不要静默迁移项目固定的 registry 版本。
- 本地 Git 历史仅作用于 `projects/` 下登记的生成项目；不得使用项目历史 helper 操作源码仓库。
- 不要提交凭据、本机 SQLite 数据库、用户项目数据、构建输出或包含私人数据的生成截图。

## 验证改动

请根据改动范围运行相关检查。CI 还会在独立 Chrome job 中运行浏览器验收；主要本地非浏览器检查：

```bash
npm run lint
npm run format:check
npm run audit:security
npm run docs:check
npm run test:docs
npm run test:code-injection
npm run test:workbench
npm run test:local-git-service
npm run test:workspace-service
npm run test:prop-docs
npm run test:shape-magic
npm run test:boot
npm run test:seo
npm run test:sounds
npm run test:media
npm run build:workspace
npm run build
```

GitHub Actions 会在非浏览器检查通过后，于隔离的 Chrome job 中运行浏览器验收。若要在本机运行同一组检查，请先执行 `npm run build:workspace`，再依次运行 `npm run test:workbench:e2e`、`npm run test:workbench:account`、`npm run test:router:e2e` 和 `npm run test:workbench:preview -- dist-workspace`。如果无法自动发现浏览器，可用 `WORKBENCH_CHROME` 指定 Chrome/Chromium 可执行文件。

若改动影响界面，请酌情附上改动前后截图，并检查桌面和窄屏手机布局。无法运行某项检查时，请在 Pull Request 中说明。

## Pull Request

1. 使用聚焦的分支名称，例如 `feat/简短描述`、`fix/简短描述` 或 `docs/简短描述`。
2. 控制改动范围，并说明它如何帮助使用者。
3. 行为发生变化时同步更新文档和测试。
4. 提供简洁摘要、验证结果，以及相关截图。
5. 明确指出对第三方素材或许可元数据的更改。

提交贡献即表示你确认有权按本项目及所包含第三方材料的适用条件分享相关内容。
