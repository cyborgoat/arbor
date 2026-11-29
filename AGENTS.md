# Working on Arbor

Use [the project brief](arbor-project-brief.md) for scope and acceptance criteria. Milestone 1 established the offline project library. Milestone 2 covers the graph workspace. Record material architecture decisions in [specs/adr](specs/adr).

## Conventions

- Keep React routes in `apps/desktop/src/routes`, feature logic under `src/features`, and shadcn/ui primitives under `src/components/ui`. Use typed navigation and TanStack Query for IPC reads and cache invalidation. Local queries and mutations must run when the network is unavailable.
- Keep Tauri commands thin. Validate input and enforce invariants in Rust, and use parameterized SQL. Rust owns persistence, file access, and future provider secrets. Scope command permissions to the windows that need them.
- Keep project membership and layout separate from canonical nodes. Create the project, root node, and membership in one transaction. A project deletion must preserve any nodes shared by other projects. Prerequisite edges must remain acyclic when graph editing is added.
- Add forward-only SQL migrations under `apps/desktop/src-tauri/migrations` and register them in order. Enable foreign keys on every connection. Use UUIDs and UTC timestamps.
- Rust IPC DTOs are the source for generated TypeScript types. Update `project-ipc.ts` when command signatures change. Regenerate and commit the declarations after changing a DTO.
- Keep user data on-device by default. When AI workflows are added, use mock providers in automated tests, and require explicit acceptance for staged graph or mastery changes.

## Checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
cargo fmt --manifest-path apps/desktop/src-tauri/Cargo.toml --check
cargo clippy --manifest-path apps/desktop/src-tauri/Cargo.toml --locked --all-targets -- -D warnings
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --locked
```

Regenerate the IPC declarations from the repository root.

```sh
ARBOR_UPDATE_CONTRACTS=1 cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml --locked ipc_contracts_match
```

For changes to the project flow, launch `pnpm dev` and check that a project appears under **Recent projects** and reopens after a restart.
