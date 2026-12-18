import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Check, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { ScrollPanel } from "@/components/ui/scroll-panel";
import { graphQuery } from "@/features/graph/queries";
import {
  type PendingSetupAssessment,
  freshAssessmentTarget,
  runSetupAssessments,
  syncLearningCache,
} from "@/features/learning/setup-assessment-queue";
import { projectDetails, projectList, projectSetup } from "@/features/projects/queries";
import { learning } from "@/lib/learning-ipc";
import { projects } from "@/lib/project-ipc";
import type { Project } from "@/lib/projects.gen";
import type { SetupQuestion } from "@/lib/setup.gen";
import { SetupFrame } from "./setup-frame";
import { SetupSummary, type SetupSummaryTopic } from "./setup-summary";

type ItemStatus = "queued" | "assessing" | "done" | "error" | "skipped";

type ProgressItem = {
  nodeId: string;
  question: string;
  status: ItemStatus;
  masteryLevel: number | null;
  message?: string;
};

export function InitializeProject({
  project,
  questions,
  pending,
  onReady,
  onCancel,
}: {
  project: Project;
  questions: SetupQuestion[];
  pending: PendingSetupAssessment[];
  onReady: () => void;
  onCancel: () => void;
}) {
  const client = useQueryClient();
  const [items, setItems] = useState<ProgressItem[]>(() =>
    questions.map((question) => ({
      nodeId: question.nodeId,
      question: question.question,
      status: "queued",
      masteryLevel: null,
    })),
  );
  const [phase, setPhase] = useState<"building" | "assessing" | "ready" | "failed" | "partial">("building");
  const [error, setError] = useState<string | null>(null);
  const [finishedSetup, setFinishedSetup] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    void (async () => {
      try {
        setPhase("building");
        const pendingIds = new Set(pending.map((item) => item.nodeId));
        const skippedLevels = new Map<string, number>();
        for (const question of questions) {
          if (pendingIds.has(question.nodeId)) continue;
          const record = await learning.get(question.nodeId);
          skippedLevels.set(question.nodeId, record.answer.masteryLevel);
        }
        if (skippedLevels.size > 0) {
          setItems((current) =>
            current.map((item) => {
              const masteryLevel = skippedLevels.get(item.nodeId);
              return masteryLevel === undefined
                ? item
                : { ...item, status: "skipped", masteryLevel };
            }),
          );
        }

        const finished = await projects.finishSetup(project.id, false);
        setFinishedSetup(true);
        client.setQueryData(projectDetails(project.id).queryKey, finished);
        void client.invalidateQueries({ queryKey: projectList.queryKey });
        void client.invalidateQueries({ queryKey: graphQuery(project.id).queryKey });

        setPhase("assessing");
        let failed = 0;
        await runSetupAssessments(pending, async (item) => {
          setItems((current) =>
            current.map((entry) =>
              entry.nodeId === item.nodeId
                ? { ...entry, status: "assessing", message: undefined }
                : entry,
            ),
          );
          try {
            const target = await freshAssessmentTarget(item.nodeId);
            if (target === "empty") {
              failed += 1;
              setItems((current) =>
                current.map((entry) =>
                  entry.nodeId === item.nodeId
                    ? { ...entry, status: "error", message: "No saved answer to assess." }
                    : entry,
                ),
              );
              return;
            }
            if (target === "skip") {
              const record = await learning.get(item.nodeId);
              setItems((current) =>
                current.map((entry) =>
                  entry.nodeId === item.nodeId
                    ? {
                        ...entry,
                        status: "skipped",
                        masteryLevel: record.answer.masteryLevel,
                      }
                    : entry,
                ),
              );
              return;
            }
            if (target.answerRevision !== item.answerRevision) {
              throw new Error("Answer changed after confirmation. Assess it again from the node.");
            }
            await learning.assess({
              nodeId: target.nodeId,
              answerRevision: target.answerRevision,
              runId: crypto.randomUUID(),
            });
            await syncLearningCache(client, target.nodeId);
            const record = await learning.get(target.nodeId);
            setItems((current) =>
              current.map((entry) =>
                entry.nodeId === item.nodeId
                  ? {
                      ...entry,
                      status: "done",
                      masteryLevel: record.answer.masteryLevel,
                    }
                  : entry,
              ),
            );
          } catch (reason) {
            failed += 1;
            const message = reason instanceof Error ? reason.message : "Assessment failed.";
            setItems((current) =>
              current.map((entry) =>
                entry.nodeId === item.nodeId
                  ? { ...entry, status: "error", message }
                  : entry,
              ),
            );
          }
        });
        await client.invalidateQueries({ queryKey: graphQuery(project.id).queryKey });

        client.setQueryData(projectSetup(project.id).queryKey, { step: "complete" });
        if (failed > 0) {
          setPhase("partial");
          setError(
            failed === pending.length
              ? "Assessments did not finish. You can open the map and retry from each node."
              : `${failed} assessment${failed === 1 ? "" : "s"} failed. You can open the map anyway.`,
          );
          return;
        }
        setPhase("ready");
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : "Could not initialize the project.";
        setError(message);
        setPhase("failed");
        void client.invalidateQueries({ queryKey: projectSetup(project.id).queryKey });
      }
    })();
  }, [client, project.id, questions, pending]);

  const doneCount = items.filter((item) =>
    item.status === "done" || item.status === "skipped",
  ).length;
  const percent = items.length > 0
    ? Math.round((items.filter((item) => item.status !== "queued" && item.status !== "assessing").length / items.length) * 100)
    : 0;

  function openMap() {
    client.setQueryData(projectSetup(project.id).queryKey, { step: "complete" });
    onReady();
  }

  if (phase === "ready" || phase === "partial") {
    const topics: SetupSummaryTopic[] = items.map((item) => ({
      nodeId: item.nodeId,
      question: item.question,
      status: item.status === "error" ? "error" : item.status === "skipped" ? "skipped" : "done",
      masteryLevel: item.masteryLevel,
      message: item.message,
    }));
    return (
      <SetupSummary
        project={project}
        topics={topics}
        incomplete={phase === "partial"}
        onEnterMap={openMap}
      />
    );
  }

  const title = phase === "building"
    ? "Building your learning map"
    : phase === "failed"
      ? "Initialization paused"
      : "Assessing starter answers";

  return (
    <SetupFrame
      projectId={project.id}
      project={project.title}
      step={2}
      title={title}
      description={
        phase === "failed"
          ? "Something went wrong while finishing setup. You can go back and try again."
          : "Arbor is finishing your project and assessing each starter answer. This may take a moment."
      }
    >
      <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <CardContent className="flex min-h-0 flex-1 flex-col gap-4 pt-5">
          <div className="flex shrink-0 items-start gap-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-primary">
              {phase === "failed" ? (
                <AlertCircle className="size-5" aria-hidden="true" />
              ) : (
                <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <Progress value={percent} aria-label="Initialization progress" className="max-w-56" />
                <p role="status" className="text-xs font-semibold text-muted-foreground tabular-nums">
                  {doneCount} of {items.length} ready
                </p>
              </div>
              {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
              {phase === "failed" && !finishedSetup && (
                <Button variant="outline" size="compact" onClick={onCancel}>
                  Back to answers
                </Button>
              )}
              {phase === "failed" && finishedSetup && (
                <Button size="compact" onClick={openMap}>
                  Open learning map anyway
                </Button>
              )}
            </div>
          </div>
          <ScrollPanel fill label="Initialization status">
            <ol className="space-y-2 pr-1">
              {items.map((item) => (
                <li
                  key={item.nodeId}
                  className="flex items-start gap-3 rounded-xl border border-border/80 bg-muted/25 px-3 py-2.5"
                >
                  <StatusIcon status={item.status} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-snug wrap-anywhere text-foreground">
                      {item.question}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {statusLabel(item)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </ScrollPanel>
        </CardContent>
      </Card>
    </SetupFrame>
  );
}

function StatusIcon({ status }: { status: ItemStatus }) {
  if (status === "done" || status === "skipped") {
    return (
      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
        <Check className="size-3" aria-hidden="true" />
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-destructive/15 text-destructive">
        <AlertCircle className="size-3.5" aria-hidden="true" />
      </span>
    );
  }
  if (status === "assessing") {
    return <LoaderCircle className="mt-0.5 size-5 shrink-0 animate-spin text-primary" aria-hidden="true" />;
  }
  return <LoaderCircle className="mt-0.5 size-5 shrink-0 animate-spin text-muted-foreground/70" aria-hidden="true" />;
}

function statusLabel(item: ProgressItem) {
  switch (item.status) {
    case "queued":
      return "Waiting…";
    case "assessing":
      return "Assessing answer…";
    case "done":
      return "Assessed";
    case "skipped":
      return "Already assessed";
    case "error":
      return item.message ?? "Assessment failed";
  }
}
