# Arbor

Arbor is a local-first desktop workspace for self-directed learners. Start with a question, map the concepts you need to understand, and keep your answers, notes, and reference files together on your device.

## Requirements

Arbor is in active development and CI runs on macOS. Use Node.js 24 or 26, pnpm 12.22.0, and Rust 1.96 or later. Install the Xcode command-line tools for macOS. [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/#macos)

## Installation

Clone the repository, then install dependencies and start the native app from the repository root.

```sh
git clone https://github.com/cyborgoat/arbor.git
cd arbor
pnpm install --frozen-lockfile
pnpm dev
```

## Usage

On the home screen, enter **How do forests recover after a fire?** under **Topic or question** and choose **Create manually**. Arbor opens a graph with your topic as its first node. Open the topic node, choose **Assess answer**, write an explanation (or attach a text or Markdown file), and start the assessment. Mastery is recorded automatically when the assessment finishes.

> Surviving plants resprout and new seedlings establish where light reaches the ground.

Quit and relaunch Arbor. Open the project from **Recent projects** and open the topic again to see the assessment in progress history.

## Features

- Build and edit a graph offline with prerequisite and related links. Use **Find nodes**, filter by depth and branch direction, or arrange the graph around a question. Graph cards express mastery through card color, with a highlighted **Topic** badge on the project root and a manual-mastery indicator when overridden.
- Open a node in a side drawer for the project learning goal, mastery selector, assessment history, related files, and notes. Attach text, Markdown, images, and PDFs up to 10 MiB each. Preview text and images in Arbor or save a local copy of any attachment.
- Use **Create with AI** to generate starter questions, edit or remove suggestions, answer each one or choose **I don’t know**, then **Initialize project**. Initialization finishes setup, shows per-question assessment progress, then an onboarding summary of starter mastery before you enter the learning map. Resume unfinished setup from **Recent projects**, go back from review to regenerate, or continue manually. Optional AI study guides are Markdown materials on each question; mastery still comes only from your answers.
- From **Projects**, open a project’s actions menu and choose **Export bundle** to save its graph, learning history, and attachments in a single `.arbor` file. Choose **Import project** to open a bundle offline. If the project already exists, keep both copies or replace the existing project. [Project bundle format](specs/adr/0008-project-bundles.md)
- Review AI-suggested prerequisites before adding them to an existing graph. **Assess answer** opens a dialog to type or attach a text answer; Arbor records the proposed mastery level automatically and keeps answer snapshots in history. A node defaults to its highest assessed mastery level, and you can manually adjust mastery (or reset back to the highest assessed level) from the node drawer. Deleting an assessment falls back to the highest remaining record. Editing the current answer marks older assessments stale without erasing history.

## Configuration

Manual projects, graph editing, notes, and attachments work offline. Arbor keeps them in `arbor.sqlite3` in the operating system’s application data directory.

For AI features, open **Settings**, enter the base URL and model ID of an OpenAI-compatible Chat Completions provider, then choose **Save settings** and **Test connection**. Add an API key if your provider requires one. On macOS, Arbor stores the key in Keychain. Question generation sends the selected question and the project goal, when provided, to that endpoint. Assessment sends the question and the answer from the assess dialog. Attachments stay on the device. [Provider gateway decision](specs/adr/0002-native-provider-gateway.md)

## Development

From the repository root, build a native debug executable with the frontend embedded. The executable runs without a development server. Distribution packaging is planned for a later milestone.

```sh
pnpm desktop build --debug --no-bundle
```

The macOS CI workflow checks frontend lint, types, tests and build, plus Rust formatting, Clippy, tests and IPC declarations. Provider tests use local fixtures and require no API credentials. [Development commands](AGENTS.md) · [CI workflow](.github/workflows/checks.yml)

## Contributing

Use the project brief for scope and acceptance criteria, and run the checks in the contributor guide before submitting a change. Record material architecture decisions alongside the existing ADRs. [Project brief](arbor-project-brief.md) · [Contributor guide](AGENTS.md) · [Architecture decisions](specs/adr)

## License

Copyright © 2026 Junxiao Guo. [MIT License](LICENSE)
