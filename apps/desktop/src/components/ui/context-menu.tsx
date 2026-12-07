import * as ContextMenuPrimitive from "@radix-ui/react-context-menu";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const ContextMenu = ContextMenuPrimitive.Root;
export const ContextMenuTrigger = ContextMenuPrimitive.Trigger;

export function ContextMenuContent({ className, ...props }: ComponentProps<typeof ContextMenuPrimitive.Content>) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.Content
        collisionPadding={8}
        className={cn(
          "z-60 max-h-(--radix-context-menu-content-available-height) min-w-44 overflow-y-auto rounded-lg border border-border bg-card p-1 text-foreground shadow-md",
          className,
        )}
        {...props}
      />
    </ContextMenuPrimitive.Portal>
  );
}

export function ContextMenuItem({ className, ...props }: ComponentProps<typeof ContextMenuPrimitive.Item>) {
  return (
    <ContextMenuPrimitive.Item
      className={cn(
        "flex cursor-default items-center gap-2 rounded px-2.5 py-2 text-sm outline-none data-highlighted:bg-muted data-disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export function ContextMenuSeparator() {
  return <ContextMenuPrimitive.Separator className="mx-1 my-1 h-px bg-border" />;
}
