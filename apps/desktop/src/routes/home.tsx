import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Download,
  FolderOpen,
  MoreVertical,
  Pencil,
  Pin,
  PinOff,
  Plus,
  RotateCw,
  Search,
  Sprout,
  Settings,
  Network,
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

  return (
    <main className="page-enter mx-auto w-full max-w-7xl px-6 pb-14 sm:px-10 lg:px-14">
      <header className="flex h-18 items-center justify-between border-b border-border/75">
        <div className="flex items-center gap-2.5 text-xl font-semibold tracking-tight text-primary">
          <img src="/arbor-icon.svg" alt="" width={30} height={30} /> Arbor
        </div>
        <Button asChild variant="ghost" size="sm">
          <Link to="/settings"><Settings className="size-4" aria-hidden="true" /> Settings</Link>
        </Button>
      </header>
      <div className="mt-10 mb-7 flex flex-wrap items-center justify-between gap-4">
        <h1 className="arbor-heading-hero text-primary">Recent projects</h1>
        <div className="flex flex-wrap gap-2">
          <Button ref={importButton} variant="outline" disabled={bundles.busy} onClick={bundles.pick}>
            <Upload className="size-4" aria-hidden="true" /> Import project
          </Button>
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden="true" /> New project
          </Button>
        </div>
      </div>

      {bundles.status && <p role="status" className="mb-4 text-sm text-muted-foreground">{bundles.status}</p>}

      {projects.isPending && (
        <div role="status" aria-label="Loading projects" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-52 w-full rounded-2xl" />
          <Skeleton className="h-52 w-full rounded-2xl" />
          <Skeleton className="h-52 w-full rounded-2xl" />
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

      {projects.isSuccess && allEntries.length === 0 && (
        <Card className="flex flex-col items-center justify-center gap-3 border-dashed px-6 py-12 text-center">
          <span className="grid size-11 place-items-center rounded-2xl bg-accent text-primary">
            <FolderOpen className="size-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-foreground">No projects yet</h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              Start a learning project with a concept or a question to build your first knowledge map.
            </p>
          </div>
          <Button className="mt-1" onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden="true" /> Create your first project
          </Button>
        </Card>
      )}

      {projects.isSuccess && allEntries.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative min-w-56 flex-1 sm:max-w-sm">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by title or learning goal…"
                aria-label="Search projects"
                className="pr-8 pl-9"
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

            <Tabs value={filter} onValueChange={(value) => setFilter(value as FilterTab)}>
              <TabsList>
                <TabsTrigger value="all">All ({allEntries.length})</TabsTrigger>
                <TabsTrigger value="pinned">Pinned ({pinnedCount})</TabsTrigger>
                <TabsTrigger value="setup">In setup ({setupCount})</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {filtered.length === 0 ? (
            <Card className="px-6 py-10 text-center text-sm text-muted-foreground">
              No projects match your current search or filter.
            </Card>
          ) : (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((project) => (
                <li
                  key={project.id}
                  className="group relative flex min-h-52 min-w-0 rounded-2xl border border-border/85 bg-card shadow-xs transition hover:border-primary/40 hover:shadow-sm"
                >
                  <Link
                    to="/projects/$projectId"
                    params={{ projectId: project.id }}
                    className="flex min-w-0 flex-1 flex-col rounded-2xl p-5"
                  >
                    <div className="mb-4 flex items-center gap-2 pr-8">
                      <span className="grid size-9 place-items-center rounded-xl bg-accent text-primary">
                        <Sprout className="size-5" aria-hidden="true" />
                      </span>
                      {project.pinned && (
                        <span className="flex items-center gap-1 text-xs font-medium text-primary">
                          <Pin className="size-3" aria-hidden="true" /> Pinned
                        </span>
                      )}
                      {project.setupPending && <Badge variant="muted">Continue setup</Badge>}
                    </div>
                    <h2 className="line-clamp-2 text-base leading-snug font-semibold wrap-anywhere group-hover:text-primary" title={project.title}>
                      {project.title}
                    </h2>
                    {project.goal && (
                      <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed wrap-anywhere text-muted-foreground">
                        {project.goal}
                      </p>
                    )}
                    <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-6 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1.5 tabular-nums">
                        <Network className="size-3.5" aria-hidden="true" />
                        {project.nodeCount} {project.nodeCount === 1 ? "question" : "questions"}
                      </span>
                      <time dateTime={project.updatedAt}>Updated {dateFormat.format(new Date(project.updatedAt))}</time>
                    </div>
                  </Link>
                  <div className="absolute top-5 right-4">
                    <ActionMenu
                      label={`Actions for ${project.title}`}
                      icon={<MoreVertical className="size-4" aria-hidden="true" />}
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
