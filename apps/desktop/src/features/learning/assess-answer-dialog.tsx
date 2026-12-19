import { useMutation } from "@tanstack/react-query";
import { CircleHelp, ClipboardCheck, Paperclip } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { RequestConfirmation } from "@/features/settings/request-confirmation";
import { learning } from "@/lib/learning-ipc";
import { useAssessAnswer, useRecordUnknownAnswer, useSaveAnswer } from "./queries";

export function AssessAnswerDialog({
  nodeId,
  initialText,
  open,
  assessing,
  onOpenChange,
}: {
  nodeId: string;
  initialText: string;
  open: boolean;
  assessing: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const id = useId();
  const [confirming, setConfirming] = useState(false);
  const [text, setText] = useState(initialText);
  const [error, setError] = useState<string | null>(null);
  const save = useSaveAnswer(nodeId);
  const assess = useAssessAnswer(nodeId);
  const unknown = useRecordUnknownAnswer(nodeId);
  const pick = useMutation({
    mutationFn: learning.pickTextFile,
    onSuccess: (file) => {
      if (!file) return;
      setText(file.text);
      setError(null);
    },
    onError: (reason) => setError(reason.message),
  });
  const busy =
    save.isPending || assess.isPending || pick.isPending || unknown.isPending || assessing;
  const canSubmit = Boolean(text.trim()) && !busy;

  async function submit() {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    setError(null);
    try {
      const saved = await save.mutateAsync(trimmed);
      await assess.mutateAsync({
        answerRevision: saved.revision,
        runId: crypto.randomUUID(),
      });
      onOpenChange(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Assessment failed.");
    }
  }

  async function markUnknown() {
    if (busy) return;
    setError(null);
    try {
      await unknown.mutateAsync();
      onOpenChange(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Couldn’t skip this question.");
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy && !next) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Assess your answer</DialogTitle>
          <DialogDescription>
            Explain the topic in your own words, or attach a text or Markdown file, then start the assessment.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 px-5 py-1">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={id}>Your answer</Label>
            <Button
              type="button"
              size="compact"
              variant="outline"
              disabled={busy}
              onClick={() => {
                pick.reset();
                pick.mutate();
              }}
            >
              <Paperclip className="size-3.5" aria-hidden="true" />
              {pick.isPending ? "Opening…" : "Attach text file"}
            </Button>
          </div>
          <Textarea
            id={id}
            value={text}
            disabled={busy}
            onChange={(event) => setText(event.currentTarget.value)}
            placeholder="Explain it in your own words…"
            className="min-h-44 resize-y"
            aria-invalid={Boolean(error)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Assessment uses your configured provider and records mastery automatically.
            </p>
            <Button
              type="button"
              variant="ghost"
              size="compact"
              className="text-muted-foreground hover:text-foreground"
              disabled={busy}
              onClick={() => void markUnknown()}
            >
              <CircleHelp className="size-3.5" aria-hidden="true" />
              {unknown.isPending ? "Skipping…" : "Skip — I don’t know"}
            </Button>
          </div>
          {error && <p role="alert" className="text-xs font-medium text-destructive">{error}</p>}
        </div>

        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline" disabled={busy}>Cancel</Button>
          </DialogClose>
          <Button type="button" disabled={!canSubmit} onClick={() => setConfirming(true)}>
            <ClipboardCheck className="size-3.5" aria-hidden="true" />
            {save.isPending || assess.isPending || assessing ? "Starting…" : "Start assessment"}
          </Button>
        </DialogFooter>
        {confirming && (
          <RequestConfirmation
            request="assessment"
            title="Assess this answer?"
            description="Arbor will send the question and your answer text to your AI provider, then save the assessment and update mastery."
            action="Assess answer"
            onCancel={() => setConfirming(false)}
            onConfirm={() => { setConfirming(false); void submit(); }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
