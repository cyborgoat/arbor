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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { BundleConflictDialog, useProjectBundles } from "@/features/projects/project-bundles";
import { DeleteProjectDialog, EditProjectDialog } from "@/features/projects/project-dialogs";
import { projectList, useSetProjectPinned } from "@/features/projects/queries";
import type { ProjectSummary } from "@/lib/projects.gen";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

type FilterTab = "all" | "pinned" | "setup";

export function ProjectsPage() {
  const navigate = useNavigate();
  const projects = useQuery(projectList);
  const togglePin = useSetProjectPinned();
  const bundles = useProjectBundles();
  const importButton = useRef<HTMLButtonElement>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");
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
    <main className="page-enter mx-auto w-full max-w-[54rem] px-5 pt-8 pb-14 sm:px-8 sm:pt-10">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="arbor-heading-page text-primary">Projects</h1>
            {projects.isSuccess && (
              <Badge variant="muted" className="tabular-nums">
                {allEntries.length}
              </Badge>
            )}
          </div>
          <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">
            Open, organize, edit, or clean up your learning projects.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button ref={importButton} variant="outline" disabled={bundles.busy} onClick={bundles.pick}>
            <Upload className="size-4" aria-hidden="true" /> Import project
          </Button>
          <Button asChild>
            <Link to="/">
              <Plus className="size-4" aria-hidden="true" /> New project
            </Link>
          </Button>
        </div>
      </div>

      {bundles.status && <p role="status" className="mb-4 text-sm text-muted-foreground">{bundles.status}</p>}

      {projects.isPending && (
        <div role="status" aria-label="Loading projects" className="space-y-3">
          <Skeleton className="h-10 w-full rounded-xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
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
          <Button asChild className="mt-1">
            <Link to="/">
              <Plus className="size-4" aria-hidden="true" /> Create your first project
            </Link>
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
            <ul className="divide-y divide-border/75 overflow-hidden rounded-2xl border border-border/85 bg-card shadow-xs">
              {filtered.map((project) => (
                <li
                  key={project.id}
                  className="group flex items-start justify-between gap-3 px-4 py-4 transition-colors duration-150 hover:bg-muted/45 sm:px-5"
                >
                  <Link
                    to="/projects/$projectId"
                    params={{ projectId: project.id }}
                    className="flex min-w-0 flex-1 items-start gap-3.5 rounded-lg outline-none"
                  >
                    <span
                      className={`mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                        project.pinned
                          ? "bg-primary text-primary-foreground"
                          : "bg-accent text-primary group-hover:bg-primary/90 group-hover:text-primary-foreground"
                      }`}
                    >
                      {project.pinned ? (
                        <Pin className="size-4" aria-hidden="true" />
                      ) : (
                        <Sprout className="size-4" aria-hidden="true" />
                      )}
                    </span>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold wrap-anywhere text-foreground group-hover:text-primary">
                          {project.title}
                        </span>
                        {project.pinned && (
                          <Badge variant="secondary" className="px-2 py-0 text-[10px]">
                            Pinned
                          </Badge>
                        )}
                        {project.setupPending && (
                          <Badge variant="outline" className="border-primary/30 bg-accent/60 px-2 py-0 text-[10px] text-primary">
                            Continue setup
                          </Badge>
                        )}
                      </div>

                      {project.goal && (
                        <p className="line-clamp-2 text-xs leading-relaxed wrap-anywhere text-muted-foreground">
                          {project.goal}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="tabular-nums">
                          {project.nodeCount} {project.nodeCount === 1 ? "question" : "questions"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <time dateTime={project.updatedAt}>
                          Updated {dateFormat.format(new Date(project.updatedAt))}
                        </time>
                      </div>
                    </div>
                  </Link>

                  <div className="flex shrink-0 items-center gap-1 pt-0.5">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={project.pinned ? `Unpin ${project.title}` : `Pin ${project.title}`}
                          onClick={() => handleTogglePin(project)}
                        >
                          {project.pinned ? (
                            <PinOff className="size-4 text-primary" aria-hidden="true" />
                          ) : (
                            <Pin className="size-4" aria-hidden="true" />
                          )}
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="top">{project.pinned ? "Unpin" : "Pin to top"}</TooltipContent>
                    </Tooltip>

                    <Button asChild variant="outline" size="compact" className="hidden sm:inline-flex">
                      <Link to="/projects/$projectId" params={{ projectId: project.id }}>
                        {project.setupPending ? "Continue" : "Open"}
                        <ArrowUpRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </Button>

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
