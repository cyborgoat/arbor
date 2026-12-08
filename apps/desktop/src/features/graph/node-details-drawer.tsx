import { useRef, useState } from "react";
import { useIsMutating, useMutationState, useQuery } from "@tanstack/react-query";
import { BookOpen, CircleDot, Layers, MoreHorizontal, Sparkles, Trash2, X } from "lucide-react";
import type { Node } from "@/lib/graph.gen";
import { attachments } from "@/lib/attachments-ipc";
import { ActionMenu, ActionMenuItem, ActionMenuSeparator } from "@/components/ui/action-menu";
import { Badge, masteryBadgeClass } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { masteryLabel } from "@/features/learning/mastery";
import { NodeLearning } from "@/features/learning/node-learning";
import { nodeAnswerKey } from "@/features/learning/queries";
import { nodeNoteKey, useSaveNodeNotes } from "./queries";
import { NodeAttachments } from "./node-attachments";

export type NodeDetailsSection = "mastery" | "materials";

interface NodeDetailsDrawerProps {
  projectId: string;
  node: Node;
  isRoot: boolean;
  isCenter: boolean;
  canSetCenter: boolean;
  arranging: boolean;
  arrangementError: Error | null;
  section?: NodeDetailsSection;
  deleting: boolean;
  deleteError: Error | null;
  onSetCenter: () => void;
  onDelete: () => void;
  onClose: () => void;
  onExpand: () => void;
}

