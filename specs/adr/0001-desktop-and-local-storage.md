# 0001. Native host and local storage

**Status** Accepted

Use one pnpm workspace app with Tauri 2, Vite, React, TypeScript, and Tailwind CSS v4. TanStack Router handles the library and project routes, Query caches native reads, and Form manages the composer. Bundle fonts with the app so it can render offline. Validate the scaffold on macOS first. Keep distribution packaging for the release milestone.

The Rust host opens a bundled SQLite database through rusqlite in the OS application data directory. Migrations run in a transaction with foreign keys enabled. Project creation saves the initial node and its membership atomically. The membership table owns canvas coordinates so later projects can share a node and lay it out independently. SQLite provides the storage and transaction model needed for the graph. Search and FTS indexes can arrive with the features that use them.

The main webview has explicit permissions for native commands, starting with the three original project commands. Rust serializes their results. Contract tests generate TypeScript from Rust DTOs and compare it to the checked-in declarations. This keeps contract changes visible in review and catches drift without adding code generation to frontend startup. See the [IPC regeneration command](../../AGENTS.md#checks).

[Tauri frontend setup](https://v2.tauri.app/start/frontend/vite/) · [Tauri command capabilities](https://v2.tauri.app/security/capabilities/) · [rusqlite](https://docs.rs/rusqlite/0.43.0/rusqlite/) · [ts-rs](https://docs.rs/ts-rs/12.0.1/ts_rs/)
