# Arbor

Arbor is a local-first desktop workspace for learning through questions. Create projects with a learning goal, build a knowledge graph by adding nodes and linking them, and capture your understanding with autosaved notes. The graph workspace supports manual node and edge creation, prerequisite cycle detection, pan/zoom/layout controls, and keyboard-accessible navigation. SQLite stores all data in the local application data directory.

## Run locally

Use Node.js 24 or 26, pnpm 12.22.0, and Rust 1.96 or later. On macOS, install the Xcode command-line tools. See the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for platform setup.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

To build a native debug executable with the frontend embedded, run `pnpm desktop build --debug --no-bundle`. It starts without a development server. Project operations run locally in either build. Distribution packaging is deferred.

## Verification

**Milestone 2 (Graph Workspace)**: Verified by creating a project, adding nodes via toolbar, linking them with prerequisite and related edges, confirming cycle rejection for prerequisites, editing node notes with autosave, using the keyboard-accessible node list, and verifying all graph data persists after restart. All checks pass: frontend lint, typecheck, 4 tests; Rust formatting, Clippy, 9 tests including cycle detection and persistence tests.

See [AGENTS.md](AGENTS.md) for the frontend, Rust, and IPC contract checks. The [macOS CI workflow](.github/workflows/checks.yml) runs those checks without API credentials.

See the [project brief](arbor-project-brief.md) and [architecture decision](specs/adr/0001-desktop-and-local-storage.md).
