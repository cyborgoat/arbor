import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, getRouteApi } from "@tanstack/react-router";
import { useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { graphQuery } from "@/features/graph/queries";
import { projectDetails, projectList, projectSetup } from "@/features/projects/queries";
import { queueStudyGuides } from "@/features/learning/queue-study-guides";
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
  const [initializingQuestions, setInitializingQuestions] = useState<SetupQuestion[] | null>(null);
  const approve = useMutation({
    mutationFn: (input: AcceptProposalInput) => proposals.accept(input),
    onSuccess: (result) => {
      queueStudyGuides(client, projectId, result.createdNodeIds);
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
  if (initializingQuestions) {
    return (
      <InitializeProject
        project={project}
        questions={initializingQuestions}
        onReady={openMap}
        onCancel={() => setInitializingQuestions(null)}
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
        onInitialize={() => setInitializingQuestions(state.questions)}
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
  return <GenerateQuestions project={project} autoStart={Boolean(start)}
    onAutoStart={() => {
      if (start) void navigate({ to: "/projects/$projectId/setup", params: { projectId }, search: {}, replace: true });
    }}
    finishManual={() => finish.mutate(true)} finishing={finish.isPending} finishError={finish.error} />;
}
