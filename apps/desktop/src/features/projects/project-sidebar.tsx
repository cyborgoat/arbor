import { useState, type KeyboardEvent, type MouseEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowLeft, BookOpen, ChevronRight, ChevronsDownUp, ChevronsUpDown, Download, File,
  FilePlus2, FileText, Folder, FolderInput, FolderOpen, FolderTree, Image, MessageSquareText,
  Network, Paperclip, Pencil, Settings, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarRail, useSidebar,
} from "@/components/ui/sidebar";
import { graphQuery } from "@/features/graph/queries";
import { isImageAttachment, isTextAttachment } from "@/features/materials/attachment-kind";
import { RemoveFileDialog, useFileAction } from "@/features/materials/file-actions";
import { nodeAttachments } from "@/features/materials/material-queries";
import { folderQuery } from "@/features/settings/project-folder-queries";
import type { Attachment } from "@/lib/attachments.gen";
import { projectFolder } from "@/lib/project-folder-ipc";
import type { Node } from "@/lib/graph.gen";
import { cn } from "@/lib/utils";
import { FolderPicker, useExplorerFiles } from "./explorer-files";
import { CopyMenuItem, ExplorerMenu, FolderMenuButton } from "./explorer-menu";
import { projectDetails } from "./queries";

type ActiveFile = { nodeId: string; materialId: string };

const row = "flex h-8 min-w-0 items-center gap-1.5 rounded-lg px-1.5 text-left text-[13px] hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring";
const folderRow = "group/folder flex items-center rounded-lg hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent";
const selected = "bg-sidebar-accent font-semibold text-primary";

// WebKit doesn't always focus a button or link when it is clicked.
function focusRow(event: MouseEvent<HTMLElement>) {
  if (event.target instanceof Element) {
    event.target.closest<HTMLElement>("[data-row]")?.focus({ preventScroll: true });
  }
}

function navigateRows(event: KeyboardEvent<HTMLElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("[data-row]"));
  const index = rows.indexOf(event.target as HTMLElement);
  if (index === -1) return;
  event.preventDefault();
  const next = event.key === "Home" ? 0 : event.key === "End" ? rows.length - 1
    : index + (event.key === "ArrowDown" ? 1 : -1);
  rows[next]?.focus();
}

function Chevron({ open }: { open: boolean }) {
  return <ChevronRight aria-hidden="true" className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-90")} />;
}