export function NodeDetailsDrawer({
  projectId, node, isRoot, isCenter, canSetCenter, arranging, arrangementError, section,
  deleting, deleteError, onSetCenter, onDelete, onClose, onExpand,
}: NodeDetailsDrawerProps) {
  const [activeTab, setActiveTab] = useState<NodeDetailsSection>(section ?? "mastery");
  const latestSave = useMutationState({
    filters: { mutationKey: nodeNoteKey(node.id), exact: true },
    select: (mutation) => mutation.state,
  }).at(-1);
  const latestDraft = typeof latestSave?.variables === "string" ? latestSave.variables : null;
  const [localNotes, setLocalNotes] = useState(latestDraft ?? node.notes ?? "");
  const saveNotes = useSaveNodeNotes(node.id);
  const questionRef = useRef<HTMLHeadingElement>(null);
  const materialsRef = useRef<HTMLHeadingElement>(null);
  const isSaving = latestSave?.status === "pending";
  const isSavingAnswer = useIsMutating({ mutationKey: nodeAnswerKey(node.id) }) > 0;
  const saveError = latestSave?.status === "error" ? latestSave.error : null;

  const attachmentList = useQuery({
    queryKey: ["node-attachments", node.id, projectId],
    queryFn: () => attachments.list({ projectId, nodeId: node.id }),
  });
  const attachmentCount = attachmentList.data?.length ?? 0;

  const handleNotesChange = (value: string) => {
    setLocalNotes(value);
    saveNotes.mutate(value);
  };

  return (
    <Drawer
      open
      swipeDirection="right"
      onOpenChange={(open) => { if (!open) onClose(); }}
    >
      <DrawerContent
        className="data-[swipe-axis=x]:[--drawer-content-width:min(100%,36rem)]"
        initialFocus={() =>
          (section === "materials" ? materialsRef.current : questionRef.current) ?? false
        }
      >
        <header className="flex shrink-0 items-start justify-between gap-3 border-b border-border/80 bg-muted/20 px-5 py-4">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <DrawerTitle className="sr-only">{isRoot ? "Project topic" : "Node details"}</DrawerTitle>
              <Badge variant="muted" className="text-[11px]">
                {isRoot ? "Project topic" : "Question"}
              </Badge>
              {isCenter && (
                <Badge variant="secondary" className="gap-1 text-[11px] text-primary">
                  <CircleDot className="size-3" aria-hidden="true" /> Graph center
                </Badge>
              )}
              <Badge variant="outline" className={`text-[11px] ${masteryBadgeClass(node.masteryLevel)}`}>
                {masteryLabel(node.masteryLevel)}
              </Badge>
            </div>
            <h3 ref={questionRef} tabIndex={-1} className="text-lg font-semibold leading-snug tracking-tight wrap-anywhere text-foreground outline-none">
              {node.question}
            </h3>
            {arranging && <p role="status" className="text-xs text-muted-foreground">Arranging graph…</p>}
            {arrangementError && <p role="alert" className="text-xs font-medium text-destructive">{arrangementError.message}</p>}
            {deleteError && <p role="alert" className="text-xs font-medium text-destructive">{deleteError.message}</p>}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {(!isCenter || !isRoot) && (
              <ActionMenu label="Node actions" icon={<MoreHorizontal className="size-4" aria-hidden="true" />} iconOnly>
                {!isCenter && (
                  <ActionMenuItem onSelect={onSetCenter} disabled={!canSetCenter || deleting}>
                    <CircleDot className="size-4 text-muted-foreground" aria-hidden="true" /> Set as graph center
                  </ActionMenuItem>
                )}
                {!isRoot && (
                  <>
                    <ActionMenuItem onSelect={onExpand} disabled={deleting}>
                      <Sparkles className="size-4 text-primary" aria-hidden="true" /> Expand question
                    </ActionMenuItem>
                    <ActionMenuSeparator />
                    <ActionMenuItem
                      className="text-destructive data-highlighted:bg-destructive/10 data-highlighted:text-destructive"
                      onSelect={onDelete}
                      disabled={arranging || isSaving || isSavingAnswer || deleting}
                    >
                      <Trash2 className="size-4" aria-hidden="true" /> Delete node
                    </ActionMenuItem>
                  </>
                )}
              </ActionMenu>
            )}
            <DrawerClose
              render={
                <Button variant="ghost" size="icon" aria-label="Close node details" title="Close node details" />
              }
            >
              <X className="size-4" aria-hidden="true" />
            </DrawerClose>
          </div>
        </header>

        <Tabs
          value={activeTab}
          onValueChange={(value) => setActiveTab(value as NodeDetailsSection)}
          className="flex min-h-0 flex-1 flex-col gap-0"
        >
          <div className="shrink-0 border-b border-border/75 bg-card px-5 py-2.5">
            <TabsList className="w-full sm:w-auto">
              <TabsTrigger value="mastery">
                <BookOpen className="size-3.5" aria-hidden="true" />
                Mastery
              </TabsTrigger>
              <TabsTrigger value="materials">
                <Layers className="size-3.5" aria-hidden="true" />
                Materials
                {attachmentCount > 0 && (
                  <span className="ml-0.5 rounded-full bg-accent px-1.5 py-0 text-[10px] font-semibold text-primary">
                    {attachmentCount}
                  </span>
                )}
              </TabsTrigger>
            </TabsList>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
            <TabsContent value="mastery" className="mt-0">
              <NodeLearning nodeId={node.id} />
            </TabsContent>

            <TabsContent value="materials" className="mt-0 space-y-6">
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3
                    ref={materialsRef}
                    tabIndex={-1}
                    id="node-materials-notes"
                    className="text-sm font-semibold text-foreground outline-none"
                  >
                    Notes
                  </h3>
                  <span role="status" className="text-xs font-medium text-muted-foreground">
                    {isSaving ? "Saving…" : latestSave?.status === "success" ? "Saved" : ""}
                  </span>
                </div>
                <Textarea
                  id="notes"
                  aria-labelledby="node-materials-notes"
                  aria-invalid={!!saveError}
                  aria-describedby={saveError ? "note-save-error" : undefined}
                  value={localNotes}
                  onChange={(e) => handleNotesChange(e.target.value)}
                  placeholder="Add your personal notes, references, or rough thoughts here…"
                  className="min-h-36 resize-y"
                />
                {saveError && (
                  <div className="space-y-2">
                    <p id="note-save-error" role="alert" className="text-sm text-destructive">{saveError.message}</p>
                    <Button variant="outline" size="compact" onClick={() => saveNotes.mutate(localNotes)}>
                      Retry save
                    </Button>
                  </div>
                )}
              </section>

              <NodeAttachments projectId={projectId} nodeId={node.id} />
            </TabsContent>
          </div>
        </Tabs>
      </DrawerContent>
    </Drawer>
  );
}
