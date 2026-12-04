<div align="center">
  <img src="src/assets/front-series-mark.svg" width="64" height="64" alt="Front-Series mark" />
  <h1>Front-Series</h1>
  <p><strong>Compose responsive pages in the browser. Hand off a React project that runs on its own.</strong></p>
  <p>Front-Series is a local-first design workbench. Desktop, tablet, and phone share components and motion, but keep separate layouts. Edit and export without an account.</p>
  <p><a href="#quick-start">Run locally</a> · <a href="#try-an-example">Try an example</a> · <a href="#exports-and-handoff">Explore the exports</a> · <a href="ARCHITECTURE.md#english">Architecture</a> · <a href="README.md">简体中文</a></p>
  <p><a href="https://github.com/Asunainlove/Front-Series/actions/workflows/ci.yml"><img src="https://github.com/Asunainlove/Front-Series/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status for main" /></a></p>
</div>

<p align="center"><a href="docs/workbench-gallery/examples-nine-desktop.png"><img src="docs/workbench-gallery/front-series-workbench.webp" width="900" alt="The Front-Series example gallery with an interaction console, a storefront, and a reading list that open as editable projects" /></a></p>

**9 [editable examples](src/tools/asset-wizard/exampleCatalog.js)** · **219 [public catalogue entries](src/tools/asset-wizard/registryLock.generated.js)** · **129 [local preview entry points](src/tools/asset-wizard/previewEntries.generated.js)**. A catalogue entry is not a promise of a live preview: entries without a local adapter show installation details and limitations instead.

## Quick start

Use **Node.js 22.21.0 or newer**, npm, and a modern browser. The initial dependency install needs a network connection.

```bash
git clone https://github.com/Asunainlove/Front-Series.git
cd Front-Series
npm ci
npm run dev
```

Open the **Local** URL printed in your terminal. The project dashboard (`我的项目`) and example gallery (`装配示例`) confirm the React frontend is running. No API keys, cloud services, or separate asset checkout are required.

For a **production build**, run `npm run build:workspace`, then `npm start` in the same directory. The default URL is `http://127.0.0.1:8787/asset-wizard`; rebuild after source changes. The workbench runs over HTTP. The exported `assembly.html`, described below, is the file you can open directly.

## Try an example

1. From the dashboard, open **序列 · 交互控制台** (Interaction Console). You get your own draft; the built-in example stays unchanged.
2. Switch to **触控偏好** (Touch Preferences) and try the switches. In the layout stage, move one slot on the phone canvas, then switch back to desktop. The component binding is shared, but its position is not.
3. Return to the final stage and export the static HTML. Open it outside the workbench. For the interactive version, export the ZIP and run the React app inside.

| What you do                                             | What the project keeps                                                                                                                  |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Compare components and motion, configure them, and save | The variant, props, revision, and source. Saving an asset does not insert it into a page.                                               |
| Lay out headings, forms, and controls on each page      | Separate desktop, tablet, and phone coordinates for each slot.                                                                          |
| Bind one component and ordered motion layers to a slot  | Named plans. The canvas checks only the most recently saved plan: if any layer cannot preview, it explains why instead of falling back. |
| Close, reopen, or hand off a project                    | A replayable edit history. Undo, recovery, and export work without an account.                                                          |

[Component gallery](docs/workbench-gallery/component-gallery-overview.webp) · [Desktop assembly](docs/workbench-gallery/controls-preferences-desktop.png) · [Phone canvas](docs/workbench-gallery/project-canvas-phone.png) · [Read-only mobile preview](docs/workbench-gallery/shared-preview-phone.png)

## Exports and handoff

| Recipient         | Artifact        | How to use it                                                                                                                                         |
| ----------------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Another editor    | `project.json`  | Import as an independent draft and continue editing. Includes edit history; do not treat it as a public preview.                                      |
| A reviewer        | `assembly.html` | Open the static snapshot directly in a browser. Layout responds to viewport width; forms do not submit and external assets show installation details. |
| An implementer    | `AI-BRIEF.md`   | Review the current binding or placeholder reason per slot, plus the independent asset and installation list.                                          |
| A React developer | `workbench.zip` | Contains the project JSON, asset and layout manifests, provenance, licenses, and a standalone `app/` source tree.                                     |

From the extracted `app` directory:

```bash
npm install
npm run assets
npm run dev
```

The exported app requires Node.js 22.12.0 or newer. It installs the selected upstream assets and runs without the workbench service. The standalone HTML snapshot does not execute those assets; use the React app when reviewing interactions.

## Architecture and verification

- **Loading**: the dashboard does not fetch the full editor. The candidate UI loads at the asset stage and the canvas at the layout stage. Exporting a JSON backup does not depend on either module.
- **Build output**: the standalone build includes the workbench previews, covers, and sample images, not the companion tools site or full registry. The measured output is about 7.4 MB across all uncompressed files; this is not the initial page transfer size.
- **Draft recovery**: the fast snapshot and the project archive share a save revision. Either can reopen a project from the dashboard. When older copies disagree and cannot be ordered, you choose which copy to open. If both writes fail, keep the tab open and download the complete JSON with history; this works offline. Keep a separate backup before clearing browser data.
- **Services**: accounts, SQLite sync, and read-only sharing are optional. SQLite defaults to `~/.front-series/workspace.sqlite`. Use `npm run start:lan` for a built workbench on a trusted LAN; plain HTTP is not suitable for sensitive data.

| Check                                                                    | Command                                                                            |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| Workbench model, journal replay, examples, and ZIP round-trips           | `npm run test:workbench`                                                           |
| Local Git history, SQLite service, and read-only sharing                 | `npm run test:local-git-service` and `npm run test:workspace-service`              |
| Production UI, responsive canvas, offline backups, and download replay   | `npm run build:workspace`, then `npm run test:workbench:preview -- dist-workspace` |
| Authored content and search navigation in a React app built from its ZIP | `npm run test:workbench:export`                                                    |
| Code and documentation                                                   | `npm run lint`, `npm run format:check`, and `npm run docs:check`                   |

Browser checks require Chrome or Chromium; set `WORKBENCH_CHROME` to select an executable. See the [CI workflow](.github/workflows/ci.yml) for the full check list and the [architecture guide](ARCHITECTURE.md#english) for module and service boundaries.

`npm run bench:workbench:export` times React source, static HTML, and brief generation for 1,000 slots reusing one saved asset. Each figure is the median of seven runs; install, build, and disk I/O are excluded.

## Attribution and licensing

Front-Series is independently maintained. It is not an official React Bits product. Some previews use public components and motion from [React Bits](https://github.com/DavidHDev/react-bits); entries retain the upstream revision, integrity fingerprint, and license details. The repository also retains a companion catalogue and tools site for adapter development (`npm run dev:catalog`), separate from the default workbench.

Upstream files retain their [original license and copyright notice](LICENSE.md). They are not an unrestricted MIT asset pack. Independent Git history does not change those terms; consult the applicable license before redistributing components, tools, or sounds, or hosting the upstream tools as a service. Exported workbench packages include `LICENSES.md` and an asset inventory.

[Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [Support](SUPPORT.md) · [Private security reporting](SECURITY.md)
