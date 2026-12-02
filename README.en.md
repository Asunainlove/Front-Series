<div align="center">
  <img src="src/assets/front-series-mark.svg" width="76" height="76" alt="Front-Series logo" />
  <h1>Front-Series</h1>
  <p><strong>A React workbench for real-world component and page composition</strong></p>
  <p>Discover assets, tune props, compose responsive pages, and turn a design idea into a runnable, traceable frontend project.</p>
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

> **Independent product statement:** Front-Series is independently developed and maintained. It is not an official React Bits product and is not a branch intended for upstream changes. Some public React Bits works are used as traceable source assets; relevant entries retain source, revision, fingerprint, and license metadata.

## What is Front-Series?

Front-Series brings several routinely fragmented frontend tasks into one verifiable workflow:

```text
Discover assets → Configure props → Create pages → Edit responsive semantic layouts → Bind implementations → Preview assembly → Export
```

It is not only a screenshot gallery, and it is not a single-page editor that couples layout and implementation. It is a **local-first React page-composition workbench**: layouts can be designed independently, components can be configured and reused, and only validated bindings enter the final assembly.

### Project snapshot

| Item             | Current implementation                                                           |
| ---------------- | -------------------------------------------------------------------------------- |
| Product shape    | Local-first React component and page-composition workbench                       |
| Main entry       | `/asset-wizard`                                                                  |
| Frontend stack   | React 19 · React Router 7 · Vite 8                                               |
| Runtime          | Node.js 22.21.0+ · npm · a modern browser                                        |
| Local services   | Standalone workbench service, optional SQLite sync, and read-only sharing        |
| Delivery formats | Workbench JSON / ZIP projects and runnable React exports                         |
| Quality gates    | Unit tests, service tests, builds, documentation checks, and Chromium acceptance |

## Why it exists

A component catalogue can answer “can I find something attractive?”, but a real project still needs to answer: how should its props be locked? Which page owns it? How should desktop, tablet, and mobile layouts diverge? Is the final binding actually renderable? How can another developer continue the work?

Front-Series makes those decisions explicit while preserving a few important boundaries:

- **Separate catalogue, layout, and implementation**: saving an asset does not create a page or silently change layout state.
- **Layout before implementation**: the canvas uses semantic slots, so structure can be designed before choosing a concrete component.
- **Auditable bindings**: each slot can keep multiple plans; final assembly uses only the latest saved, renderable plan and never falls back to an older plan.
- **Independent responsive editing**: desktop, tablet, and mobile positions are stored separately while component bindings remain shared.
- **Traceable provenance**: external assets retain source URLs, revisions, integrity data, and license status.
- **Local first**: exploration, editing, backup, and export work without an account; accounts, SQLite, and read-only sharing are optional services.

## Core workflow

<table>
  <thead>
    <tr>
      <th>Stage</th>
      <th>What you do</th>
      <th>Output</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td><strong>01 · Discover</strong></td>
      <td>Search, filter, and paginate through component and motion assets while checking provenance and licensing.</td>
      <td>Candidate assets</td>
    </tr>
    <tr>
      <td><strong>02 · Configure</strong></td>
      <td>Preview supported components through real adapters, then configure and lock reusable props.</td>
      <td>Component / motion assets</td>
    </tr>
    <tr>
      <td><strong>03 · Compose</strong></td>
      <td>Create multiple pages, build semantic slots, and edit each of the three responsive breakpoints.</td>
      <td>Responsive semantic layout</td>
    </tr>
    <tr>
      <td><strong>04 · Bind</strong></td>
      <td>Explicitly bind saved assets to slots and keep multiple compatible plans when needed.</td>
      <td>Validated assembly plan</td>
    </tr>
    <tr>
      <td><strong>05 · Preview</strong></td>
      <td>Render real components only during final assembly; missing renderable bindings remain explanatory placeholders.</td>
      <td>Reviewable page preview</td>
    </tr>
    <tr>
      <td><strong>06 · Export</strong></td>
      <td>Export a workbench backup, asset records, layout data, and a runnable React assembly project.</td>
      <td>Continueable delivery package</td>
    </tr>
  </tbody>
</table>

## Highlights

