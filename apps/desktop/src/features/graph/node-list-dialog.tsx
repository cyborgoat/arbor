import { useCommandState } from "cmdk";
import { BookOpen, CircleDot, Sprout, X } from "lucide-react";
import { Badge, masteryBadgeClass } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { StudyGuideItem } from "@/features/learning/study-guide-action";
import { masteryLabel } from "@/features/learning/mastery";
import type { Node } from "@/lib/graph.gen";
import { GenerationHint } from "./generation-hint";

interface NodeListDialogProps {
  nodes: Node[];
  guideProjectId?: string;
  rootId: string;
  centerId: string;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
  onClose: () => void;
}

function StudyGuideFooter() {
  const count = useCommandState((state) => state.filtered.count);
  return (
    <footer className="flex shrink-0 items-center justify-between border-t border-divider px-5 py-2 text-xs text-muted-foreground">
      <span>{count} {count === 1 ? "question" : "questions"}</span>
      <span className="flex gap-4" aria-hidden="true">
        <span>↑ ↓ &nbsp;Navigate</span>
        <span>↵ &nbsp;Select</span>
      </span>
    </footer>
  );
}

export function NodeListDialog({
  nodes,
  guideProjectId,
  rootId,
  centerId,
  selectedNodeId,
  onSelectNode,
  onClose,
}: NodeListDialogProps) {
  function selectNode(nodeId: string) {
    onSelectNode(nodeId);
    onClose();
  }

  if (guideProjectId) {
    return (
      <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
        <DialogContent className="rounded-[22px]">
          <Command label="Study guides" className="min-h-0">
            <header className="flex shrink-0 items-center gap-2 pt-3 pr-4 pb-2.5 pl-5">
              <BookOpen className="size-5" aria-hidden="true" />
              <DialogTitle className="flex-1 text-lg tracking-tight">Study guides</DialogTitle>
              <DialogClose asChild>
                <Button variant="ghost" size="icon" aria-label="Close study guides">
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </DialogClose>
            </header>
            <CommandInput
              autoFocus
              aria-label="Search for a study guide"
              placeholder="Search questions…"
              wrapperClassName="mx-5 h-9 rounded-xl border border-transparent bg-muted focus-within:border-input"
              className="h-full min-w-0"
            />
            <CommandList className="mt-2 scroll-py-1 px-2 pt-0 pb-2">
              <CommandEmpty>No matching questions.</CommandEmpty>
              {nodes.map((node) => (
                <StudyGuideItem
                  key={node.id}
                  projectId={guideProjectId}
                  nodeId={node.id}
                  question={node.question}
                  onShowProgress={() => selectNode(node.id)}
                />
              ))}
            </CommandList>
            <div className="mx-5 empty:hidden">
              <GenerationHint projectId={guideProjectId} />
            </div>
            <StudyGuideFooter />
          </Command>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <CommandDialog open onOpenChange={(open) => { if (!open) onClose(); }} title="Find nodes">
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
                onSelect={() => selectNode(node.id)}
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
