import { useForm } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, Sprout } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { projects } from "@/lib/project-ipc";
import { projectDetails, projectList } from "./queries";

export function CreateProjectForm() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const create = useMutation({
    mutationFn: ({ input, guided }: { input: Parameters<typeof projects.create>[0]; guided: boolean }) =>
      projects.create(input, guided),
    onSuccess: (project) => {
      queryClient.setQueryData(projectDetails(project.id).queryKey, project);
      void queryClient.invalidateQueries({ queryKey: projectList.queryKey });
      const params = { projectId: project.id };
      if (project.setupPending) {
        void navigate({ to: "/projects/$projectId/setup", params, search: { start: true } });
      } else {
        void navigate({ to: "/projects/$projectId", params });
      }
    },
  });

  const form = useForm({
    defaultValues: { title: "", goal: "" },
    onSubmitMeta: { guided: true },
    onSubmit: async ({ value, meta }) => {
      await create.mutateAsync({ input: value, guided: meta.guided }).catch(() => {
        // The mutation owns the error state displayed below.
      });
    },
  });

  return (
    <form
      className="rounded-2xl border border-border bg-card p-5 shadow-sm"
      aria-labelledby="create-title"
      onSubmit={(event) => {
        event.preventDefault();
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        void form.handleSubmit({ guided: submitter?.getAttribute("value") !== "manual" });
      }}
    >
      <h2 id="create-title" className="mb-5 flex items-center gap-2.5 font-semibold">
        <Sprout size={19} className="text-primary" aria-hidden="true" />
        New project
      </h2>
      <fieldset className="flex min-w-0 flex-col gap-4" disabled={create.isPending}>
        <form.Field
          name="title"
          validators={{
            onSubmit: ({ value }) => {
              if (!value.trim()) return "Enter a topic or question.";
              if ([...value.trim()].length > 160) return "Use 160 characters or fewer.";
            },
          }}
        >
          {(field) => {
            const error = field.state.meta.errors[0];
            return (
              <div>
                <label htmlFor="project-title" className="mb-1.5 block text-sm font-semibold">
                  Topic or question
                </label>
                <Input
                  id="project-title"
                  name={field.name}
                  placeholder="How do forests recover after a fire?"
                  autoComplete="off"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  aria-required="true"
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? "title-error" : undefined}
                />
                {error && <p id="title-error" role="alert" className="mt-1 text-sm text-destructive">{error}</p>}
              </div>
            );
          }}
        </form.Field>
        <form.Field
          name="goal"
          validators={{
            onSubmit: ({ value }) => {
              if ([...value.trim()].length > 1000) return "Use 1,000 characters or fewer.";
            },
          }}
        >
          {(field) => {
            const error = field.state.meta.errors[0];
            return (
              <div>
                <label htmlFor="project-goal" className="mb-1.5 block text-sm font-semibold">
                  Learning goal <span className="ml-1 font-normal text-muted-foreground">Optional</span>
                </label>
                <Textarea
                  id="project-goal"
                  name={field.name}
                  rows={2}
                  placeholder="What would you like to be able to explain or do?"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => field.handleChange(event.target.value)}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? "goal-error" : undefined}
                />
                {error && <p id="goal-error" role="alert" className="mt-1 text-sm text-destructive">{error}</p>}
              </div>
            );
          }}
        </form.Field>
        <p className="max-w-[52ch] text-sm text-muted-foreground">
          Guided setup uses your configured AI provider to turn your topic and learning goal into starter questions.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <form.Subscribe selector={(state) => state.isSubmitting}>
            {(submitting) => (
              <Button type="submit" disabled={submitting}>
                {submitting ? "Creating project…" : "Create with AI"}
                <ArrowUpRight size={16} aria-hidden="true" />
              </Button>
            )}
          </form.Subscribe>
          <Button type="submit" value="manual" variant="outline">Create manually</Button>
        </div>
      </fieldset>
      {create.error && <p role="alert" className="mt-3 text-sm text-destructive">{create.error.message}</p>}
    </form>
  );
}
