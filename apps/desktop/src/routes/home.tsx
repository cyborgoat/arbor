import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Download,
  FolderOpen,
  Folder,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RotateCw,
  Search,
  Settings,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ActionMenu, ActionMenuItem, ActionMenuSeparator } from "@/components/ui/action-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateProjectDialog } from "@/features/projects/create-project-form";
import { BundleConflictDialog, useProjectBundles } from "@/features/projects/project-bundles";
import { DeleteProjectDialog, EditProjectDialog } from "@/features/projects/project-dialogs";
import { projectList, useSetProjectPinned } from "@/features/projects/queries";
import type { ProjectSummary } from "@/lib/projects.gen";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

type FilterTab = "all" | "pinned" | "setup";

export function Home() {
  const navigate = useNavigate();
  const projects = useQuery(projectList);
  const togglePin = useSetProjectPinned();
  const bundles = useProjectBundles();
  const importButton = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState<ProjectSummary | null>(null);

  const allEntries = projects.data ?? [];
  const pinnedCount = allEntries.filter((p) => p.pinned).length;
  const setupCount = allEntries.filter((p) => p.setupPending).length;

  const normalizedQuery = search.trim().toLocaleLowerCase();
  const filtered = allEntries.filter((entry) => {
    if (filter === "pinned" && !entry.pinned) return false;
    if (filter === "setup" && !entry.setupPending) return false;
    if (!normalizedQuery) return true;
    return (
      entry.title.toLocaleLowerCase().includes(normalizedQuery) ||
      (entry.goal?.toLocaleLowerCase().includes(normalizedQuery) ?? false)
    );
  });

  function handleTogglePin(project: ProjectSummary) {
    const next = !project.pinned;
    togglePin.mutate(
      { id: project.id, pinned: next },
      {
        onSuccess: () => toast.success(next ? `Pinned “${project.title}”.` : `Unpinned “${project.title}”.`),
        onError: (error) => toast.error(error.message),
      },
    );
  }

  const empty = projects.isSuccess && allEntries.length === 0;
  const projectActions = (
    <div className="flex flex-wrap items-center justify-center gap-2">
      <Button
        ref={importButton}
        variant="outline"
        className="rounded-full shadow-none"
        disabled={bundles.busy}
        onClick={bundles.pick}
      >
        <Upload className="size-4" aria-hidden="true" /> Import project
      </Button>
      <Button className="rounded-full" onClick={() => setCreating(true)}>
        <Plus className="size-4" aria-hidden="true" /> New project
      </Button>
    </div>
  );

  return (
    <main className="page-enter pb-14">
      <header className="flex h-13 items-center justify-between px-5 sm:px-8">
        <div className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <img src="/arbor-icon.svg" alt="" width={32} height={32} /> Arbor
        </div>
        <Button asChild variant="ghost" size="sm" className="rounded-full">
          <Link to="/settings"><Settings className="size-4" aria-hidden="true" /> Settings</Link>
        </Button>
      </header>

      <div className="mx-auto mt-5 max-w-5xl px-6 sm:px-10">
        {empty ? (
          <div className="flex flex-col items-center gap-5 pt-[12vh] text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-muted">
              <FolderOpen className="size-6" aria-hidden="true" />
            </span>
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold tracking-tight">Start your first project</h1>
              <p className="max-w-sm text-sm leading-relaxed text-muted-foreground">
                Turn a question or topic into a map of what to learn next.
              </p>
            </div>
            {projectActions}
          </div>
        ) : (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <h1 className="text-2xl font-semibold tracking-tight">Recent projects</h1>
            {projectActions}
          </div>
        )}

        {bundles.status && <p role="status" className="mb-4 text-sm text-muted-foreground">{bundles.status}</p>}

        {projects.isPending && (
          <div role="status" aria-label="Loading projects" className="grid gap-3">
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
        )}

        {projects.isError && (
          <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
            <p role="alert" className="text-sm text-destructive">{projects.error.message}</p>
            <Button
              variant="outline"
              size="compact"
              disabled={projects.isFetching}
              onClick={() => void projects.refetch()}
            >
              <RotateCw className="size-3.5" aria-hidden="true" /> Try again
            </Button>
          </Card>
        )}

        {projects.isSuccess && !empty && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-2.5">
              <div role="group" aria-label="Filter projects" className="flex items-center gap-1">
                {([
                  ["all", "All", allEntries.length],
                  ["pinned", "Pinned", pinnedCount],
                  ["setup", "In setup", setupCount],
                ] as const).map(([value, label, count]) => (
                  <Button
                    key={value}
                    variant="ghost"
                    size="sm"
                    className="rounded-full aria-pressed:bg-muted aria-pressed:text-foreground"
                    aria-pressed={filter === value}
                    onClick={() => setFilter(value)}
                  >
                    {label}
                    <span className="text-xs font-normal text-muted-foreground tabular-nums">{count}</span>
                  </Button>
                ))}
              </div>
              <div className="relative min-w-52 flex-1 sm:max-w-64">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search projects…"
                  aria-label="Search projects"
                  className="rounded-full border-transparent bg-muted pr-8 pl-9 shadow-none [&::-webkit-search-cancel-button]:hidden"
                />
                {search && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearch("")}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="py-12 text-center text-sm text-muted-foreground">
                No matching projects.
                <Button variant="link" size="sm" onClick={() => { setFilter("all"); setSearch(""); }}>
                  Clear filters
                </Button>
              </div>
            ) : (
              <ul className="-mx-3">
                {filtered.map((project) => (
                  <li
                    key={project.id}
                    className="flex items-center rounded-xl pr-2 transition-colors hover:bg-muted/80 focus-within:bg-muted/80"
                  >
                    <Link
                      to="/projects/$projectId"
                      params={{ projectId: project.id }}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted">
                        {project.pinned ? (
                          <Pin className="size-4" aria-label="Pinned" />
                        ) : (
                          <Folder className="size-4 text-muted-foreground" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <h2 className="truncate text-sm font-semibold" title={project.title}>
                            {project.title}
                          </h2>
                          {project.setupPending && <Badge variant="muted">Continue setup</Badge>}
                        </div>
                        {project.goal && (
                          <p className="truncate text-[13px] leading-4.5 text-muted-foreground" title={project.goal}>{project.goal}</p>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1 text-xs text-muted-foreground tabular-nums md:flex-row md:items-center md:gap-6">
                        <span>{project.nodeCount} {project.nodeCount === 1 ? "question" : "questions"}</span>
                        <time className="min-w-24 text-right" dateTime={project.updatedAt}>
                          <span className="sr-only">Updated </span>{dateFormat.format(new Date(project.updatedAt))}
                        </time>
                      </div>
                    </Link>
                    <div className="shrink-0">
                      <ActionMenu
                        label={`Actions for ${project.title}`}
                        icon={<MoreHorizontal className="size-4" aria-hidden="true" />}
                        iconOnly
                      >
                        <ActionMenuItem
                          onSelect={() => void navigate({ to: "/projects/$projectId", params: { projectId: project.id } })}
                        >
                          <ArrowUpRight className="size-4 text-muted-foreground" aria-hidden="true" />
                          {project.setupPending ? "Continue setup" : "Open project"}
                        </ActionMenuItem>
                        <ActionMenuItem onSelect={() => handleTogglePin(project)}>
                          {project.pinned ? (
                            <>
                              <PinOff className="size-4 text-muted-foreground" aria-hidden="true" /> Unpin
                            </>
                          ) : (
                            <>
                              <Pin className="size-4 text-muted-foreground" aria-hidden="true" /> Pin to top
                            </>
                          )}
                        </ActionMenuItem>
                        <ActionMenuItem onSelect={() => setEditing(project)}>
                          <Pencil className="size-4 text-muted-foreground" aria-hidden="true" /> Rename & edit
                        </ActionMenuItem>
                        <ActionMenuItem disabled={bundles.busy} onSelect={() => bundles.save(project)}>
                          <Download className="size-4 text-muted-foreground" aria-hidden="true" /> Export bundle
                        </ActionMenuItem>
                        <ActionMenuSeparator />
                        <ActionMenuItem
                          className="text-destructive data-highlighted:bg-destructive/10 data-highlighted:text-destructive"
                          onSelect={() => setDeleting(project)}
                        >
                          <Trash2 className="size-4" aria-hidden="true" /> Delete project
                        </ActionMenuItem>
                      </ActionMenu>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

      </div>

      {creating && <CreateProjectDialog onClose={() => setCreating(false)} />}
      <EditProjectDialog project={editing} onClose={() => setEditing(null)} />
      <DeleteProjectDialog project={deleting} onClose={() => setDeleting(null)} />
      <BundleConflictDialog
        conflict={bundles.conflict}
        resolving={bundles.resolving}
        onChoose={bundles.resolve}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          importButton.current?.focus();
        }}
      />
    </main>
  );
}
