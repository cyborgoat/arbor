import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Folder } from "lucide-react";
import { toast } from "sonner";
import {
  CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import { flushMaterial } from "@/features/graph/unsaved-edits";
import { useAddMaterials } from "@/features/materials/material-queries";
import { attachments } from "@/lib/attachments-ipc";
import type { Node as ProjectNode } from "@/lib/graph.gen";
import { explorerDrag, type FileSource } from "./explorer-drag";

type Operation = "create" | "attach" | FileSource;

export function useExplorerFiles(projectId: string, reveal: (nodeId: string) => void, closeMobile: () => void) {
  const router = useRouter();
  const { add, createNote, invalidate } = useAddMaterials();
  const [choosing, chooseFolder] = useState<Operation | null>(null);
  const [target, setTarget] = useState<string>();
  const [drag] = useState(() => explorerDrag(setTarget));
  const report = (error: Error) => toast.error(error.message);

  const move = useMutation({
    mutationFn: async ({ source, destination }: { source: FileSource; destination: ProjectNode }) => {
      await flushMaterial(source.nodeId, source.file.id);
      return attachments.move({
        node: { projectId, nodeId: source.nodeId },
        materialId: source.file.id,
      }, destination.id);
    },
    onSuccess: async (file, { source, destination }) => {
      const nodeId = destination.id;
      reveal(nodeId);
      const to = "/projects/$projectId/nodes/$nodeId/materials/$materialId";
      await invalidate({ projectId, nodeId });
      const current = router.state.matches.find((match) => match.routeId === to);
      const opened = current?.params.nodeId === source.nodeId && current.params.materialId === file.id;
      if (opened) {
        await router.navigate({
          to, params: { projectId, nodeId, materialId: file.id }, search: true, replace: true,
        });
      }
      await invalidate({ projectId, nodeId: source.nodeId });
      toast.success(`Moved “${file.filename}” to “${destination.question}”.`);
    },
    onError: report,
  });
  const busy = move.isPending || add.isPending || createNote.isPending;

  function run(operation: Operation, destination: ProjectNode) {
    chooseFolder(null);
    if (busy) return;
    if (typeof operation !== "string") {
      if (operation.nodeId !== destination.id) move.mutate({ source: operation, destination });
      return;
    }
    reveal(destination.id);
    const node = { projectId, nodeId: destination.id };
    if (operation === "create") createNote.mutate(node, { onSuccess: closeMobile, onError: report });
    else add.mutate(node, { onError: report });
  }

  return { busy, choosing, chooseFolder, run, target, ...drag };
}

export function FolderPicker({ operation, nodes, onChoose, onClose }: {
  operation: Operation;
  nodes: ProjectNode[];
  onChoose: (node: ProjectNode) => void;
  onClose: () => void;
}) {
  const title = operation === "create" ? "New Markdown in…" : operation === "attach"
    ? "Add file to…" : `Move “${operation.file.filename}” to…`;
  return (
    <CommandDialog open title={title} onOpenChange={(open) => { if (!open) onClose(); }}>
      <CommandInput placeholder="Find a question folder…" aria-label="Search folders" />
      <CommandList>
        <CommandEmpty>No matching folders.</CommandEmpty>
        <CommandGroup heading={title}>
          {nodes.map((node) => {
            if (typeof operation !== "string" && node.id === operation.nodeId) return null;
            return (
              <CommandItem key={node.id} value={node.id} keywords={[node.question]} onSelect={() => onChoose(node)}>
                <Folder className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="wrap-anywhere">{node.question}</span>
              </CommandItem>
            );
          })}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
