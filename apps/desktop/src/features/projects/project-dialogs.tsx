import { useState, type FormEvent } from "react";
import { Check, X } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ProjectSummary } from "@/lib/projects.gen";
import { useDeleteProject, useUpdateProject } from "./queries";

export function EditProjectDialog({
  project,
  onClose,
}: {
  project: Pick<ProjectSummary, "id" | "title" | "goal"> | null;
  onClose: () => void;
}) {
  if (!project) return null;
  return <EditProjectForm key={project.id} project={project} onClose={onClose} />;
}

function EditProjectForm({
  project,
  onClose,
}: {
  project: Pick<ProjectSummary, "id" | "title" | "goal">;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(project.title);
  const [goal, setGoal] = useState(project.goal ?? "");
  const [validationError, setValidationError] = useState<string | null>(null);
  const update = useUpdateProject();

  function submit(event: FormEvent) {
    event.preventDefault();
    const trimmedTitle = title.trim();
    const trimmedGoal = goal.trim();
    if (!trimmedTitle) {
      setValidationError("Enter a topic or question.");
      return;
    }
    if ([...trimmedTitle].length > 160) {
      setValidationError("Use 160 characters or fewer for the title.");
      return;
    }
    if ([...trimmedGoal].length > 1000) {
      setValidationError("Use 1,000 characters or fewer for the learning goal.");
      return;
    }
    setValidationError(null);
    update.mutate(
      { id: project.id, title: trimmedTitle, goal: trimmedGoal || null },
      {
        onSuccess: (saved) => {
          toast.success(`Updated “${saved.title}”.`);
          onClose();
        },
      },
    );
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !update.isPending) onClose(); }}>
      <DialogContent
        className="max-w-lg"
        onOpenAutoFocus={(event) => {
          const target = event.currentTarget;
          const input = target instanceof HTMLElement ? target.querySelector<HTMLElement>("[data-initial-focus]") : null;
          if (input) {
            event.preventDefault();
            input.focus();
          }
        }}
      >
        <DialogHeader className="flex-row items-center justify-between space-y-0">
          <DialogTitle>Edit project</DialogTitle>
          <DialogClose asChild>
            <Button variant="ghost" size="icon-sm" disabled={update.isPending} aria-label="Close">
              <X className="size-4" aria-hidden="true" />
            </Button>
          </DialogClose>
        </DialogHeader>
        <form onSubmit={submit}>
          <fieldset disabled={update.isPending} className="space-y-4 px-5 py-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-project-title">Project title</Label>
              <Input
                id="edit-project-title"
                data-initial-focus
                value={title}
                maxLength={160}
                onChange={(event) => {
                  setTitle(event.target.value);
                  setValidationError(null);
                }}
                placeholder="Topic or question"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Label htmlFor="edit-project-goal">Learning goal</Label>
                <Badge variant="muted" className="px-2 py-0 text-[11px] font-normal">Optional</Badge>
              </div>
              <Textarea
                id="edit-project-goal"
                rows={3}
                maxLength={1000}
                value={goal}
                onChange={(event) => {
                  setGoal(event.target.value);
                  setValidationError(null);
                }}
                placeholder="What would you like to be able to explain or do?"
              />
            </div>

            {(validationError ?? update.error?.message) && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {validationError ?? update.error?.message}
              </p>
            )}
          </fieldset>

          <DialogFooter>
            <Button variant="outline" size="compact" disabled={update.isPending} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="compact" disabled={update.isPending || !title.trim()}>
              <Check aria-hidden="true" />
              {update.isPending ? "Saving…" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteProjectDialog({
  project,
  onClose,
  onDeleted,
}: {
  project: Pick<ProjectSummary, "id" | "title"> | null;
  onClose: () => void;
  onDeleted?: (deletedId: string) => void;
}) {
  const remove = useDeleteProject();

  return (
    <AlertDialog open={Boolean(project)} onOpenChange={(open) => { if (!open && !remove.isPending) onClose(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this project?</AlertDialogTitle>
          <AlertDialogDescription>
            {project
              ? `“${project.title}” and its questions in this project will be permanently deleted. Any questions shared with other projects will be preserved.`
              : "This project will be permanently deleted."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {remove.error && (
          <p role="alert" className="text-xs font-medium text-destructive">{remove.error.message}</p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className={buttonVariants({ variant: "destructive" })}
            disabled={remove.isPending}
            onClick={(event) => {
              if (!project) return;
              event.preventDefault();
              remove.mutate(project.id, {
                onSuccess: () => {
                  toast.success(`Deleted “${project.title}”.`);
                  onDeleted?.(project.id);
                  onClose();
                },
              });
            }}
          >
            {remove.isPending ? "Deleting…" : "Delete project"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
