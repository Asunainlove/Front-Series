<div align="center">
  <img src="src/assets/front-series-mark.svg" width="80" height="80" alt="Front-Series logo" />
  <h1>Front-Series</h1>
  <p><strong>A React workbench for real-world component and page composition</strong></p>
  <p>Discover assets, tune props, compose responsive pages, and export a runnable frontend project.</p>
  <p>
    <a href="README.md">简体中文</a> ·
    <a href="README.en.md">English</a> ·
    <a href="CONTRIBUTING.md">Contributing</a> ·
    <a href="SUPPORT.md">Support</a>
  </p>
  <p>
    <a href="https://github.com/Asunainlove/Front-Series/actions/workflows/ci.yml"><img src="https://github.com/Asunainlove/Front-Series/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status" /></a>
    <img src="https://img.shields.io/badge/Node.js-%E2%89%A5_22.21.0-339933?logo=nodedotjs&logoColor=white" alt="Node.js 22.21.0 or newer" />
    <img src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white" alt="React 19" />
    <img src="https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white" alt="Vite 8" />
  </p>
</div>

> **Front-Series is independently developed and maintained.** It is not an official React Bits product and is not a branch intended for upstream changes. Some components and motion assets are adapted from public React Bits works; each relevant entry retains its source, version, and license metadata.

## Product thesis

Front-Series focuses on the part of frontend work that usually creates the most context switching: moving between component inspiration, prop tuning, responsive layout, page composition, and runnable code.

It turns those steps into one traceable workflow:

```text
Discover assets → Configure assets → Create pages → Edit semantic layouts → Bind implementations → Preview → Export
```

This is more than a screenshot gallery. It is a local-first React workbench for editing, saving, previewing, and exporting composed page results.

## Highlights

- **Asset catalogue**: Search, filter, favorite, and paginate through components and motion assets.
- **Real previews**: Render supported assets through local adapters and explain why an asset is not previewable when it is not.
- **Multi-page canvas**: Build pages from semantic slots with independent desktop, tablet, and mobile layouts.
- **Explicit bindings**: Bind page slots to component assets without coupling layout state to implementation details.
- **Nine editable examples**: Start from curated compositions that demonstrate the workflow and responsive behavior.
- **Import and export**: Move workbench JSON/ZIP projects between machines or continue development in a generated project; journals are compressed when useful so undo and recovery keep the full edit history.
- **Reliable drafts**: Keep drafts in the browser by default; if persistence fails, the current session stays editable and exposes full JSON/ZIP backup actions. Accounts, SQLite sync, and read-only sharing are optional.
- **On-demand loading**: Keep the project dashboard lean; load the full editor, asset registry, responsive canvas, account panel, and import flow only when used.
- **Verifiable delivery**: Ship with lint, documentation, service, workbench, build, and browser-acceptance checks.

## Preview

<table>
  <thead>
    <tr>
      <th>01 · Discover and configure components</th>
      <th>02 · Explore motion assets</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td width="50%"><a href="docs/workbench-gallery/components-desktop.png"><img src="docs/workbench-gallery/components-desktop.png" alt="Front-Series component gallery and live previews" width="100%" /></a></td>
      <td width="50%"><a href="docs/workbench-gallery/motion-desktop.png"><img src="docs/workbench-gallery/motion-desktop.png" alt="Front-Series motion asset gallery" width="100%" /></a></td>
    </tr>
    <tr>
      <th>03 · Manage projects and drafts</th>
      <th>04 · Compose from examples</th>
    </tr>
    <tr>
      <td width="50%"><a href="docs/workbench-gallery/project-board.png"><img src="docs/workbench-gallery/project-board.png" alt="Front-Series project dashboard" width="100%" /></a></td>
      <td width="50%"><a href="docs/workbench-gallery/examples-nine-desktop.png"><img src="docs/workbench-gallery/examples-nine-desktop.png" alt="Nine editable responsive assembly examples" width="100%" /></a></td>
    </tr>
  </tbody>
</table>

More breakpoints and workflow previews: [component gallery](docs/workbench-gallery/components-tablet.png) · [examples on tablet](docs/workbench-gallery/examples-nine-tablet.png) · [examples on phone](docs/workbench-gallery/examples-nine-phone.png) · [examples at 320px](docs/workbench-gallery/examples-nine-320.png) · [project setup](docs/workbench-gallery/project-setup.png) · [semantic canvas on phone](docs/workbench-gallery/project-canvas-phone.png) · [read-only share](docs/workbench-gallery/shared-preview-phone.png)

## Quick start

### Requirements

- Node.js **22.21.0 or newer**
- npm
- A modern JavaScript-capable browser
- Chrome or Chromium for browser-based end-to-end checks

### Install and run the workbench

```bash
git clone https://github.com/Asunainlove/Front-Series.git
cd Front-Series

npm ci
npm run build:workspace
npm start
```

Open the local URL printed by the server and navigate to:

```text
/asset-wizard
```

