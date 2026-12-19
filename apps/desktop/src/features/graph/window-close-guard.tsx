import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { protectUnsavedEdits, type CloseChoice } from "./unsaved-edits";

export function WindowCloseGuard() {
  const client = useQueryClient();
  const [prompt, setPrompt] = useState<{ resolve: (choice: CloseChoice) => void } | null>(null);

  useEffect(() => {
    const registration = protectUnsavedEdits(client, () =>
      new Promise((resolve) => setPrompt({ resolve }))).catch(console.error);
    return () => { void registration.then((unlisten) => unlisten?.()); };
  }, [client]);

  if (!prompt) return null;
  function choose(choice: CloseChoice) {
    prompt?.resolve(choice);
    setPrompt(null);
  }

  return (
    <AlertDialog open onOpenChange={(open) => { if (!open) choose("cancel"); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Keep tasks running?</AlertDialogTitle>
          <AlertDialogDescription>
            Minimize Arbor to let generation finish in the background. You can check results in Activity when you return.
            Quitting stops unfinished tasks and clears pending reviews.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction className={buttonVariants({ variant: "outline" })} onClick={() => choose("quit")}>
            Quit Arbor
          </AlertDialogAction>
          <AlertDialogAction onClick={() => choose("minimize")}>Keep running</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
