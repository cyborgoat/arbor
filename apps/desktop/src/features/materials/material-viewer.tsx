import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, getRouteApi } from "@tanstack/react-router";
import { ArrowLeft, Download, FileText } from "lucide-react";
import { toast } from "sonner";
import { PageChrome } from "@/components/ui/breadcrumbs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { attachments } from "@/lib/attachments-ipc";
import { graphQuery } from "@/features/graph/queries";
import { projectDetails } from "@/features/projects/queries";
import { attachmentKindLabel, isMarkdownFilename, isTextAttachment } from "./attachment-kind";
import { MarkdownContent } from "./markdown-content";

const route = getRouteApi("/projects/$projectId/nodes/$nodeId/materials/$materialId");

export function MaterialViewerPage() {
  const { projectId, nodeId, materialId } = route.useParams();
  const project = useQuery(projectDetails(projectId));
  const graph = useQuery(graphQuery(projectId));
  const node = graph.data?.nodes.find((entry) => entry.id === nodeId);
  const list = useQuery({
    queryKey: ["node-attachments", nodeId, projectId],
    queryFn: () => attachments.list({ projectId, nodeId }),
  });
  const file = list.data?.find((entry) => entry.id === materialId);
  const content = useQuery({
    queryKey: ["attachment-content", projectId, nodeId, materialId],
    enabled: Boolean(file && isTextAttachment(file)),
    queryFn: async () => {
      const response = await attachments.read({
        node: { projectId, nodeId },
        materialId,
      });
      const buffer = Array.isArray(response) ? Uint8Array.from(response).buffer : response;
      return new TextDecoder().decode(buffer);
    },
  });

  const saveCopy = useMutation({
    mutationFn: () => attachments.save({ node: { projectId, nodeId }, materialId }),
    onSuccess: (saved) => {
      if (saved) toast.success("Copy saved.");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const projectTitle = project.data?.title ?? "Project";
  const nodeLabel = node?.question ?? "Node";
  const filename = file?.filename ?? "Material";
  const renderMarkdown = file ? isMarkdownFilename(file.filename) : false;
  const backSearch = { node: nodeId, section: "materials" as const };

  if (list.isError || (list.isSuccess && !file)) {
    return (
      <main className="flex min-h-0 flex-1 flex-col">
        <PageChrome
          breadcrumbs={[
            { label: "Projects", node: <Link to="/projects">Projects</Link> },
            {
              label: projectTitle,
              node: (
                <Link to="/projects/$projectId" params={{ projectId }} search={backSearch}>
                  {projectTitle}
                </Link>
              ),
            },
            { label: "Missing file" },
          ]}
        />
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-4 px-5 py-10">
          <p role="alert" className="text-sm text-destructive">
            {list.error?.message ?? "This attachment is no longer on the node."}
          </p>
          <Button asChild variant="outline" size="compact" className="w-fit">
            <Link to="/projects/$projectId" params={{ projectId }} search={backSearch}>
              <ArrowLeft className="size-3.5" aria-hidden="true" /> Back to node
            </Link>
          </Button>
        </div>
      </main>
    );
  }

  if (file && !isTextAttachment(file)) {
    return (
      <main className="flex min-h-0 flex-1 flex-col">
        <PageChrome
          breadcrumbs={[
            { label: "Projects", node: <Link to="/projects">Projects</Link> },
            {
              label: projectTitle,
              node: (
                <Link to="/projects/$projectId" params={{ projectId }} search={backSearch}>
                  {projectTitle}
                </Link>
              ),
            },
            { label: filename },
          ]}
        />
        <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center gap-4 px-5 py-10">
          <p className="text-sm text-muted-foreground">
            Only text and Markdown attachments open in the reader. Save a copy to open this file elsewhere.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="compact">
              <Link to="/projects/$projectId" params={{ projectId }} search={backSearch}>
                <ArrowLeft className="size-3.5" aria-hidden="true" /> Back to node
              </Link>
            </Button>
            <Button size="compact" disabled={saveCopy.isPending} onClick={() => saveCopy.mutate()}>
              <Download className="size-3.5" aria-hidden="true" />
              {saveCopy.isPending ? "Saving…" : "Save a copy"}
            </Button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col bg-[radial-gradient(120%_80%_at_50%_-10%,color-mix(in_srgb,var(--accent)_55%,transparent),transparent_55%)]">
      <PageChrome
        breadcrumbs={[
          { label: "Projects", node: <Link to="/projects">Projects</Link> },
          {
            label: projectTitle,
            node: (
              <Link to="/projects/$projectId" params={{ projectId }} search={backSearch}>
                {projectTitle}
              </Link>
            ),
          },
          {
            label: nodeLabel,
            node: (
              <Link to="/projects/$projectId" params={{ projectId }} search={backSearch} title={nodeLabel}>
                {nodeLabel}
              </Link>
            ),
          },
          { label: filename },
        ]}
        actions={
          <div className="flex shrink-0 items-center gap-2">
            <Button asChild variant="outline" size="compact">
              <Link to="/projects/$projectId" params={{ projectId }} search={backSearch}>
                <ArrowLeft className="size-3.5" aria-hidden="true" /> Back to node
              </Link>
            </Button>
            <Button
              size="compact"
              variant="ghost"
              disabled={!file || saveCopy.isPending}
              onClick={() => saveCopy.mutate()}
            >
              <Download className="size-3.5" aria-hidden="true" />
              {saveCopy.isPending ? "Saving…" : "Save a copy"}
            </Button>
          </div>
        }
      />

      <article className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-5 py-8 sm:px-8 sm:py-10">
        <header className="mb-8 space-y-3 border-b border-border/70 pb-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="muted" className="gap-1 text-[11px]">
              <FileText className="size-3" aria-hidden="true" />
              {file ? attachmentKindLabel(file) : "Material"}
            </Badge>
          </div>
          <h1 className="arbor-heading-page text-foreground wrap-anywhere">{filename}</h1>
          {node && (
            <p className="text-sm text-muted-foreground">
              From{" "}
              <Link
                to="/projects/$projectId"
                params={{ projectId }}
                search={backSearch}
                className="font-medium text-foreground underline decoration-border underline-offset-3 hover:text-primary hover:decoration-primary"
              >
                {node.question}
              </Link>
            </p>
          )}
        </header>

        {(list.isPending || content.isPending || project.isPending) && (
          <div role="status" aria-label="Loading material" className="space-y-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-[92%]" />
            <Skeleton className="h-4 w-[84%]" />
            <Skeleton className="mt-6 h-32 w-full rounded-xl" />
          </div>
        )}

        {content.isError && (
          <div className="space-y-3 rounded-xl border border-destructive/20 bg-destructive/5 p-4">
            <p role="alert" className="text-sm text-destructive">{content.error.message}</p>
            <Button variant="outline" size="compact" onClick={() => void content.refetch()}>
              Try again
            </Button>
          </div>
        )}

        {content.data !== undefined && (
          renderMarkdown ? (
            <MarkdownContent>{content.data}</MarkdownContent>
          ) : (
            <pre className="rounded-2xl border border-border/80 bg-card/90 p-5 font-mono text-sm leading-7 whitespace-pre-wrap wrap-anywhere shadow-xs">
              {content.data}
            </pre>
          )
        )}
      </article>
    </main>
  );
}
