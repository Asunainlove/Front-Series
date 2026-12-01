# Security / 安全

[English](#english) · [简体中文](#简体中文)

<a id="english"></a>

## English

Thank you for helping keep Front-Series and its users safe. **Please do not disclose suspected vulnerabilities in a public issue, discussion, pull request, screenshot, or log.**

### Report privately

Use [GitHub's private vulnerability reporting form](https://github.com/Asunainlove/Front-Series/security/advisories/new). Include the affected commit or branch, a concise impact summary, and reproducible steps. Redact passwords, session cookies, share URLs/tokens, personal information, and private project contents. Please allow maintainers to investigate and coordinate a fix before public disclosure.

If the issue is solely in an upstream React Bits asset or another dependency, report it to that project's maintainers as well; include the exact asset/version and explain any Front-Series-specific integration impact here.

### In-scope areas

- JSON/ZIP project import, validation, and export.
- The development-only local Git helper and its project-path boundary.
- Workspace account, session, project-sync, and read-only share APIs.
- Build, registry, and dependency handling that can affect Front-Series users.

### Deployment and data notes

The workspace service binds to loopback by default; LAN access is opt-in. In LAN mode, account/session/private-project API routes remain local-only and other devices can use only anonymous read-only share routes. Its SQLite database stores password-derived account data and synced project documents. Read-only share links are bearer secrets: keep them private and revoke them when no longer needed. Follow the README's HTTPS reverse-proxy guidance before exposing a workspace to a network beyond trusted local use. Do not send real credentials or live share links in a report.

Front-Series is independent. Some catalog entries adopt React Bits work; upstream source and licensing remain attributable to their respective projects.

---

<a id="简体中文"></a>

## 简体中文

感谢你帮助保护 Front-Series 及其用户。**请不要在公开 Issue、讨论、Pull Request、截图或日志中披露疑似安全漏洞。**

### 私下报告

请使用 [GitHub 私下漏洞报告表单](https://github.com/Asunainlove/Front-Series/security/advisories/new)。请提供受影响的提交或分支、简要影响说明和可复现步骤。提交前请遮盖密码、会话 Cookie、分享链接/令牌、个人信息和私人项目内容。请给维护者留出调查并协调修复的时间，再进行公开披露。

如果问题仅存在于 React Bits 上游素材或其他依赖中，也请向对应项目维护者报告；同时注明准确素材/版本，并说明其对 Front-Series 集成造成的具体影响。

### 报告范围

- 项目 JSON/ZIP 导入、校验与导出。
- 仅用于开发模式的本机 Git helper 及项目路径边界。
- 工作区账号、会话、项目同步和只读分享 API。
- 可能影响 Front-Series 用户的构建、registry 与依赖处理。

### 部署与数据提示

工作区服务默认只绑定环回地址；局域网访问需要显式启用。局域网模式下账号/会话/私人项目接口仍只允许电脑本机访问，其他设备只可使用匿名只读分享接口。SQLite 数据库包含密码派生的账号数据和同步项目文档。只读分享链接是持有者即可访问的秘密，请勿公开，不需要时及时撤销。将工作区暴露到可信本地网络以外之前，请遵循 README 中的 HTTPS 反向代理说明。报告中不要发送真实凭据或仍有效的分享链接。

Front-Series 是独立项目，目录中的部分条目采用 React Bits 上游作品；上游来源与许可仍归属于相应项目。
