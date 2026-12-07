import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function ActionMenu({
  label, title = label, icon, iconOnly, children, disabled,
}: {
  label: string;
  title?: string;
  icon: ReactNode;
  iconOnly?: boolean;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button
          variant="ghost"
          size={iconOnly ? "icon" : "compact"}
          aria-label={label}
          title={title}
          disabled={disabled}
        >
          {icon}
          {!iconOnly && title}
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          collisionPadding={8}
          className="z-60 max-h-(--radix-dropdown-menu-content-available-height) min-w-40 overflow-y-auto rounded-lg border border-border bg-card p-1 text-foreground shadow-md"
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function ActionMenuItem({ className, ...props }: ComponentProps<typeof DropdownMenu.Item>) {
  return (
    <DropdownMenu.Item
      className={cn(
        "flex cursor-default items-center gap-2 rounded px-2.5 py-2 text-sm outline-none data-highlighted:bg-muted data-disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
