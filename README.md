# Arbor

Arbor is a local-first desktop workspace for learning through questions. The first milestone lets you start a project from a topic or question, set an optional learning goal, and reopen the project and its root node from **Recent projects**. SQLite stores projects in the local application data directory.

## Run locally

Use Node.js 24 or 26, pnpm 12.22.0, and Rust 1.96 or later. On macOS, install the Xcode command-line tools. See the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for platform setup.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

To build a native debug executable with the frontend embedded, run `pnpm desktop build --debug --no-bundle`. It starts without a development server. Project operations run locally in either build. Distribution packaging is deferred.

## Verification

Verified on macOS by creating a project in the native app, quitting, and reopening it from **Recent projects** with its saved goal and root node. Frontend lint, type checking, and build passed. Rust formatting and Clippy passed, with three frontend and three Rust tests passing.

See [AGENTS.md](AGENTS.md) for the frontend, Rust, and IPC contract checks. The [macOS CI workflow](.github/workflows/checks.yml) runs those checks without API credentials.

See the [project brief](arbor-project-brief.md) and [architecture decision](specs/adr/0001-desktop-and-local-storage.md). The next milestone adds the graph canvas, manual nodes and links, cycle validation, and autosaved notes.
