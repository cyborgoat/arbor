import { useForm } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, Sprout, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAppPreferences } from "@/features/settings/preferences";
import { projects } from "@/lib/project-ipc";
import { projectDetails, projectList } from "./queries";

export function CreateProjectDialog({ onClose }: { onClose: () => void }) {
  const { defaultProjectMode } = useAppPreferences();
  const preferManual = defaultProjectMode === "manual";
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
    <Dialog open onOpenChange={(open) => { if (!open && !create.isPending) onClose(); }}>
      <DialogContent className="max-w-xl overflow-y-auto" onOpenAutoFocus={(event) => {
        event.preventDefault();
        document.getElementById("project-title")?.focus();
      }}>
        <DialogHeader className="flex-row items-center justify-between">
          <DialogTitle className="flex items-center gap-2">
            <Sprout className="size-5 text-primary" aria-hidden="true" /> New project
          </DialogTitle>
          <DialogClose asChild>
            <Button variant="ghost" size="icon-sm" disabled={create.isPending} aria-label="Close">
              <X className="size-4" aria-hidden="true" />
            </Button>
          </DialogClose>
        </DialogHeader>
        <form
          className="p-5"
          onSubmit={(event) => {
            event.preventDefault();
            const submitter = (event.nativeEvent as SubmitEvent).submitter;
            const explicit = submitter?.getAttribute("value");
            const guided = explicit ? explicit !== "manual" : !preferManual;
            void form.handleSubmit({ guided });
          }}
        >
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
                  <div className="space-y-1.5">
                    <Label htmlFor="project-title">Topic or question</Label>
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
                    {error && <p id="title-error" role="alert" className="text-xs font-medium text-destructive">{error}</p>}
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
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <Label htmlFor="project-goal">Learning goal</Label>
                      <Badge variant="muted" className="px-2 py-0 text-[11px] font-normal">Optional</Badge>
                    </div>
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
                    {error && <p id="goal-error" role="alert" className="text-xs font-medium text-destructive">{error}</p>}
                  </div>
                );
              }}
            </form.Field>
            <p className="max-w-[54ch] text-xs leading-relaxed text-muted-foreground">
              Guided setup uses your configured AI provider to turn your topic and learning goal into starter questions.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <form.Subscribe selector={(state) => state.isSubmitting}>
                {(submitting) => (
                  preferManual ? (
                    <>
                      <Button type="submit" value="manual" disabled={submitting}>
                        {submitting ? "Creating project…" : "Create manually"}
                        <ArrowUpRight className="size-4" aria-hidden="true" />
                      </Button>
                      <Button type="submit" value="guided" variant="outline" disabled={submitting}>
                        Create with AI
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button type="submit" value="guided" disabled={submitting}>
                        {submitting ? "Creating project…" : "Create with AI"}
                        <ArrowUpRight className="size-4" aria-hidden="true" />
                      </Button>
                      <Button type="submit" value="manual" variant="outline" disabled={submitting}>
                        Create manually
                      </Button>
                    </>
                  )
                )}
              </form.Subscribe>
            </div>
          </fieldset>
          {create.error && <p role="alert" className="mt-3 text-sm text-destructive">{create.error.message}</p>}
        </form>
      </DialogContent>
    </Dialog>
  );
}
