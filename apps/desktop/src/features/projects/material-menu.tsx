import { useState, type ReactElement, type ReactNode } from "react";
import { Copy, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuLabel,
  ContextMenuSeparator, ContextMenuTrigger, openContextMenu,
} from "@/components/ui/context-menu";

function showMenu(target: HTMLElement) {
  const bounds = target.getBoundingClientRect();
  openContextMenu(target, bounds.right - 4, bounds.top + bounds.height / 2);
}

export function MaterialMenu({ label, trigger, children }: {
  label: string;
  trigger: ReactElement;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <ContextMenu onOpenChange={setOpen}>
      <ContextMenuTrigger
        asChild
        onContextMenu={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.defaultPrevented) return;
          if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
            event.preventDefault();
            showMenu(event.currentTarget);
          }
        }}
      >
        {trigger}
      </ContextMenuTrigger>
      {/* Unmount before a dialog takes focus, including in macOS WebKit. */}
      {open && (
        <ContextMenuContent
          aria-label={`Actions for ${label}`}
          className="w-60 [&_[role=menuitem]]:text-[13px] [&_svg]:size-4 [&_svg]:shrink-0"
          onContextMenu={(event) => event.preventDefault()}
          onCloseAutoFocus={(event) => {
            // Leave focus in a newly opened dialog or editor.
            if (document.activeElement?.closest('[role="dialog"], [role="alertdialog"], input')) {
              event.preventDefault();
            }
          }}
        >
          <ContextMenuLabel title={label}>
            <span className="line-clamp-3 wrap-anywhere">{label}</span>
          </ContextMenuLabel>
          <ContextMenuSeparator />
          {children}
        </ContextMenuContent>
      )}
    </ContextMenu>
  );
}

export function MaterialMenuButton({ label }: { label: string }) {
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-haspopup="menu"
      aria-label={`Actions for ${label}`}
      title="File actions (Shift+F10)"
      className="md:opacity-0 md:group-hover/material:opacity-100 md:group-focus-within/material:opacity-100 md:group-data-[state=open]/material:opacity-100"
      onClick={(event) => showMenu(event.currentTarget)}
    >
      <MoreHorizontal className="size-4" aria-hidden="true" />
    </Button>
  );
}

export function CopyMenuItem({ text, children }: { text: string; children: ReactNode }) {
  return (
    <ContextMenuItem onSelect={async () => {
      try {
        await navigator.clipboard.writeText(text);
        toast.success("Copied to clipboard.");
      } catch {
        toast.error("Couldn’t copy to the clipboard.");
      }
    }}>
      <Copy aria-hidden="true" /> {children}
    </ContextMenuItem>
  );
}
