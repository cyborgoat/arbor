import { ArrowRight, Map, MessageSquareText, Sprout } from "lucide-react";
import type { ReactNode } from "react";
import { Badge, masteryBadgeClass } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollPanel, StickyActionBar } from "@/components/ui/scroll-panel";
import { masteryLabel } from "@/features/learning/mastery";
import { MasteryHelp } from "@/features/learning/mastery-help";
import type { Project } from "@/lib/projects.gen";
import { SetupFrame } from "./setup-frame";

export type SetupSummaryTopic = {
  nodeId: string;
  question: string;
  status: "done" | "skipped" | "error";
  masteryLevel: number | null;
  message?: string;
};

export function SetupSummary({
  project,
  topics,
  incomplete,
  onEnterMap,
}: {
  project: Project;
  topics: SetupSummaryTopic[];
  incomplete: boolean;
  onEnterMap: () => void;
}) {
  const assessed = topics.filter((topic) => topic.status === "done" || topic.status === "skipped").length;
  const failed = topics.filter((topic) => topic.status === "error").length;

  return (
    <SetupFrame
      projectId={project.id}
      project={project.title}
      step={3}
      title="Your learning map is ready"
      description={
        incomplete
          ? "Setup finished. A few starter assessments still need a retry from a node — you can keep exploring meanwhile."
          : "Starter answers are in place. Here’s a quick look at where you stand before you open the map."
      }
    >
      <div className="setup-enter flex min-h-0 flex-1 flex-col">
        <ScrollPanel fill label="Setup summary" className="pr-0.5">
          <div className="space-y-6 pb-2">
            <section
              aria-label="Starter readiness"
              className="overflow-hidden rounded-2xl border border-border/85 bg-card shadow-xs"
            >
              <div className="border-b border-border/80 bg-gradient-to-br from-accent/90 via-card to-card px-5 py-4 sm:px-6">
                <div className="flex items-start gap-3.5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-xs">
                    <Sprout className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-x-2">
                      <p className="text-sm font-semibold text-primary">
                        {assessed} of {topics.length} starter topic{topics.length === 1 ? "" : "s"} ready
                      </p>
                      <MasteryHelp />
                    </div>
                    <p className="text-[15px] leading-relaxed text-muted-foreground">
                      {incomplete
                        ? `${failed} still need attention. Open any node later to reassess.`
                        : "Each topic below is a node on your map. Open one to deepen, reassess, or branch outward."}
                    </p>
                  </div>
                </div>
              </div>

              <ol className="divide-y divide-border/70">
                {topics.map((topic, index) => (
                  <li
                    key={topic.nodeId}
                    className="flex items-start gap-3 px-5 py-3.5 sm:px-6"
                    style={{ animationDelay: `${index * 40}ms` }}
                  >
                    <span
                      className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground"
                      aria-hidden="true"
                    >
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <p className="text-sm font-medium leading-snug wrap-anywhere text-foreground">
                        {topic.question}
                      </p>
                      {topic.status === "error" ? (
                        <p className="text-xs font-medium text-destructive">
                          {topic.message ?? "Assessment did not finish — retry from the node dialog."}
                        </p>
                      ) : topic.masteryLevel != null ? (
                        <Badge variant="outline" className={masteryBadgeClass(topic.masteryLevel)}>
                          {masteryLabel(topic.masteryLevel)}
                        </Badge>
                      ) : (
                        <p className="text-xs text-muted-foreground">Mastery recorded</p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            <section aria-labelledby="setup-next-heading" className="space-y-3">
              <h2 id="setup-next-heading" className="text-sm font-semibold text-foreground">
                How to start
              </h2>
              <ul className="grid gap-2.5 sm:grid-cols-3">
                <Tip
                  icon={<Map className="size-4" aria-hidden="true" />}
                  title="Explore the map"
                  body="Follow prerequisite links from your root to see how topics connect."
                />
                <Tip
                  icon={<MessageSquareText className="size-4" aria-hidden="true" />}
                  title="Open a node"
                  body="Review your answer and assessment history, or choose Study guide to generate a guide for a question."
                />
                <Tip
                  icon={<Sprout className="size-4" aria-hidden="true" />}
                  title="Grow as you go"
                  body="Reassess anytime. Arbor uses your highest assessment unless you set mastery manually."
                />
              </ul>
            </section>
          </div>
        </ScrollPanel>

        <StickyActionBar className="flex flex-wrap items-center gap-3">
          <Button size="default" onClick={onEnterMap}>
            Enter learning map
            <ArrowRight className="size-4" aria-hidden="true" />
          </Button>
          <p className="text-xs text-muted-foreground">
            You can reopen this project from Recent projects anytime.
          </p>
        </StickyActionBar>
      </div>
    </SetupFrame>
  );
}

function Tip({
  icon,
  title,
  body,
}: {
  icon: ReactNode;
  title: string;
  body: string;
}) {
  return (
    <li className="rounded-xl border border-border/80 bg-muted/20 px-3.5 py-3">
      <div className="mb-2 flex items-center gap-2 text-primary">
        {icon}
        <p className="text-sm font-semibold text-foreground">{title}</p>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">{body}</p>
    </li>
  );
}