- **Asset catalogue**: Search, filter, favorite, and paginate through components and motion assets.
- **Real previews**: Render supported entries through local adapters and explain why an unsupported entry cannot be previewed.
- **Nine editable examples**: Start from curated compositions that demonstrate the workflow and responsive behavior.
- **Import and export**: Move JSON/ZIP workbench projects between machines; exported records retain layouts, assemblies, install plans, provenance, and licensing data.
- **Reliable drafts**: Keep drafts in the browser by default; if persistence fails, the current session stays editable and exposes a complete backup path.
- **On-demand loading**: Load the project dashboard, full editor, registry, responsive canvas, import flow, and account panel at the point of use.
- **History safeguards**: Undo, redo, and restore share a checksummed journal replay path; at 50,000 entries, new edits pause until undo frees capacity instead of silently dropping history.
- **Optional services**: Development can use the local Git history helper; account, SQLite sync, and read-only sharing remain optional to the local-first workflow.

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

More breakpoints and workflow previews:

- [Component gallery on tablet](docs/workbench-gallery/components-tablet.png) · [Component gallery on phone](docs/workbench-gallery/components-phone.png)
- [Nine examples on tablet](docs/workbench-gallery/examples-nine-tablet.png) · [Nine examples on phone](docs/workbench-gallery/examples-nine-phone.png) · [Nine examples at 320px](docs/workbench-gallery/examples-nine-320.png)
- [Project setup](docs/workbench-gallery/project-setup.png) · [Semantic canvas on phone](docs/workbench-gallery/project-canvas-phone.png) · [Read-only share on phone](docs/workbench-gallery/shared-preview-phone.png)

## Two intentionally separate surfaces

The repository keeps two explicit frontend entry points so the asset catalogue and the product workbench remain separate:

| Surface                               | Entry and commands                                         | Purpose                                                                                                     |
| ------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **Front-Series standalone workbench** | `workspace.html` · `npm run build:workspace` · `npm start` | The product experience: projects, assets, responsive canvas, assembly, import/export, and optional services |
| **Full catalogue and tools site**     | `index.html` · `npm run dev` / `npm run build`             | Component documentation, tools, and the public registry used for provenance and adapter development         |

If you want to use Front-Series directly, start with the standalone workbench commands. The full catalogue is a companion development surface in the same repository; it does not make Front-Series a fork or an upstream-bound branch.

## Quick start

### Requirements

- Node.js **22.21.0 or newer**
- npm
- A modern JavaScript-capable browser
- Chrome or Chromium for browser acceptance checks

### Run the standalone workbench

This is the closest path to the real user experience: build the dedicated workbench bundle, then start the local service.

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

> `npm start` does not build the workbench automatically. Run `npm run build:workspace` before the first start and after source changes.

### Development mode (Vite hot reload)

Use this while iterating on UI, state models, or asset adapters:

```bash
npm run dev
```

Open the Vite URL printed in the terminal and append `/asset-wizard`. Development mode also starts the local registry watcher.

### LAN preview

On a trusted private Wi-Fi network, build first and then enable LAN listening:

```bash
npm run build:workspace
npm run start:lan
```

LAN mode uses plain HTTP and is intended only for trusted networks. For phone sharing, configure `WORKSPACE_SHARE_ORIGIN` for your deployment. Public deployments must use an HTTPS reverse proxy and set `WORKSPACE_COOKIE_SECURE=true` and `WORKSPACE_TRUST_PROXY=true` correctly.

### First-session checklist

1. Open **Asset Wizard** and create a project or choose a built-in example.
2. Search component and motion candidates, then inspect real previews and provenance.
3. Save reusable assets before entering the page stage and creating semantic layouts.
4. Adjust desktop, tablet, and mobile positions independently, then explicitly bind an implementation from the context menu.
5. Open final assembly preview and export a JSON/ZIP backup or a React project.

## What gets exported?

Front-Series exports more than a screenshot: it produces artifacts that can be reviewed and continued by another developer.

- **Workbench JSON / ZIP**: project state, pages, breakpoint layouts, asset libraries, binding plans, and version information.
- **Component / animation libraries**: public source URLs, implementation variants, props, dependencies, and license metadata.
- **Layout library**: semantic layout and breakpoint rules separated from concrete implementations.
- **Assembly plan**: explicit slot-to-component and slot-to-motion mappings with compatibility information.
- **Runnable React app**: an independent Vite + React project and install plan for continued development.
- **AI brief / prompts / asset records**: context for handoff, review, and later automation.

External assets are primarily referenced through official registry links, so installing and running an exported application may require network access. Always follow the item-level license metadata for use and redistribution.

## Workbench architecture