The URL will look similar to:

```text
http://127.0.0.1:<port>/asset-wizard
```

`npm start` runs the standalone workbench service. Run `npm run build:workspace` before the first start because it generates the production workbench bundle.

### Development mode

Use Vite with hot reload while editing:

```bash
npm run dev
```

Open the Vite URL printed in the terminal and append `/asset-wizard`. Development mode also starts the local registry watcher, which is useful when iterating on UI, state models, or asset adapters.

### LAN preview

On a trusted private Wi-Fi network, use:

```bash
npm run start:lan
```

For phone access, configure `WORKSPACE_SHARE_ORIGIN` as described in the Chinese README. Public deployments must use an HTTPS reverse proxy and set `WORKSPACE_COOKIE_SECURE=true` and `WORKSPACE_TRUST_PROXY=true` correctly.

## Architecture

```text
React Router
    └── /asset-wizard (lazy route)
        └── Workbench dashboard (lightweight project list)
            ├── Open/create project → WorkbenchEditor (loaded on demand)
            │   ├── model + registry + asset configuration
            │   ├── Page layout → responsive Canvas (loaded at the layout stage)
            │   └── Validate bindings → live preview → React project export
            ├── Import project → import/recovery module (loaded on click)
            └── Account entry → account panel (loaded on click) → optional SQLite sync and read-only sharing
```

The dashboard does not preload the full asset registry, editor, or Canvas. Browser E2E tests guard these initial-request boundaries.

The design principles are:

1. **Separate catalogue, layout, and implementation**: saving an asset does not create a page or binding automatically.
2. **Use abstract slots for layout**: page structure can be edited before choosing an implementation.
3. **Validate bindings before assembly**: only the latest renderable binding is used in the final composition.
4. **Local first, services optional**: exploration, editing, and export work without an account.
5. **Keep provenance visible**: external assets retain source revision, fingerprint, and license status.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the complete data flow and service boundaries.

## Repository layout

```text
src/tools/asset-wizard/   Workbench UI, catalogue, state, canvas, import/export
workspace-service/        Optional account, SQLite sync, and sharing API
local-git-service/        Local project history service for development
scripts/                  Registry, build, media, and acceptance tooling
docs/workbench-gallery/   Screenshots used in the README
public/r/                 Generated component registry entries
```

## Useful commands

```bash
# Local development
npm run dev

# Build and run the standalone workbench
npm run build:workspace
npm start

# Quality and security checks
npm run lint
npm run format:check
npm run audit:security
npm run docs:check

# Workbench and service tests
npm run test:workbench
npm run test:local-git-service
npm run test:workspace-service

# Build the complete site
npm run build
```

The full CI workflow also covers component documentation, SEO, sound, media, routing, and Chrome acceptance. Set `WORKBENCH_CHROME` to point browser checks at a local Chrome or Chromium binary.

## Data, security, and deployment boundaries

- Local drafts are stored in the current browser by default.
- When accounts and sharing are enabled, user data is stored in SQLite on the machine running the service. The default path is `~/.front-series/workspace.sqlite`.
- LAN sharing is intended for trusted networks; do not share sensitive projects over public or untrusted Wi-Fi.
- Imports are explicitly bounded: project JSON and ZIP packages are limited to 16 MB, expanded project journals to 50,000 entries, the combined component/animation libraries to 12,000 entries, and migration reports to 2,000 displayed changes. Journals use a checksummed compressed envelope when useful, and malformed or oversized files are rejected before replay. When editing reaches 50,000 journal entries, the workbench pauses new changes until an undo frees space instead of silently dropping history.
- For public deployment, use an HTTPS reverse proxy and forward traffic only to the loopback-bound workspace service.
- Report vulnerabilities privately through the [Security Advisory](https://github.com/Asunainlove/Front-Series/security/advisories/new) flow.

## Project status

Front-Series currently focuses on local-first asset discovery, page composition, and runnable project export. Planned directions include:

- Expanding the set of assets with direct local previews.
- Improving cross-project asset reuse, versioning, and migration.
- Adding richer team collaboration, comments, and review workflows.
- Providing more export targets and deployment templates.

## Attribution and licensing

- The Front-Series product name, brand, workbench workflow, and new project code are maintained independently in this repository.
- Some components and motion assets are adapted from public React Bits works, with source, revision, and license metadata retained in the workbench records.
- `LICENSE.md` contains the upstream React Bits MIT + Commons Clause license text; it does not mean every third-party asset in this repository uses the same terms.
- Check the relevant file, registry entry, and upstream license before using or redistributing a specific asset.

## Contributing

Issues, reproducible bug reports, feature proposals, and code contributions are welcome. Before contributing, read:

- [Contributing guide](CONTRIBUTING.md)
- [中文贡献指南](CONTRIBUTING.zh-CN.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security policy](SECURITY.md)

If Front-Series is useful to your frontend work, consider starring the repository or sharing a composition you built with it.
