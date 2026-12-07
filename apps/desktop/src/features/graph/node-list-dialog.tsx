import { CircleDot, Sprout } from "lucide-react";
import { Badge, masteryBadgeClass } from "@/components/ui/badge";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { masteryLabel } from "@/features/learning/mastery";
import type { Node } from "@/lib/graph.gen";

interface NodeListDialogProps {
  nodes: Node[];
  rootId: string;
  centerId: string;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
  onClose: () => void;
}

export function NodeListDialog({
  nodes,
  rootId,
  centerId,
  selectedNodeId,
  onSelectNode,
  onClose,
}: NodeListDialogProps) {
  return (
    <CommandDialog
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Find nodes"
    >
      <CommandInput placeholder="Search questions and notes…" aria-label="Search nodes and notes" />
      <CommandList>
        <CommandEmpty>No matching nodes.</CommandEmpty>
        <CommandGroup heading={`Nodes (${nodes.length})`}>
          {nodes.map((node) => {
            const isCenter = node.id === centerId;
            const isRoot = node.id === rootId;
            const isSelected = node.id === selectedNodeId;
            return (
              <CommandItem
                key={node.id}
                value={`${node.question} ${node.notes ?? ""}`}
                onSelect={() => {
                  onSelectNode(node.id);
                  onClose();
                }}
                aria-current={isSelected ? "true" : undefined}
                className="flex items-start justify-between gap-3 py-2.5"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    {isCenter ? (
                      <CircleDot className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                    ) : isRoot ? (
                      <Sprout className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                    ) : null}
                    <span className="truncate font-medium text-foreground">{node.question}</span>
                  </div>
                  {node.notes && (
                    <p className="line-clamp-1 text-xs text-muted-foreground">{node.notes}</p>
                  )}
                </div>
                <Badge
                  variant="outline"
                  className={`shrink-0 text-[11px] ${masteryBadgeClass(node.masteryLevel)}`}
                >
                  {masteryLabel(node.masteryLevel)}
                </Badge>
              </CommandItem>
            );
          })}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
