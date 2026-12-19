import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, RotateCw, Sparkles, Sprout } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ScrollPanel, StickyActionBar } from "@/components/ui/scroll-panel";
import { projectSetup } from "@/features/projects/queries";
import { RequestConfirmation } from "@/features/settings/request-confirmation";
import { providerSettingsQuery } from "@/features/settings/request-queries";
import { ProviderSettingsPanel } from "@/features/settings/provider-settings";
import { proposals, ProposalRequestError } from "@/lib/proposals-ipc";
import type { Project } from "@/lib/projects.gen";
import { cn } from "@/lib/utils";
import { SetupFrame } from "./setup-frame";

export function GenerateQuestions({ project, promptOnOpen, onPromptClose, finishManual, finishing, finishError }: {
  project: Project;
  promptOnOpen: boolean;
  onPromptClose: () => void;
  finishManual: () => void;
  finishing: boolean;
  finishError: Error | null;
}) {
  const client = useQueryClient();
  const provider = useQuery(providerSettingsQuery);
  const [editProvider, setEditProvider] = useState(false);
  const [confirming, setConfirming] = useState(promptOnOpen);
  const mutationKey = ["generate-setup-questions", project.id];
  const latest = useMutationState({
    filters: { mutationKey, exact: true },
    select: (mutation) => mutation.state,
  }).at(-1);
  const { mutate: start } = useMutation({
    mutationKey,
    mutationFn: (runId: string) => proposals.startSetup(project.id, runId),
    onSettled: () => client.invalidateQueries({ queryKey: projectSetup(project.id).queryKey }),
  });
  const cancel = useMutation({ mutationFn: proposals.cancel });
  const running = latest?.status === "pending";
  const runId = typeof latest?.variables === "string" ? latest.variables : null;
  const needsProvider = provider.data === null || editProvider;
  const failure = latest?.status === "error" ? latest.error : null;
  const wasCancelled = failure instanceof ProposalRequestError
    && failure.reason.code === "provider" && failure.reason.detail === "cancelled";

  function closePrompt() {
    setConfirming(false);
    onPromptClose();
  }

  function generate() {
    closePrompt();
    if (running || finishing || !provider.data) return;
    cancel.reset();
    start(crypto.randomUUID());
  }

  const failureMessage = cancel.error ?? finishError ?? provider.error ?? (!wasCancelled ? failure : null);

  return (
    <SetupFrame
      projectId={project.id}
      project={project.title}
      step={0}
      title={needsProvider ? "Connect an AI provider" : running ? "Creating your questions" : "Generate starter questions"}
      description={needsProvider
        ? "Connect a model to turn your topic and learning goal into a set of questions you can review."
        : "Arbor finds the questions that will help you build an explanation of your topic."}
    >
      {needsProvider ? (
        <div className="flex min-h-0 max-w-[40rem] flex-1 flex-col">
          <ScrollPanel fill label="Provider settings">
            <ProviderSettingsPanel onSaved={() => { setEditProvider(false); setConfirming(true); }} />
          </ScrollPanel>
          <StickyActionBar>
            <Button variant="outline" onClick={finishManual} disabled={finishing}>
              <Pencil aria-hidden="true" /> {finishing ? "Opening project…" : "Continue manually"}
            </Button>
          </StickyActionBar>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          <Card className="shrink-0">
            <CardContent className="space-y-5 pt-6">
              <div className="flex min-w-0 items-start gap-4">
                <span
                  className={cn(
                    "relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-accent text-primary",
                    running && "setup-sprout-shine",
                  )}
                >
                  <Sprout className="relative z-10 size-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Project topic</p>
                  <p className="mt-1 text-lg font-semibold wrap-anywhere">{project.title}</p>
                  {project.goal && <p className="mt-1 text-sm wrap-anywhere text-muted-foreground">{project.goal}</p>}
                </div>
              </div>

              {running && (
                <div className="space-y-2.5">
                  <div className="setup-progress h-1.5 overflow-hidden rounded-full bg-accent" role="progressbar" aria-label="Generating starter questions">
                    <div className="h-full w-2/5 rounded-full bg-primary" />
                  </div>
                  <p role="status" className="text-sm text-muted-foreground">
                    {cancel.isPending || cancel.isSuccess ? "Cancelling generation…" : "Generating starter questions… You’ll review them next."}
                  </p>
                </div>
              )}

              {provider.isPending && <p role="status" className="text-sm text-muted-foreground">Checking provider settings…</p>}
              {wasCancelled && <p role="status" className="text-sm text-muted-foreground">Generation cancelled.</p>}

              {running ? (
                <Button
                  variant="outline"
                  onClick={() => { if (runId) cancel.mutate(runId); }}
                  disabled={!runId || cancel.isPending || cancel.isSuccess}
                >
                  Cancel generation
                </Button>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {provider.data && (
                    <>
                      <Button onClick={() => setConfirming(true)} disabled={finishing}>
                        {failure ? <RotateCw className="size-4" aria-hidden="true" /> : <Sparkles className="size-4" aria-hidden="true" />}
                        {failure ? "Try again" : "Generate questions"}
                      </Button>
                      <Button variant="outline" onClick={() => setEditProvider(true)} disabled={finishing}>
                        <Pencil aria-hidden="true" /> Edit provider
                      </Button>
                    </>
                  )}
                  {provider.error && <Button onClick={() => void provider.refetch()}>Retry provider settings</Button>}
                </div>
              )}
            </CardContent>
          </Card>
          {failureMessage && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{failureMessage.message}</p>}
          {!running && (
            <StickyActionBar className="mt-auto">
              <Button variant="outline" onClick={finishManual} disabled={finishing}>
                <Pencil aria-hidden="true" /> {finishing ? "Opening project…" : "Continue manually"}
              </Button>
            </StickyActionBar>
          )}
        </div>
      )}
      {confirming && provider.data && !needsProvider && !running && (
        <RequestConfirmation
          request="generation"
          title="Generate starter questions?"
          subject={project.title}
          description="Arbor will send your topic and any learning goal to your AI provider. You can review the questions before adding them."
          action="Generate questions"
          onCancel={closePrompt}
          onConfirm={generate}
        />
      )}
    </SetupFrame>
  );
}
