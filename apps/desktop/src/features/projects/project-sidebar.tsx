import { useMemo, useState, type KeyboardEvent, type MouseEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowDownUp, ArrowLeft, BookOpen, Check, ChevronDown, Download, File, FilePlus2, FileText,
  FolderInput, FolderOpen, Image, MessageSquareText, Network, Paperclip, Pencil, Plus, Search, Settings, Trash2, X,
} from "lucide-react";
import { toast } from "sonner";
import { ActionMenu, ActionMenuItem } from "@/components/ui/action-menu";
import { Button } from "@/components/ui/button";
import { ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarRail, useSidebar,
} from "@/components/ui/sidebar";
import { graphQuery } from "@/features/graph/queries";
import { attachmentKindLabel, isImageAttachment, isTextAttachment } from "@/features/materials/attachment-kind";
import { RemoveFileDialog, useFileAction } from "@/features/materials/file-actions";
import { projectMaterials } from "@/features/materials/material-queries";
import { folderQuery } from "@/features/settings/project-folder-queries";
import type { Attachment } from "@/lib/attachments.gen";
import { projectFolder } from "@/lib/project-folder-ipc";
import type { Node } from "@/lib/graph.gen";
import { cn } from "@/lib/utils";
import { NodePicker, useMaterialActions } from "./material-actions";
import { CopyMenuItem, MaterialMenu, MaterialMenuButton } from "./material-menu";
import { filterMaterials, materialSorts, materialTypes, type MaterialSort } from "./material-list";
import { projectDetails } from "./queries";

type ActiveFile = { nodeId: string; materialId: string };

const row = "flex h-8 min-w-0 items-center gap-1.5 rounded-lg px-1.5 text-left text-[13px] hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring";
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