export function ProjectSidebar({ projectId, active }: { projectId: string; active?: ActiveFile }) {
  const { setOpenMobile } = useSidebar();
  const navigate = useNavigate();
  const syncedFolder = useQuery(folderQuery);
  const project = useQuery(projectDetails(projectId));
  const graph = useQuery({ ...graphQuery(projectId), enabled: Boolean(project.data && !project.data.setupPending) });
  const [open, setOpen] = useState(true);
  const [folders, setFolders] = useState<Record<string, boolean>>({});
  const [lastFile, setLastFile] = useState<string>();
  const activeKey = active && active.nodeId + "/" + active.materialId;
  if (lastFile !== activeKey) {
    setLastFile(activeKey);
    if (active) {
      setOpen(true);
      setFolders({ ...folders, [active.nodeId]: true });
    }
  }

  const topicId = project.data?.root.id;
  const nodes = [...(graph.data?.nodes ?? [])].sort((a, b) =>
    Number(b.id === topicId) - Number(a.id === topicId) || a.question.localeCompare(b.question),
  );
  const title = project.data?.title ?? "Project";
  const closeMobile = () => setOpenMobile(false);
  const isExpanded = (id: string) => folders[id] ?? id === topicId;
  const anyExpanded = open && nodes.some((node) => isExpanded(node.id));
  const toggleLabel = anyExpanded ? "Collapse all folders" : "Expand all folders";

  const files = useExplorerFiles(projectId, (nodeId) => {
    setOpen(true);
    setFolders((current) => ({ ...current, [nodeId]: true }));
  }, closeMobile);
  const operation = files.choosing;

  function expandAll(expanded: boolean) {
    setOpen(true);
    setFolders(Object.fromEntries(nodes.map((node) => [node.id, expanded])));
  }

  return (
    <Sidebar>
      <SidebarHeader className="px-3 pt-3">
        <Link to="/" onClick={closeMobile} className={cn(row, "gap-2 text-muted-foreground")}>
          <ArrowLeft className="size-4" aria-hidden="true" /> All projects
        </Link>
      </SidebarHeader>
      <ExplorerMenu
        label={title}
        trigger={
          <SidebarContent className="px-2">
            <nav
              aria-label="Project files"
              onKeyDown={navigateRows}
              onClickCapture={focusRow}
              onContextMenuCapture={focusRow}
            >
              <div className="flex items-center justify-between pt-1 pr-1 pb-1.5 pl-2">
                <span className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
                  Explorer
                </span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={toggleLabel}
                  title={toggleLabel}
                  disabled={!nodes.length}
                  onClick={() => expandAll(!anyExpanded)}
                >
                  {anyExpanded
                    ? <ChevronsDownUp className="size-4" aria-hidden="true" />
                    : <ChevronsUpDown className="size-4" aria-hidden="true" />}
                </Button>
              </div>
              <div className={cn(folderRow, !active && selected)}>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={open ? "Collapse project" : "Expand project"}
                  onClick={() => setOpen(!open)}
                  className={row}
                >
                  <Chevron open={open} />
                </button>
                <Link
                  data-row
                  to="/projects/$projectId"
                  params={{ projectId }}
                  search={{}}
                  aria-current={active ? undefined : "page"}
                  aria-haspopup="menu"
                  aria-keyshortcuts="Shift+F10"
                  activeOptions={{ exact: true }}
                  title={title + " · Open graph"}
                  onClick={closeMobile}
                  onKeyDown={(event) => {
                    if (event.key === "ArrowRight") setOpen(true);
                    if (event.key === "ArrowLeft") setOpen(false);
                  }}
                  className={cn(row, "h-auto min-h-8 flex-1 py-1 pl-0 text-sm font-semibold")}
                >
                  <FolderTree className="size-4 shrink-0 text-primary" aria-hidden="true" />
                  <span className="line-clamp-2 wrap-anywhere">{title}</span>
                </Link>
                <FolderMenuButton label={title} />
              </div>
              {open && (
                <ul className="mt-1 ml-3 space-y-0.5 border-l border-sidebar-border pl-1">
                  {graph.isPending && <li className="p-2 text-xs text-muted-foreground">Loading folders…</li>}
                  {graph.isError && (
                    <li><Button variant="ghost" size="compact" onClick={() => void graph.refetch()}>Retry loading folders</Button></li>
                  )}
                  {nodes.map((node) => (
                    <NodeFolder
                      key={node.id}
                      projectId={projectId}
                      node={node}
                      files={files}
                      canMove={nodes.length > 1}
                      expanded={isExpanded(node.id)}
                      setExpanded={(expanded) => setFolders((current) => ({ ...current, [node.id]: expanded }))}
                      activeId={active?.nodeId === node.id ? active.materialId : undefined}
                      closeMobile={closeMobile}
                    />
                  ))}
                </ul>
              )}
            </nav>
          </SidebarContent>
        }
      >
        <ContextMenuItem disabled={!nodes.length || files.busy} onSelect={() => files.chooseFolder("create")}>
          <FilePlus2 aria-hidden="true" /> New Markdown…
        </ContextMenuItem>
        <ContextMenuItem disabled={!nodes.length || files.busy} onSelect={() => files.chooseFolder("attach")}>
          <Paperclip aria-hidden="true" /> Add File…
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={() => {
          closeMobile();
          void navigate({ to: "/projects/$projectId", params: { projectId }, search: {} });
        }}>
          <Network aria-hidden="true" /> Open graph
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem disabled={!nodes.length} onSelect={() => expandAll(true)}>
          <ChevronsUpDown aria-hidden="true" /> Expand all folders
        </ContextMenuItem>
        <ContextMenuItem disabled={!anyExpanded} onSelect={() => expandAll(false)}>
          <ChevronsDownUp aria-hidden="true" /> Collapse all folders
        </ContextMenuItem>
        <ContextMenuSeparator />
        <CopyMenuItem text={title}>Copy project name</CopyMenuItem>
        {syncedFolder.data && (
          <ContextMenuItem onSelect={() => void projectFolder.open().catch((error: Error) => toast.error(error.message))}>
            <FolderOpen aria-hidden="true" /> Open sync folder
          </ContextMenuItem>
        )}
      </ExplorerMenu>
      {operation && (
        <FolderPicker
          operation={operation}
          nodes={nodes}
          onChoose={(node) => files.run(operation, node)}
          onClose={() => files.chooseFolder(null)}
        />
      )}
      <SidebarFooter>
        <Link to="/settings" onClick={closeMobile} className={cn(row, "gap-2 px-3 text-muted-foreground")}>
          <Settings className="size-4" aria-hidden="true" /> Settings
        </Link>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function NodeFolder({ projectId, node, files, canMove, expanded, setExpanded, activeId, closeMobile }: {
  files: ReturnType<typeof useExplorerFiles>;
  canMove: boolean;
  projectId: string;
  node: Node;
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
  activeId?: string;
  closeMobile: () => void;
}) {
  const ref = { projectId, nodeId: node.id };
  const list = useQuery({ ...nodeAttachments(ref), enabled: expanded });
  const navigate = useNavigate();
  const [pendingRemove, setPendingRemove] = useState<Attachment | null>(null);
  const action = useFileAction(ref, (file) => {
    if (file.id === activeId) {
      closeMobile();
      void navigate({ to: "/projects/$projectId", params: { projectId }, search: {}, replace: true });
    }
  });
  const Icon = expanded ? FolderOpen : Folder;
  const report = (error: Error) => toast.error(error.message);
  const busy = files.busy || action.isPending;

  function showQuestion(manageFiles = false) {
    closeMobile();
    void navigate({
      to: "/projects/$projectId",
      params: { projectId },
      search: { node: node.id, section: manageFiles ? "materials" : undefined },
    });
  }

  function openFile(file: Attachment, edit = false) {
    closeMobile();
    if (file.id === activeId) {
      if (!edit) return;
      const title = document.getElementById("material-title");
      if (title instanceof HTMLInputElement) {
        title.focus();
        title.select();
        return;
      }
    }
    void navigate({
      to: "/projects/$projectId/nodes/$nodeId/materials/$materialId",
      params: { ...ref, materialId: file.id },
      search: edit ? { edit: true } : {},
    });
  }

  return (
    <li {...(!busy && files.dropProps(node.id, (source) => files.run(source, node)))}>
      <ExplorerMenu
        label={node.question}
        trigger={
          <div className={cn(
            folderRow,
            files.target === node.id && "bg-primary/10 text-primary ring-2 ring-primary/70 ring-inset hover:bg-primary/10",
          )}>
            <button
              type="button"
              data-row
              className={cn(row, "h-auto min-h-8 flex-1 py-1.5 pr-1 leading-[1.35]", activeId && "font-medium text-primary")}
              title={node.question}
              aria-expanded={expanded}
              aria-haspopup="menu"
              aria-keyshortcuts="Shift+F10"
              onClick={() => setExpanded(!expanded)}
              onKeyDown={(event) => {
                if (event.key === "ArrowRight") setExpanded(true);
                if (event.key === "ArrowLeft") setExpanded(false);
              }}
            >
              <Chevron open={expanded} />
              <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <span className="line-clamp-2 wrap-anywhere">{node.question}</span>
            </button>
            <FolderMenuButton label={node.question} />
          </div>
        }
      >
        <ContextMenuItem disabled={busy} onSelect={() => files.run("create", node)}>
          <FilePlus2 aria-hidden="true" /> New Markdown
        </ContextMenuItem>
        <ContextMenuItem disabled={busy} onSelect={() => files.run("attach", node)}>
          <Paperclip aria-hidden="true" /> Add File…
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={() => showQuestion()}>
          <MessageSquareText aria-hidden="true" /> Open question
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => showQuestion(true)}>
          <FolderOpen aria-hidden="true" /> Manage files
        </ContextMenuItem>
        <ContextMenuSeparator />
        <CopyMenuItem text={node.question}>Copy question</CopyMenuItem>
      </ExplorerMenu>
      {expanded && (
        <ul className="ml-3 border-l border-sidebar-border pl-2 text-xs text-muted-foreground">
          {list.isPending && <li className="px-2 py-1.5">Loading…</li>}
          {list.isError && (
            <li><Button variant="ghost" size="compact" onClick={() => void list.refetch()}>Retry loading files</Button></li>
          )}
          {list.isSuccess && !list.data.length && <li className="px-2 py-1.5">No files yet</li>}
          {list.data?.map((file) => {
            const FileIcon = file.studyGuide ? BookOpen : isImageAttachment(file) ? Image : isTextAttachment(file) ? FileText : File;
            const editable = isTextAttachment(file);
            const active = file.id === activeId;
            return (
              <li key={file.id}>
                <ExplorerMenu
                  label={file.filename}
                  trigger={
                    <Link
                      data-row
                      {...(busy ? { draggable: false } : files.dragProps(node.id, file))}
                      to="/projects/$projectId/nodes/$nodeId/materials/$materialId"
                      params={{ ...ref, materialId: file.id }}
                      search={active ? true : {}}
                      className={cn(row, "gap-2 text-sidebar-foreground select-none data-[state=open]:bg-sidebar-accent", active && selected)}
                      aria-current={active ? "page" : undefined}
                      aria-haspopup="menu"
                      aria-keyshortcuts={editable ? "Shift+F10 F2" : "Shift+F10"}
                      title={file.filename}
                      onClick={closeMobile}
                      onKeyDown={(event) => {
                        if (editable && event.key === "F2") {
                          event.preventDefault();
                          openFile(file, true);
                        }
                      }}
                    >
                      <FileIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                      <span className="truncate">{file.filename}</span>
                    </Link>
                  }
                >
                  <ContextMenuItem onSelect={() => openFile(file)}>
                    <FileIcon aria-hidden="true" /> Open
                  </ContextMenuItem>
                  {editable && (
                    <ContextMenuItem onSelect={() => openFile(file, true)}>
                      <Pencil aria-hidden="true" /> Edit or rename
                      <kbd className="ml-auto text-xs text-muted-foreground">F2</kbd>
                    </ContextMenuItem>
                  )}
                  <ContextMenuItem onSelect={() => showQuestion()}>
                    <MessageSquareText aria-hidden="true" /> Open question
                  </ContextMenuItem>
                  <ContextMenuSeparator />
                  <ContextMenuItem
                    disabled={busy || !canMove}
                    onSelect={() => files.chooseFolder({ nodeId: node.id, file })}
                  >
                    <FolderInput aria-hidden="true" /> Move to…
                  </ContextMenuItem>
                  <ContextMenuItem disabled={busy} onSelect={() => action.mutate({ file, type: "save" }, { onError: report })}>
                    <Download aria-hidden="true" /> Save a copy…
                  </ContextMenuItem>
                  <CopyMenuItem text={file.filename}>Copy file name</CopyMenuItem>
                  <ContextMenuSeparator />
                  <ContextMenuItem
                    disabled={busy}
                    className="text-destructive data-highlighted:bg-destructive/10"
                    onSelect={() => setPendingRemove(file)}
                  >
                    <Trash2 aria-hidden="true" /> Remove from node…
                  </ContextMenuItem>
                </ExplorerMenu>
              </li>
            );
          })}
        </ul>
      )}
      {pendingRemove && (
        <RemoveFileDialog
          file={pendingRemove}
          onCancel={() => setPendingRemove(null)}
          onRemove={() => action.mutate({ file: pendingRemove, type: "remove" }, { onError: report })}
        />
      )}
    </li>
  );
}

export function ProjectNavigation() {
  return (
    <nav aria-label="Arbor" className="flex items-center gap-2">
      <Button asChild variant="outline" size="compact"><Link to="/">All projects</Link></Button>
      <Button asChild variant="ghost" size="compact"><Link to="/settings">Settings</Link></Button>
    </nav>
  );
}
