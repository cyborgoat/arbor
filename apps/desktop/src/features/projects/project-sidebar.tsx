import { useState, type KeyboardEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft, BookOpen, ChevronRight, File, FilePlus2, FileText, Folder,
  FolderOpen, FolderTree, Image, Paperclip, Settings,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarHeader, SidebarRail, useSidebar,
} from "@/components/ui/sidebar";
import { graphQuery } from "@/features/graph/queries";
import { isImageAttachment, isTextAttachment } from "@/features/materials/attachment-kind";
import { nodeAttachments, useAddMaterials } from "@/features/materials/material-queries";
import type { Node } from "@/lib/graph.gen";
import { cn } from "@/lib/utils";
import { projectDetails } from "./queries";

type ActiveFile = { nodeId: string; materialId: string };

const row = "flex h-8 min-w-0 items-center gap-1.5 rounded-lg px-1.5 text-left text-[13px] hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring";
const selected = "bg-sidebar-accent font-semibold text-primary";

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

  return (
    <Sidebar>
      <SidebarHeader className="px-3 pt-3">
        <Link to="/" onClick={closeMobile} className={cn(row, "gap-2 text-muted-foreground")}>
          <ArrowLeft className="size-4" aria-hidden="true" /> All projects
        </Link>
      </SidebarHeader>
      <SidebarContent className="px-2">
        <nav aria-label="Project files" onKeyDown={navigateRows}>
          <div className="px-2 pt-3 pb-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
            Explorer
          </div>
          <div className={cn("flex items-center rounded-lg", !active && selected)}>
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
                  expanded={folders[node.id] ?? node.id === topicId}
                  setExpanded={(expanded) => setFolders((current) => ({ ...current, [node.id]: expanded }))}
                  activeId={active?.nodeId === node.id ? active.materialId : undefined}
                  closeMobile={closeMobile}
                />
              ))}
            </ul>
          )}
        </nav>
      </SidebarContent>
      <SidebarFooter>
        <Link to="/settings" onClick={closeMobile} className={cn(row, "gap-2 px-3 text-muted-foreground")}>
          <Settings className="size-4" aria-hidden="true" /> Settings
        </Link>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function NodeFolder({ projectId, node, expanded, setExpanded, activeId, closeMobile }: {
  projectId: string;
  node: Node;
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
  activeId?: string;
  closeMobile: () => void;
}) {
  const ref = { projectId, nodeId: node.id };
  const list = useQuery({ ...nodeAttachments(ref), enabled: expanded });
  const { add, createNote } = useAddMaterials(ref);
  const Icon = expanded ? FolderOpen : Folder;
  const report = (error: Error) => toast.error(error.message);
  return (
    <li>
      <div className="group/folder relative flex items-center">
        <button
          type="button"
          data-row
          className={cn(row, "h-auto min-h-8 flex-1 py-1.5 pr-14 leading-[1.35] md:pr-1 md:group-hover/folder:pr-14 md:group-focus-within/folder:pr-14", activeId && "font-medium text-primary")}
          title={node.question}
          aria-expanded={expanded}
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
        <div className="absolute right-0 flex md:pointer-events-none md:opacity-0 md:group-hover/folder:pointer-events-auto md:group-hover/folder:opacity-100 md:group-focus-within/folder:pointer-events-auto md:group-focus-within/folder:opacity-100">
          <Button
            size="icon-sm"
            variant="ghost"
            disabled={add.isPending || createNote.isPending}
            aria-label={"New Markdown in " + node.question}
            title="New Markdown"
            onClick={() => {
              setExpanded(true);
              createNote.mutate(undefined, { onSuccess: closeMobile, onError: report });
            }}
          >
            <FilePlus2 className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            disabled={add.isPending || createNote.isPending}
            aria-label={"Add File to " + node.question}
            title="Add File"
            onClick={() => {
              setExpanded(true);
              add.mutate(undefined, { onError: report });
            }}
          >
            <Paperclip className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>
      {expanded && (
        <ul className="ml-3 border-l border-sidebar-border pl-2 text-xs text-muted-foreground">
          {list.isPending && <li className="px-2 py-1.5">Loading…</li>}
          {list.isError && (
            <li><Button variant="ghost" size="compact" onClick={() => void list.refetch()}>Retry loading files</Button></li>
          )}
          {list.isSuccess && !list.data.length && <li className="px-2 py-1.5">No files yet</li>}
          {list.data?.map((file) => {
            const FileIcon = file.studyGuide ? BookOpen : isImageAttachment(file) ? Image : isTextAttachment(file) ? FileText : File;
            return (
              <li key={file.id}>
                <Link
                  data-row
                  to="/projects/$projectId/nodes/$nodeId/materials/$materialId"
                  params={{ ...ref, materialId: file.id }}
                  className={cn(row, "gap-2 text-sidebar-foreground", file.id === activeId && selected)}
                  aria-current={file.id === activeId ? "page" : undefined}
                  title={file.filename}
                  onClick={closeMobile}
                >
                  <FileIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span className="truncate">{file.filename}</span>
                </Link>
              </li>
            );
          })}
        </ul>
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
