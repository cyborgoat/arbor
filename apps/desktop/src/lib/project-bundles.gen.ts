// Generated from Rust IPC types. See AGENTS.md.

import type { Project } from "./projects.gen";

export type BundleError = "notFound" | "invalidBundle" | "unsupportedVersion" | "tooLarge" | "read" | "write" | "storage" | "busy" | "importExpired" | "projectChanged";

export type BundleImportResult = { "status": "imported", project: Project, } | { "status": "conflict", token: string, existingTitle: string, };

export type BundleImportChoice = "keepBoth" | "replace" | "cancel";
