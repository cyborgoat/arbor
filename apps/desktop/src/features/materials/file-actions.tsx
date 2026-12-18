import { useMutation, useQueryClient } from "@tanstack/react-query";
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
import { buttonVariants } from "@/components/ui/button";
import { flushMaterial } from "@/features/graph/unsaved-edits";
import { invalidateMaterials } from "./material-queries";
import { attachments } from "@/lib/attachments-ipc";
import type { Attachment, AttachmentNode } from "@/lib/attachments.gen";

type FileAction = { file: Attachment; type: "save" | "remove" };

export function useFileAction(node: AttachmentNode, onRemoved: (file: Attachment) => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ file, type }: FileAction) => {
      await flushMaterial(node.nodeId, file.id);
      const item = { node, materialId: file.id };
      if (type === "save") return attachments.save(item);
      await attachments.remove(item);
    },
    onSuccess: async (saved, { file, type }) => {
      if (type === "save") {
        if (saved) toast.success("Copy saved.");
        return;
      }
      onRemoved(file);
      toast.success(`Removed “${file.filename}”.`);
      await invalidateMaterials(client, node.nodeId);
    },
  });
}

export function RemoveFileDialog({ file, onCancel, onRemove }: {
  file: Attachment;
  onCancel: () => void;
  onRemove: () => void;
}) {
  return (
    <AlertDialog open onOpenChange={(open) => { if (!open) onCancel(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove file from node?</AlertDialogTitle>
          <AlertDialogDescription className="wrap-anywhere">
            Remove “{file.filename}” from this node? Copies saved outside Arbor will stay in place.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={onRemove}>
            Remove
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
