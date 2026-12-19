# Arbor

Arbor is a local-first desktop workspace for self-directed learners. Start with a question, map the concepts you need to understand, and keep your answers, notes, and reference files together on your device.

## Download

Get the [latest release](https://github.com/cyborgoat/arbor/releases/latest). On Windows x64, run the setup EXE. The Windows installer is unsigned.

### Install on macOS

1. Open the universal DMG and drag **Arbor** to **Applications**.
2. Open **Arbor** from your **Applications** folder.
3. If macOS says it can’t verify Arbor, dismiss the alert. Only if you trust the download, open **System Settings → Privacy & Security**, scroll down to Arbor, click **Open Anyway**, and confirm.

Arbor is ad hoc signed and hasn’t been notarized by Apple. If macOS reports damage or malware, stop and review [Apple’s safety guidance](https://support.apple.com/en-us/102445).

## Development requirements

For development, use Node.js 24 or 26, pnpm 12.22.0, and Rust 1.96 or later. Install the native build tools for your platform. [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)

## Run from source

Clone the repository, then install dependencies and start the native app from the repository root.

```sh
git clone https://github.com/cyborgoat/arbor.git
cd arbor
pnpm install --frozen-lockfile
pnpm dev
```

## Start a project

1. On **Recent projects**, choose **New project**. Enter a question such as *How do forests recover after a fire?* and choose **Create manually** to work offline.
2. In **Materials**, choose **+ → New Markdown** and select the topic. Name the note and start writing. Arbor saves edits automatically.
3. Select the project name above Materials to return to the graph. Open the topic to review the question. To see just its files, right-click the node and choose **Manage files**.
4. Relaunch Arbor and reopen the project from **Recent projects**. Search by title or learning goal, or filter by **Pinned** or **In setup**.

## Work with the graph and files

Each completed project opens on its graph. Select the file icon on a node to open its Markdown note or study guide. If the icon shows a count, select it to choose a file by name.

The **Materials** sidebar lists files across the project, newest first. Select a file row to open it. Choose **Open question** from its menu to see the node. Each node lists its attachments under **Files**, below the assessment history. Select the project name to return to the graph with your viewport and filters intact.

- Search filenames and linked questions. Filter by file type and node, or sort by date or name. Searches and filters stay in place as you open files within a project.
- Choose **+ → New Markdown** or **Add file**. Pick a node, or filter to one first to add files to it directly. Arbor accepts text, Markdown, images, and PDFs up to 10 MiB each. Preview text and images or save a copy of any attachment.
- Right-click a file or choose **…** to open it, jump to its question, save a copy, copy its name, or remove it from the node. For Markdown and text files, **Edit or rename** (**F2**) opens the editor with the title selected.
- Choose **Move to…** from the file menu and search for a destination. Arbor numbers duplicate names and leaves the original in place if the destination already has identical content or a study guide would replace another guide.
- Use **↑** and **↓** to move between filenames and **Shift+F10** to open the menu. Drag the sidebar edge to resize it or double-click to reset its width. Press **⌘B** or **Ctrl+B** outside the editor to toggle the sidebar.
- Right-click the project name to open the configured sync folder.
- Open a Markdown file to read or edit it in the full workspace. The viewer supports tables, math, code blocks, and Mermaid diagrams.

### Study guides

Choose **Study guide** in the graph toolbar and search for a question. Select **Generate** and confirm the request, or choose **Open** to read a saved guide. You can also generate a guide from node details or **Manage files**.

Arbor runs one guide request per question. Different questions can generate in parallel. A spinner marks each active node on the graph. Choose **Progress** to see the current step or cancel the request. Notifications name the question when a guide finishes or fails. Generating or reading a guide leaves mastery unchanged.

### Generation activity

Open **Activity** in the graph toolbar to track study guides and question generation together. Each request runs in the background after confirmation. You can cancel a running request, retry a failed or cancelled one, or open a saved guide. You can generate questions for different nodes at the same time, including the project topic. Each node can run one question request per project alongside a study guide.

Close the node dialog or Activity panel and keep working. Arbor shows a notification with the question when each request finishes. If you close the main window during generation, choose **Keep running** to minimize Arbor. **Quit Arbor** stops unfinished requests and clears pending reviews.

Pending questions appear beside the source question as dimmed cards with dashed connections when prerequisites are visible. Click a card to **Accept** or **Skip** just that question. The other suggestions stay available. Only accepted questions count toward learning progress.

To review several together, choose **Review** in Activity or **Review questions** on the source node. Expand a row to see the explanation or edit the question. Choose **Accept** or **Skip** beside each suggestion, then choose **Add** to apply just the accepted questions. Exact matches start on **Skip**. Arbor tells you when accepting one will link an existing question. Closing the review keeps your choices and edits for this session. Skip every question to **Discard all**. If the graph has changed, Arbor may ask you to generate a fresh preview.

Activity keeps the last 20 finished requests per project until you quit. **Clear finished** leaves running requests, pending reviews, and saved guides intact.

## Learning and project management

- Select **Learning progress** in the sidebar for a breakdown by mastery level. Levels 3 (Applied) and 4 (Transferred) count toward progress, including manual changes. The total includes the project topic and all nodes hidden by graph filters. Use the question mark beside **Mastery** in node details to review the five levels.
- Build and edit a graph offline with prerequisite and related links. Use **Find** or filter by depth, **Prerequisites**, and **Dependents**. Adding or removing nodes or links automatically arranges the graph around its current center. Prerequisites appear to the right, with arrows pointing back to the questions they unlock. Related links are dashed. Drag cards to adjust their positions until the next structural edit, or choose **Arrange graph** to reset the layout. Each card shows a mastery level and label. The project root has a **Topic** badge.
- Open a node to generate or read a guide, **Assess answer**, or **Expand question**. On the project topic, choose **Generate questions**. The **…** menu holds **Set as graph center** and **Delete node** when available.
- Use **Create with AI** and confirm starter question generation. Edit or remove suggestions, answer each one or choose **I don’t know**, then choose **Initialize project**. Confirm the pending assessments to see progress and a summary of starter mastery. Skipped answers are recorded locally. Resume unfinished setup from **Recent projects**, go back from review to regenerate, or continue manually.
- From **Recent projects**, open a project’s actions menu and choose **Export bundle** to save its graph, learning history, and attachments in a single `.arbor` file. Choose **Import project** to open a bundle offline. If the project already exists, keep both copies or replace the existing project. [Project bundle format](specs/adr/0008-project-bundles.md)
- Review AI-suggested prerequisites before adding them to an existing graph. **Assess answer** opens a dialog to type or attach a text answer. Arbor records the proposed mastery level automatically and keeps answer snapshots in history. A node defaults to its highest assessed mastery level, and you can manually adjust mastery (or reset back to the highest assessed level) from the node dialog. Deleting an assessment falls back to the highest remaining record. Editing the current answer marks older assessments stale without erasing history.

## Browse project files outside Arbor

In **Settings → Workspace → Project files**, choose a private folder for all projects. **Open folder** reveals it in your file manager. Anyone with access to that folder can read the copies, including cloud services that sync the folder.

Each project has a readable directory name. Inside, each node has a folder named with its full UUID, so editing a question keeps the same path. These folders contain attachments, study guides, and any existing node notes.

On the next sync, Arbor moves tracked files from the previous question-named folders. Unrelated files stay in place. If a destination conflicts, Arbor leaves both files untouched and reports the path in Settings. Move the conflicting destination file somewhere safe and choose **Sync now** to retry.

- Edit an existing `.md` or `.markdown` file in any editor. Save it as nonempty UTF-8 text up to 10 MiB. Arbor checks for changes about every ten seconds while running, on launch, and when you choose **Sync now**. Click **Done** in Arbor to finish an active edit before importing changes for that node.
- If both versions changed, Arbor writes its version to the original path and saves the outside version beside it as **External edit**. Compare the two files to merge changes. Plain text, images, and PDFs are exported only.
- Create, rename, and remove files in Arbor. New files dropped into the folder are ignored, and missing copies are recreated. Old copies can remain after a move, rename, deletion, folder change, or disconnect.
- Use **Export bundle** to back up the graph, answers, and history along with the files. [Project folder design](specs/adr/0011-project-folder.md) · [Materials and folder migration](specs/adr/0013-project-materials.md)

## Configuration

Manual projects, graph editing, notes, and attachments work offline. Arbor keeps them in `arbor.sqlite3` in the operating system’s application data directory.

For AI features, open **Settings** and enter the URL and model ID of an OpenAI-compatible Chat Completions provider. You can enter a base URL such as `http://localhost:11434/v1` or the full URL ending in `/chat/completions`. Use HTTPS across untrusted networks because HTTP sends prompts and API keys without encryption.

Add an API key if required, then choose **Save profile** or **Save changes**. Select **Test connection** to check the saved profile. Arbor stores keys in macOS Keychain or Windows Credential Manager. If you change the endpoint, re-enter or remove the saved key.

For questions, guides, and assessments, **Idle timeout in seconds** controls how long Arbor waits between updates. Arbor allows at least 60 seconds for the first output and up to 10 minutes total, including retries. With **Try streaming replies** enabled, the model can keep a long request active as it writes. Connection tests use the configured timeout for the entire test.

Arbor asks for confirmation before generation, assessment, and connection tests. The prompt covers web search when enabled. Guided setup asks once for the displayed batch of pending assessments. Cancelling leaves the answers available for editing. Opening an existing guide is local.

Question and study guide generation send the selected question and the project goal, when provided, to that endpoint. Assessment sends the question and the answer text, including text imported into the answer field. Web search uses the question and, for generation, the optional learning goal. The original files stay on the device. [Provider gateway decision](specs/adr/0002-native-provider-gateway.md)

### Optional web search

Open **Settings → AI Providers → Web search**. Choose one search provider independently of your AI model. Local Ollama models work with all three. Leave search off to keep queries on your device when using a local model.

| Provider and API reference | Where to get a key | Preset API base URL |
| --- | --- | --- |
| [Tavily Search](https://docs.tavily.com/documentation/api-reference/endpoint/search) | [Tavily dashboard](https://app.tavily.com/) | `https://api.tavily.com` |
| [Brave Web Search](https://api-dashboard.search.brave.com/documentation/services/web-search) | [Brave dashboard](https://api-dashboard.search.brave.com/) · choose a plan with Web Search access and open **API Keys** | `https://api.search.brave.com` |
| [Exa Search](https://docs.exa.ai/reference/search) | [Exa dashboard](https://dashboard.exa.ai/) · search with highlights | `https://api.exa.ai` |

1. Leave the preset URL in place unless you use a trusted proxy that implements the selected API. Arbor appends the search path. Paste just the key, without an authentication prefix, and choose **Save search**.
2. Choose **Test search** and confirm. Arbor sends “transformer attention mechanisms” to the saved provider and previews up to three results. The provider may charge for requests. If authentication fails, check the key and plan.
3. To use the results, turn on **Use for AI generation** and choose **Save search** again. Arbor sends the question and any applicable learning goal to search, then includes the excerpts in the AI prompt. Search failures allow generation to continue without excerpts.

Arbor saves one search configuration. Changing the provider or base URL requires a new key or explicit removal of the saved key. **Reset form** discards unsaved edits. To stop searches and keep the key, switch off generation and save.

## Development

From the repository root, build a native debug executable with the frontend embedded. The executable runs without a development server.

```sh
pnpm desktop build --debug --no-bundle
```

The macOS CI job checks frontend lint, types, tests and build, plus Rust formatting, Clippy, tests and IPC declarations. The Windows job tests Credential Manager and authenticated HTTP requests. Provider tests use local fixtures and require no API credentials. [Development commands](AGENTS.md) · [CI workflow](.github/workflows/checks.yml)

## Build installers

The macOS installer displays its guide in Finder. To change the guide, edit [render.swift](apps/desktop/src-tauri/dmg/render.swift) and run `swift apps/desktop/src-tauri/dmg/render.swift` on macOS. Commit the regenerated `background.tiff` alongside the script. Keep the icon positions and window size aligned with [the installer configuration](apps/desktop/src-tauri/tauri.installer.conf.json).

In GitHub, choose **Actions → Build installers → Run workflow** and select a branch. Pushing a tag matching `v*` also starts the [installer workflow](.github/workflows/installers.yml). Download and extract the desired archive from **Artifacts** on the completed run.

| Artifact | Installer |
| --- | --- |
| `Arbor-macOS-universal` | `.dmg` for Apple silicon and Intel Macs |
| `Arbor-Windows-x64` | NSIS `-setup.exe` for 64-bit Intel and AMD Windows PCs |

### Publish a release

1. Set the same version in the desktop package manifest, Tauri configuration, Cargo manifest, and Arbor’s entry in the Cargo lockfile. Run the [project checks](AGENTS.md).
2. Commit the changes and push the release commit and its matching `vX.Y.Z` tag. Wait for **Checks** and **Build installers** to pass for that commit.
3. Download both installer artifacts from the tag run. Verify the versions and attach the extracted DMG and setup EXE to a GitHub Release for that tag. Include upgrade instructions and signing status in the release notes.

The tag workflow builds installer artifacts. Publishing the GitHub Release is a separate step.

## Contributing

Use the project brief for scope and acceptance criteria, and run the checks in the contributor guide before submitting a change. Record material architecture decisions alongside the existing ADRs. [Project brief](arbor-project-brief.md) · [Contributor guide](AGENTS.md) · [Architecture decisions](specs/adr)

## License

Copyright © 2026 Junxiao Guo. [MIT License](LICENSE)