```text
React Router
    └── /asset-wizard (lazy route)
        └── Workbench dashboard (lightweight project list)
            ├── Open/create project → WorkbenchEditor (loaded on demand)
            │   ├── model + registry + asset configuration
            │   ├── Page layout → responsive Canvas (loaded at the layout stage)
            │   └── Validate bindings → final assembly preview → React project export
            ├── Import project → import/recovery module (loaded on click)
            └── Account entry → account panel (loaded on click) → optional SQLite sync and read-only sharing
```

The dashboard does not preload the full asset registry, editor, or Canvas. Browser E2E tests guard those initial-request boundaries. Heavy WebGL/Canvas implementations load only when the relevant asset actually enters preview or an exported page.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the complete data flow, module boundaries, and service boundaries.

## Quality and verification

Useful local checks:

```bash
# Code and documentation
npm run lint
npm run format:check
npm run docs:check
npm run audit:security

# Workbench and optional services
npm run test:workbench
npm run test:local-git-service
npm run test:workspace-service

# Builds
npm run build:workspace
npm run build
```

The workbench reducer also has deterministic seeded lifecycle differential tests for asset deletion and ID reuse, page duplication, slots, breakpoint layouts, and multi-plan replay. Each history is built with the ordinary reducer and its final state is checked against indexed replay, guarding history semantics during performance changes.

When Chrome/Chromium is available, you can also run:

```bash
npm run test:workbench:e2e
npm run test:workbench:account
npm run test:router:e2e
npm run test:workbench:preview -- dist-workspace
npm run test:site:production:e2e -- dist
```

GitHub Actions runs dependency auditing, documentation and formatting checks, repository linting, service and workbench tests, the standalone workbench build, the full site build, and browser acceptance. Set `WORKBENCH_CHROME` to point the browser checks at a local Chrome or Chromium binary.

## Repository layout

```text
src/tools/asset-wizard/   Workbench UI, catalogue, state, canvas, import/export
workspace-service/        Optional account, SQLite sync, and read-only sharing API
local-git-service/        Local project history service for development
scripts/                  Registry, build, media, and acceptance tooling
docs/workbench-gallery/   Screenshots used in the README
public/r/                 Generated component registry entries
```

## Data, security, and deployment boundaries

- Local drafts are stored in the current browser by default.
- When accounts and sharing are enabled, user data is stored in SQLite on the machine running the service. The default path is `~/.front-series/workspace.sqlite`.
- LAN sharing is intended for trusted networks; do not share sensitive projects over public or untrusted Wi-Fi.
- Import and save operations are explicitly bounded: project JSON and ZIP packages are limited to 16 MB; expanded journals to 50,000 entries; and the combined component/animation libraries to 12,000 entries. The workbench enforces the same limit when saving while keeping existing assets editable; saved asset lists render 48 items per page. Migration reports show at most 2,000 changes.
- Journals use a checksummed compressed envelope when useful; malformed or oversized files are rejected before replay. At 50,000 journal entries, new edits pause until undo frees capacity instead of silently dropping history.
- For public deployment, use an HTTPS reverse proxy and forward traffic only to the loopback-bound workspace service.
- Report vulnerabilities privately through the [Security Advisory](https://github.com/Asunainlove/Front-Series/security/advisories/new) flow.

## Project status and roadmap

Front-Series currently focuses on local-first asset discovery, responsive page composition, and runnable project export. Planned directions include:

- Expanding the set of components and motion assets with direct local previews.
- Improving cross-project asset reuse, versioning, and migration.
- Adding richer team collaboration, comments, and review workflows.
- Providing more export targets and deployment templates.

## Attribution and licensing

- The Front-Series product name, brand, workbench workflow, and new project code are maintained independently in this repository.
- Some components and motion assets are adapted from public React Bits works, with source, revision, and license metadata retained in the workbench records.
- `LICENSE.md` retains the upstream React Bits MIT + Commons Clause license text; it does not mean every third-party asset in this repository uses the same terms.
- Check the relevant file, registry entry, and upstream license before using or redistributing a specific asset.

## Contributing

Issues, reproducible bug reports, feature proposals, and code contributions are welcome. Before contributing, read:

- [Contributing guide](CONTRIBUTING.md)
- [中文贡献指南](CONTRIBUTING.zh-CN.md)
- [Code of Conduct](CODE_OF_CONDUCT.md)
- [Security policy](SECURITY.md)

If Front-Series is useful to your frontend work, consider starring the repository or sharing a composition you built with it.
