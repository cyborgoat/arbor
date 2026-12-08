import { useRef, useState } from "react";
import { useIsMutating, useQuery } from "@tanstack/react-query";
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
import { masteryLabel } from "@/features/learning/mastery";
import { NodeLearning } from "@/features/learning/node-learning";
import { nodeAnswerKey } from "@/features/learning/queries";
import { NodeAttachments } from "./node-attachments";

export type NodeDetailsSection = "mastery" | "materials";

interface NodeDetailsDrawerProps {
  projectId: string;
  node: Node;
  goal?: string | null;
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
  projectId, node, goal, isRoot, isCenter, canSetCenter, arranging, arrangementError, section,
  deleting, deleteError, onSetCenter, onDelete, onClose, onExpand,
}: NodeDetailsDrawerProps) {
  const [activeTab, setActiveTab] = useState<NodeDetailsSection>(section ?? "mastery");
  const questionRef = useRef<HTMLHeadingElement>(null);
  const materialsRef = useRef<HTMLHeadingElement>(null);
  const isSavingAnswer = useIsMutating({ mutationKey: nodeAnswerKey(node.id) }) > 0;

  const attachmentList = useQuery({
    queryKey: ["node-attachments", node.id, projectId],
    queryFn: () => attachments.list({ projectId, nodeId: node.id }),
  });
  const attachmentCount = attachmentList.data?.length ?? 0;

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
        <Tabs
          value={activeTab}
          onValueChange={(value) => setActiveTab(value as NodeDetailsSection)}
          className="flex min-h-0 flex-1 flex-col gap-0"
        >
          <header className="shrink-0 space-y-3.5 border-b border-border/70 px-5 pt-4 pb-3">
            <div className="flex items-start justify-between gap-3">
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
                  {node.manualMasteryLevel !== null && (
                    <Badge variant="muted" className="text-[11px]" title="Manually adjusted mastery level">
                      Manual
                    </Badge>
                  )}
                </div>
                <h3 ref={questionRef} tabIndex={-1} className="text-lg font-semibold leading-snug tracking-tight wrap-anywhere text-foreground outline-none">
                  {node.question}
                </h3>
                {goal && (
                  <div className="pt-0.5">
                    <p className="text-[11px] font-medium text-muted-foreground">Learning goal</p>
                    <p className="mt-0.5 text-xs leading-relaxed whitespace-pre-wrap wrap-anywhere text-foreground/80">
                      {goal}
                    </p>
                  </div>
                )}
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
                          disabled={arranging || isSavingAnswer || deleting}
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
            </div>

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
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5">
            <TabsContent value="mastery" className="mt-0">
              <NodeLearning nodeId={node.id} />
            </TabsContent>

            <TabsContent value="materials" className="mt-0">
              <h3
                ref={materialsRef}
                tabIndex={-1}
                className="sr-only outline-none"
              >
                Materials
              </h3>
              <NodeAttachments projectId={projectId} nodeId={node.id} />
            </TabsContent>
          </div>
        </Tabs>
      </DrawerContent>
    </Drawer>
  );
}
