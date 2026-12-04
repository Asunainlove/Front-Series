# Contributing to Front-Series

[简体中文](CONTRIBUTING.zh-CN.md) · [English](CONTRIBUTING.md) · [Support / 获取帮助](SUPPORT.md)

Thanks for helping improve Front-Series. Reproducible bug reports, focused improvements, documentation updates, and code contributions are welcome.

## Before you start

- Search existing [issues](https://github.com/Asunainlove/Front-Series/issues) before opening a duplicate.
- Please follow the [Code of Conduct](CODE_OF_CONDUCT.md) in all project spaces.
- For a larger change, open an issue first to discuss scope and approach.
- For suspected vulnerabilities, follow [SECURITY.md](SECURITY.md); do not open a public issue.
- Front-Series is independent. Some catalog entries link to React Bits work; preserve each asset's attribution, source, version, and applicable license. Do not present upstream work as original Front-Series work.

## Local setup

Use Node.js 22.21.0 or newer and npm:

```bash
npm ci
npm run build:workspace
npm start
```

For workbench development, run `npm run dev` and open the local URL printed by Vite. Use `npm run dev:catalog` only when working on the companion catalogue or its registry watcher.

## Keep product boundaries intact

- Keep asset discovery, saved assets, semantic layouts, binding plans, and final assembly as separate workflow stages.
- The layout canvas uses abstract placeholders; real components belong in candidate comparisons and final assembly previews.
- Preserve source/license metadata and avoid silently migrating a project's pinned registry version.
- Local Git history is scoped to registered generated projects under <code>projects/</code>; do not use the project-history helper on the source repository.
- Do not commit credentials, local SQLite databases, user project data, build output, or generated screenshots containing private data.

## Validate your changes

Run checks relevant to the change. CI also runs the browser acceptance suites in a separate Chrome job. The primary local non-browser checks are:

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

GitHub Actions runs the browser checks in an isolated Chrome job after the non-browser checks pass. To run the same checks locally, first run <code>npm run build:workspace</code>, then <code>npm run test:workbench:e2e</code>, <code>npm run test:workbench:account</code>, <code>npm run test:router:e2e</code>, and <code>npm run test:workbench:preview -- dist-workspace</code>. Set <code>WORKBENCH_CHROME</code> to your Chrome/Chromium executable when it is not discovered automatically.

For visible UI changes, include before/after screenshots when useful and check desktop and narrow-phone layouts. If a check cannot be run, mention that in the pull request.

## Pull requests

1. Use a focused branch such as <code>feat/short-description</code>, <code>fix/short-description</code>, or <code>docs/short-description</code>.
2. Keep the change scoped and explain why it helps users.
3. Update documentation and tests when behavior changes.
4. Include a concise summary, verification results, and relevant screenshots.
5. Call out changes to third-party assets or license metadata explicitly.

By submitting a contribution, you confirm that you have the right to share it under the terms applicable to the project and any included third-party material.
