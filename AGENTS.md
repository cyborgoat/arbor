# Working on Arbor

Use the [project brief](arbor-project-brief.md) for scope and acceptance criteria and the [README](README.md) for setup and current features. Record material architecture decisions in [specs/adr](specs/adr).

## Conventions

- Keep React routes in `apps/desktop/src/routes`, feature logic in `apps/desktop/src/features`, and shadcn/ui primitives in `apps/desktop/src/components/ui`. Use typed navigation and TanStack Query for IPC reads and cache invalidation. Local queries and mutations must run when the network is unavailable.
- Keep Tauri commands thin. Validate input and enforce invariants in Rust, and use parameterized SQL. Rust owns persistence, file access, and provider credentials. Scope command permissions to the windows that need them.
- Keep project membership, graph center, and layout separate from canonical nodes. Create the project, root node, and membership in one transaction. Deletion must preserve nodes shared by other projects. Prerequisite edges must remain acyclic.
- Add forward-only SQL migrations under `apps/desktop/src-tauri/migrations` and register them in order. Enable foreign keys on every connection. Use UUIDs and UTC timestamps.
- Rust IPC DTOs are the source for generated TypeScript types. Update the corresponding `*-ipc.ts` client when a command signature changes. Regenerate and commit the `*.gen.ts` declarations after changing a DTO.
- Keep user data on-device by default. Use mock providers in automated tests. Require explicit acceptance for staged graph proposals. Answer assessments auto-record the proposed mastery level; nodes default to their highest assessed level, support manual mastery overrides (cleared when reset or matched to the assessed level), and allow deleting assessment history later.

## Checks

Run the applicable checks from the repository root. Rust provider fixtures use a loopback HTTP server.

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
