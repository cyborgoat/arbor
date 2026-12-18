# Arbor

Arbor is a local-first desktop workspace for self-directed learners. Start with a question, map the concepts you need to understand, and keep your answers, notes, and reference files together on your device.

## Requirements

For development, use Node.js 24 or 26, pnpm 12.22.0, and Rust 1.96 or later. Install the native build tools for your platform. [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)

## Installation

Clone the repository, then install dependencies and start the native app from the repository root.

```sh
git clone https://github.com/cyborgoat/arbor.git
cd arbor
pnpm install --frozen-lockfile
pnpm dev
```

## Start a project

1. On **Recent projects**, choose **New project**. Enter a question such as *How do forests recover after a fire?* and choose **Create manually** to work offline.
2. In **Explorer**, right-click the topic folder or select its **…** menu. Choose **New Markdown**, name the note, and start writing. Arbor saves edits automatically.
3. Select the project name at the top of Explorer to return to the graph. Open the topic node to review the question and choose **Manage files** to see the note.
4. Relaunch Arbor and reopen the project from the grid. Search by title or learning goal, or filter by **Pinned** or **In setup**.

## Work with the graph and files

Each project opens on its graph. Explorer groups files by question, with the project topic first. Opening a file replaces the graph in the main workspace. Returning to the graph restores the view you were using.

- Right-click the project name or empty Explorer space to create a note, add a file, open the graph, expand or collapse all folders, or open the configured sync folder. Choose a question folder when prompted. On a keyboard, focus any row and press **Shift+F10** to open its menu.
- Right-click a question folder to create Markdown, add a file, open the question, or manage its files. **Add File** accepts text, Markdown, images, and PDFs up to 10 MiB each. Preview text and images in Arbor or save a copy of any attachment.
- Right-click a file to open it, jump to its question, save a copy, copy its name, or remove it from the node. For Markdown and text files, **Edit or rename** (**F2**) opens the editor with the title selected.
- Drag a file onto another question folder, or choose **Move to…** from the file menu and search for a destination. The new folder opens automatically. Arbor numbers duplicate names and leaves the original in place if the destination already has identical content or a study guide would replace another guide.
- Hover over a two-line folder label to read the full question. Drag the right edge of Explorer to resize it or double-click to reset its width. Press **⌘B** or **Ctrl+B** outside the editor to toggle Explorer.
- Use **↑** and **↓** to move between rows and **←** and **→** to collapse and expand folders. The chevron beside the project name toggles the whole tree.
- Open a graph node to see the question, learning goal, mastery, and assessment history in a dialog. **Manage files** also lets you generate a Markdown study guide. Reading it leaves mastery unchanged.

## Learning and project management

- Build and edit a graph offline with prerequisite and related links. Use **Find nodes**, filter by depth and branch direction, or arrange the graph around a question. Graph cards express mastery through card color, with a highlighted **Topic** badge on the project root and a manual-mastery indicator when overridden.
- Use **Create with AI** to generate starter questions, edit or remove suggestions, answer each one or choose **I don’t know**, then **Initialize project**. Initialization finishes setup, shows per-question assessment progress, then an onboarding summary of starter mastery before you enter the learning map. Resume unfinished setup from **Recent projects**, go back from review to regenerate, or continue manually.
- From **Recent projects**, open a project’s actions menu and choose **Export bundle** to save its graph, learning history, and attachments in a single `.arbor` file. Choose **Import project** to open a bundle offline. If the project already exists, keep both copies or replace the existing project. [Project bundle format](specs/adr/0008-project-bundles.md)
- Review AI-suggested prerequisites before adding them to an existing graph. **Assess answer** opens a dialog to type or attach a text answer. Arbor records the proposed mastery level automatically and keeps answer snapshots in history. A node defaults to its highest assessed mastery level, and you can manually adjust mastery (or reset back to the highest assessed level) from the node dialog. Deleting an assessment falls back to the highest remaining record. Editing the current answer marks older assessments stale without erasing history.

## Browse project files outside Arbor

In **Settings → Workspace → Project files**, choose a private folder for all projects. **Open folder** reveals it in your file manager. Anyone with access to that folder can read the copies, including cloud services that sync the folder.

Each project has a directory with one subfolder per question. Short IDs distinguish similar names. These folders contain attachments, study guides, and any existing node notes.

- Edit an existing `.md` or `.markdown` file in any editor. Save it as nonempty UTF-8 text up to 10 MiB. Arbor checks for changes about every ten seconds while running, on launch, and when you choose **Sync now**. Click **Done** in Arbor to finish an active edit before importing changes for that node.
- If both versions changed, Arbor writes its version to the original path and saves the outside version beside it as **External edit**. Compare the two files to merge changes. Plain text, images, and PDFs are exported only.
- Create, rename, and remove files in Arbor. New files dropped into the folder are ignored, and missing copies are recreated. Old copies can remain after a move, rename, deletion, folder change, or disconnect.
- Use **Export bundle** to back up the graph, answers, and history along with the files. [Project folder design](specs/adr/0011-project-folder.md)

## Configuration

Manual projects, graph editing, notes, and attachments work offline. Arbor keeps them in `arbor.sqlite3` in the operating system’s application data directory.

For AI features, open **Settings** and enter the URL and model ID of an OpenAI-compatible Chat Completions provider. You can enter a base URL such as `http://localhost:11434/v1` or the full URL ending in `/chat/completions`. Use HTTPS across untrusted networks because HTTP sends prompts and API keys without encryption.

Add an API key if required, then choose **Save settings** and **Test connection**. Arbor stores keys in macOS Keychain or Windows Credential Manager. If you change the endpoint, re-enter or remove the saved key.

Question generation sends the selected question and the project goal, when provided, to that endpoint. Assessment sends the question and the answer from the assess dialog. Attachments stay on the device. [Provider gateway decision](specs/adr/0002-native-provider-gateway.md)

## Development

From the repository root, build a native debug executable with the frontend embedded. The executable runs without a development server.

```sh
pnpm desktop build --debug --no-bundle
```

The macOS CI job checks frontend lint, types, tests and build, plus Rust formatting, Clippy, tests and IPC declarations. The Windows job tests Credential Manager and authenticated HTTP requests. Provider tests use local fixtures and require no API credentials. [Development commands](AGENTS.md) · [CI workflow](.github/workflows/checks.yml)

## Build installers

In GitHub, choose **Actions → Build installers → Run workflow** and select a branch. Pushing a tag matching `v*` also starts the [installer workflow](.github/workflows/installers.yml). Download and extract the desired archive from **Artifacts** on the completed run.

| Artifact | Installer |
| --- | --- |
| `Arbor-macOS-universal` | `.dmg` for Apple silicon and Intel Macs |
| `Arbor-Windows-x64` | NSIS `-setup.exe` for 64-bit Intel and AMD Windows PCs |

These are test builds. The macOS app uses an ad hoc signature without notarization, and the Windows installer is unsigned. The workflow does not publish a GitHub release.

## Contributing

Use the project brief for scope and acceptance criteria, and run the checks in the contributor guide before submitting a change. Record material architecture decisions alongside the existing ADRs. [Project brief](arbor-project-brief.md) · [Contributor guide](AGENTS.md) · [Architecture decisions](specs/adr)

## License

Copyright © 2026 Junxiao Guo. [MIT License](LICENSE)
