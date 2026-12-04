import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Navigate, getRouteApi } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { graphQuery } from "@/features/graph/queries";
import { projectDetails, projectList, projectSetup } from "@/features/projects/queries";
import { AnswerQuestions } from "@/features/setup/answer-questions";
import { GenerateQuestions } from "@/features/setup/generate-questions";
import { ReviewQuestions } from "@/features/setup/review-questions";
import { projects } from "@/lib/project-ipc";
import { proposals } from "@/lib/proposals-ipc";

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
  const approve = useMutation({
    mutationFn: proposals.accept,
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: projectSetup(projectId).queryKey }),
        client.invalidateQueries({ queryKey: graphQuery(projectId).queryKey }),
      ]);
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
    onError: () => client.invalidateQueries({ queryKey: projectSetup(projectId).queryKey }),
  });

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
  if (state.step === "complete") {
    return <Navigate to="/projects/$projectId" params={{ projectId }} replace />;
  }
  if (state.step === "answers") {
    return <AnswerQuestions project={project} questions={state.questions} finish={() => finish.mutate(false)}
      finishError={finish.error} finishing={finish.isPending} />;
  }
  if (state.proposal) {
    return <ReviewQuestions key={state.proposal.id} project={project} proposal={state.proposal}
      approve={approve.mutate} finishManual={() => finish.mutate(true)} busy={approve.isPending || finish.isPending}
      error={(approve.variables?.proposalId === state.proposal.id ? approve.error : null) ?? finish.error} />;
  }
  return <GenerateQuestions project={project} autoStart={Boolean(start)}
    onAutoStart={() => {
      if (start) void navigate({ to: "/projects/$projectId/setup", params: { projectId }, search: {}, replace: true });
    }}
    finishManual={() => finish.mutate(true)} finishing={finish.isPending} finishError={finish.error} />;
}