export function ProjectSidebar({ projectId, active }: { projectId: string; active?: ActiveFile }) {
  const { setOpenMobile } = useSidebar();
  const navigate = useNavigate();
  const syncedFolder = useQuery(folderQuery);
  const project = useQuery(projectDetails(projectId));
  const graph = useQuery({ ...graphQuery(projectId), enabled: Boolean(project.data && !project.data.setupPending) });
  const materials = useQuery({ ...projectMaterials(projectId), enabled: !!graph.data });
  const [search, setSearch] = useState("");
  const [type, setType] = useState("All types");
  const [sort, setSort] = useState<MaterialSort>("Newest first");
  const [nodeId, setNodeId] = useState<string>();
  const [filterOpen, setFilterOpen] = useState(false);
  const topicId = project.data?.root.id;
  const nodes = useMemo(() => [...(graph.data?.nodes ?? [])].sort((a, b) =>
    Number(b.id === topicId) - Number(a.id === topicId) || a.question.localeCompare(b.question),
  ), [graph.data, topicId]);
  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const target = nodeId ? byId.get(nodeId) : undefined;
  const visible = useMemo(() =>
    filterMaterials(materials.data ?? [], byId, { search, type, nodeId: target?.id, sort }),
    [materials.data, byId, search, type, target, sort],
  );
  const filtered = search !== "" || type !== "All types" || !!target;
  const title = project.data?.title ?? "Project";
  const closeMobile = () => setOpenMobile(false);
  const files = useMaterialActions(projectId, closeMobile);
  const operation = filterOpen ? "filter" : files.choosing;
  const failed = [project, graph, materials].find((query) => query.isError);

  function add(operation: "create" | "attach") {
    if (target) files.run(operation, target);
    else files.chooseNode(operation);
  }

  function clearFilters() {
    setSearch("");
    setType("All types");
    setNodeId(undefined);
  }

  return (
    <Sidebar>
      <SidebarHeader className="shrink-0 px-3 pt-3">
        <Link to="/" onClick={closeMobile} className={cn(row, "gap-2 text-muted-foreground")}>
          <ArrowLeft className="size-4" aria-hidden="true" /> All projects
        </Link>
        <MaterialMenu
          label={title}
          trigger={
            <Link
              to="/projects/$projectId"
              params={{ projectId }}
              search={{}}
              onClick={closeMobile}
              title={title}
              className={cn(row, "h-10 gap-2 px-2 font-semibold", !active && selected)}
            >
              <Network className="size-4 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{title}</span>
              <span className="text-xs font-normal text-muted-foreground">Graph</span>
            </Link>
          }
        >
          <ContextMenuItem onSelect={() => {
            closeMobile();
            void navigate({ to: "/projects/$projectId", params: { projectId }, search: {} });
          }}>
            <Network aria-hidden="true" /> Open graph
          </ContextMenuItem>
          <CopyMenuItem text={title}>Copy project name</CopyMenuItem>
          {syncedFolder.data && (
            <ContextMenuItem onSelect={() => void projectFolder.open().catch((error: Error) => toast.error(error.message))}>
              <FolderOpen aria-hidden="true" /> Open sync folder
            </ContextMenuItem>
          )}
        </MaterialMenu>
        <div className="mt-1 flex items-center gap-2 border-t border-sidebar-border pt-3 pl-1">
          <h2 className="text-sm font-semibold">Materials</h2>
          {materials.isSuccess && (
            <span className="text-xs text-muted-foreground tabular-nums" aria-live="polite">{visible.length}</span>
          )}
          <div className="ml-auto flex items-center">
            {filtered && <Button variant="ghost" size="compact" className="px-1 text-xs" onClick={clearFilters}>Clear</Button>}
            <ActionMenu
              label="Add material" iconOnly icon={<Plus className="size-4" aria-hidden="true" />}
              disabled={!nodes.length || files.busy}
            >
              <ActionMenuItem onSelect={() => add("create")}><FilePlus2 className="size-4" /> New Markdown</ActionMenuItem>
              <ActionMenuItem onSelect={() => add("attach")}><Paperclip className="size-4" /> Add file</ActionMenuItem>
            </ActionMenu>
          </div>
        </div>
        <div className="relative">
          <Search className="absolute top-2.5 left-2.5 size-4 text-muted-foreground" aria-hidden="true" />
          <Input
            aria-label="Search materials by filename or question"
            placeholder="Search materials…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="bg-card pr-8 pl-8 text-[13px]"
          />
          {search && (
            <Button className="absolute top-1 right-1" size="icon-sm" variant="ghost" aria-label="Clear search" onClick={() => setSearch("")}>
              <X className="size-3.5" />
            </Button>
          )}
        </div>
        <div className="grid grid-cols-[minmax(6rem,1fr)_minmax(0,1fr)_auto] items-center gap-0.5">
          <Select value={type} onValueChange={setType}>
            <SelectTrigger aria-label="Material type" className="h-8 gap-1 border-transparent bg-transparent px-0.5 text-xs shadow-none hover:bg-sidebar-accent [&>svg]:size-3.5">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="start" className="min-w-44">
              {materialTypes.map((kind) => (
                <SelectItem key={kind} value={kind} className="h-8 whitespace-nowrap text-[13px]">
                  {kind}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="ghost" size="compact" className="min-w-0 justify-between gap-1 px-0.5 text-xs text-foreground"
            title={target?.question ?? "All nodes"} aria-label={`Filter by node · ${target?.question ?? "All nodes"}`}
            onClick={() => setFilterOpen(true)}
          >
            <span className="truncate">{target?.question ?? "All nodes"}</span><ChevronDown className="size-3.5" />
          </Button>
          <ActionMenu label={`Sort materials · ${sort}`} iconOnly icon={<ArrowDownUp className="size-3.5" />}>
            {materialSorts.map((option) => (
              <ActionMenuItem key={option} onSelect={() => setSort(option)}>
                {option}{option === sort && <Check aria-hidden="true" className="ml-auto size-4 text-primary" />}
              </ActionMenuItem>
            ))}
          </ActionMenu>
        </div>
      </SidebarHeader>
      <SidebarContent className="px-2">
        <nav aria-label="Materials" onKeyDown={navigateRows} onClickCapture={focusRow} onContextMenuCapture={focusRow}>
          {failed ? (
            <Button size="compact" variant="ghost" onClick={() => void failed.refetch()}>Retry loading materials</Button>
          ) : !materials.data ? (
            <p role="status" className="p-3 text-xs text-muted-foreground">Loading materials…</p>
          ) : visible.length === 0 ? (
            <div className="space-y-2 px-3 py-6 text-center text-sm text-muted-foreground">
              <p>{filtered ? "No matching materials." : "No materials yet."}</p>
              {filtered ? (
                <Button variant="outline" size="compact" onClick={clearFilters}>Clear filters</Button>
              ) : (
                <p className="text-xs">Use + to create Markdown or add a file.</p>
              )}
            </div>
          ) : (
            <ul className="space-y-0.5">
              {visible.map(({ nodeId, file }) => (
                <MaterialRow
                  key={nodeId + "/" + file.id}
                  projectId={projectId}
                  node={byId.get(nodeId)!}
                  file={file}
                  active={active?.nodeId === nodeId && active.materialId === file.id}
                  files={files}
                  canMove={nodes.length > 1}
                  closeMobile={closeMobile}
                />
              ))}
            </ul>
          )}
        </nav>
      </SidebarContent>
      {operation && (
        <NodePicker
          operation={operation}
          nodes={nodes}
          onChoose={(node) => {
            if (operation === "filter") {
              setNodeId(node.id);
              setFilterOpen(false);
            } else files.run(operation, node);
          }}
          onClear={() => { setNodeId(undefined); setFilterOpen(false); }}
          onClose={() => { files.chooseNode(null); setFilterOpen(false); }}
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

function MaterialRow({ projectId, node, file, files, canMove, active, closeMobile }: {
  files: ReturnType<typeof useMaterialActions>;
  canMove: boolean;
  projectId: string;
  node: Node;
  file: Attachment;
  active: boolean;
  closeMobile: () => void;
}) {
  const ref = { projectId, nodeId: node.id };
  const navigate = useNavigate();
  const [pendingRemove, setPendingRemove] = useState<Attachment | null>(null);
  const action = useFileAction(ref, () => {
    if (active) {
      closeMobile();
      void navigate({ to: "/projects/$projectId", params: { projectId }, search: {}, replace: true });
    }
  });
  const report = (error: Error) => toast.error(error.message);
  const busy = files.busy || action.isPending;
  const editable = isTextAttachment(file);
  const FileIcon = file.studyGuide ? BookOpen : isImageAttachment(file) ? Image : editable ? FileText : File;
  const showQuestion = () => {
    closeMobile();
    void navigate({ to: "/projects/$projectId", params: { projectId }, search: { node: node.id } });
  };

  function openFile(edit = false) {
    closeMobile();
    if (active) {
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
    <li>
      <MaterialMenu
        label={file.filename}
        trigger={
          <div className={cn(
            "group/material flex min-w-0 items-center gap-2 rounded-lg px-2 py-2 hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent",
            active && "bg-sidebar-accent text-primary",
          )}>
            <FileIcon className={cn("size-4 shrink-0 self-start mt-0.5", file.studyGuide ? "text-primary" : "text-muted-foreground")} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <Link
                data-row
                to="/projects/$projectId/nodes/$nodeId/materials/$materialId"
                params={{ ...ref, materialId: file.id }}
                search={active ? true : {}}
                className="block truncate rounded text-[13px] font-medium hover:text-primary focus-visible:outline-2"
                aria-current={active ? "page" : undefined}
                aria-label={`${file.filename} · ${attachmentKindLabel(file)} · ${node.question}`}
                aria-keyshortcuts={editable ? "Shift+F10 F2" : "Shift+F10"}
                title={file.filename}
                onClick={closeMobile}
                onKeyDown={(event) => {
                  if (editable && event.key === "F2") {
                    event.preventDefault();
                    openFile(true);
                  }
                }}
              >
                {file.filename}
              </Link>
              <button
                type="button" title={node.question} aria-label={`Open question · ${node.question}`}
                className="block w-full truncate rounded text-left text-xs text-muted-foreground hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                onClick={showQuestion}
              >
                {node.question}
              </button>
            </div>
            <MaterialMenuButton label={file.filename} />
          </div>
        }
      >
        <ContextMenuItem onSelect={() => openFile()}>
          <FileIcon aria-hidden="true" /> Open
        </ContextMenuItem>
        {editable && (
          <ContextMenuItem onSelect={() => openFile(true)}>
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
          onSelect={() => files.chooseNode({ nodeId: node.id, file })}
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
      </MaterialMenu>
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
