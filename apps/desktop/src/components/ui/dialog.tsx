import * as DialogPrimitive from "@radix-ui/react-dialog";
import { useRef, type ComponentProps } from "react";
import { cn } from "@/lib/utils";

export const Dialog = DialogPrimitive.Root;
export const DialogClose = DialogPrimitive.Close;
export const DialogTitle = DialogPrimitive.Title;

export function DialogContent({
  className,
  onOpenAutoFocus,
  onCloseAutoFocus,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content>) {
  const previousFocus = useRef<HTMLElement | null>(null);

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/40" />
      <DialogPrimitive.Content
        className={cn(
          "fixed top-1/2 left-1/2 z-50 flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-2xl -translate-1/2 flex-col overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-lg",
          className,
        )}
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          const activeElement = document.activeElement;
          previousFocus.current = activeElement instanceof HTMLElement ? activeElement : null;
          onOpenAutoFocus?.(event);
        }}
        onCloseAutoFocus={(event) => {
          onCloseAutoFocus?.(event);
          if (event.defaultPrevented || !previousFocus.current?.isConnected) return;
          event.preventDefault();
          previousFocus.current.focus({ preventScroll: true });
        }}
        {...props}
      />
    </DialogPrimitive.Portal>
  );
}
