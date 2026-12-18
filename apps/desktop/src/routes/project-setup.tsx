import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, getRouteApi } from "@tanstack/react-router";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { graphQuery, useSaveGraphLayout } from "@/features/graph/queries";
import { projectDetails, projectList, projectSetup } from "@/features/projects/queries";
import { toast } from "sonner";
import type { PendingSetupAssessment } from "@/features/learning/setup-assessment-queue";
import { AnswerQuestions } from "@/features/setup/answer-questions";
import { GenerateQuestions } from "@/features/setup/generate-questions";
import { InitializeProject } from "@/features/setup/initialize-project";
import { ReviewQuestions } from "@/features/setup/review-questions";
import { projects } from "@/lib/project-ipc";
import { proposals } from "@/lib/proposals-ipc";
import type { AcceptProposalInput } from "@/lib/proposals.gen";
import type { SetupQuestion } from "@/lib/setup.gen";

const route = getRouteApi("/projects/$projectId/setup");

export function ProjectSetupPage() {
  const { projectId } = route.useParams();
  return <ProjectSetupWizard key={projectId} projectId={projectId} />;
}

function ProjectSetupWizard({ projectId }: { projectId: string }) {
  const { start } = route.useSearch();
  const navigate = route.useNavigate();
  const client = useQueryClient();
  const details = useQuery(projectDetails(projectId));
  const setup = useQuery(projectSetup(projectId));
  const [initialization, setInitialization] = useState<{
    questions: SetupQuestion[];
    pending: PendingSetupAssessment[];
  } | null>(null);
  const layout = useSaveGraphLayout(projectId);
  const approve = useMutation({
    mutationFn: (input: AcceptProposalInput) => proposals.accept(input),
    onSuccess: async () => {
      try {
        const graph = await client.fetchQuery({ ...graphQuery(projectId), staleTime: 0 });
        await layout.mutateAsync({ graph, centerNodeId: graph.centerNodeId });
      } catch {
        toast.error("Questions saved. Choose Arrange graph to retry the layout.");
      }
    },
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: projectSetup(projectId).queryKey }),
        client.invalidateQueries({ queryKey: graphQuery(projectId).queryKey }),
      ]);
    },
  });
  const discardPreview = useMutation({
    mutationFn: proposals.discard,
    onSettled: async () => {
      await client.invalidateQueries({ queryKey: projectSetup(projectId).queryKey });
    },
  });
  const finish = useMutation({
    mutationFn: (manual: boolean) => projects.finishSetup(projectId, manual),
    onSuccess: (project) => {
      client.setQueryData(projectDetails(projectId).queryKey, project);
      client.setQueryData(projectSetup(projectId).queryKey, { step: "complete" });
      void client.invalidateQueries({ queryKey: projectList.queryKey });
      void client.invalidateQueries({ queryKey: graphQuery(projectId).queryKey });
    },
    onError: () => {
      void client.invalidateQueries({ queryKey: projectSetup(projectId).queryKey });
    },
  });
  const openMap = useCallback(() => {
    void navigate({ to: "/projects/$projectId", params: { projectId }, replace: true });
  }, [navigate, projectId]);

  const project = details.data;
  const state = setup.data;
  if (!project || !state) {
    const error = details.error ?? setup.error;
    return (
      <main className="mx-auto w-full max-w-[57rem] space-y-3 px-5 py-8">
        {error ? (
          <>
            <p role="alert" className="text-destructive">{error.message}</p>
            <Button variant="outline" onClick={() => { void details.refetch(); void setup.refetch(); }}>Retry setup</Button>
          </>
        ) : <p role="status" className="text-muted-foreground">Opening project setup…</p>}
      </main>
    );
  }
  if (initialization) {
    return (
      <InitializeProject
        project={project}
        questions={initialization.questions}
        pending={initialization.pending}
        onReady={openMap}
        onCancel={() => setInitialization(null)}
      />
    );
  }
  if (state.step === "complete") {
    return <Navigate to="/projects/$projectId" params={{ projectId }} replace />;
  }
  if (state.step === "answers") {
    return (
      <AnswerQuestions
        project={project}
        questions={state.questions}
        onInitialize={(pending) => setInitialization({ questions: state.questions, pending })}
      />
    );
  }
  if (state.proposal) {
    return (
      <ReviewQuestions
        key={state.proposal.id}
        project={project}
        proposal={state.proposal}
        approve={approve.mutate}
        finishManual={() => finish.mutate(true)}
        busy={approve.isPending || finish.isPending}
        backing={discardPreview.isPending}
        onBack={() => discardPreview.mutate(state.proposal!.id)}
        error={
          (approve.variables?.proposalId === state.proposal.id ? approve.error : null)
          ?? (discardPreview.variables === state.proposal.id ? discardPreview.error : null)
          ?? finish.error
        }
      />
    );
  }
  return <GenerateQuestions project={project} promptOnOpen={Boolean(start)}
    onPromptClose={() => {
      if (start) void navigate({ to: "/projects/$projectId/setup", params: { projectId }, search: {}, replace: true });
    }}
    finishManual={() => finish.mutate(true)} finishing={finish.isPending} finishError={finish.error} />;
}
