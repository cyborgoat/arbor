import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-sm text-[13px] leading-5 font-medium whitespace-nowrap outline-none select-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&>svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary/80",
        secondary: "bg-secondary text-secondary-foreground hover:bg-accent active:bg-border data-[state=open]:bg-border",
        outline: "border bg-card text-foreground hover:border-input hover:bg-muted active:bg-accent data-[state=open]:border-input data-[state=open]:bg-muted",
        ghost: "text-muted-foreground hover:bg-muted hover:text-foreground active:bg-accent data-[state=open]:bg-accent data-[state=open]:text-foreground",
        destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90 active:bg-destructive/80",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 gap-2 px-3.5",
        sm: "h-8 px-3",
        compact: "h-8 px-2.5",
        icon: "size-8",
        "icon-sm": "size-7 rounded-[6px]",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export function Button({
  className,
  variant,
  size,
  asChild = false,
  type = "button",
  ...props
}: ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="button"
      type={asChild ? undefined : type}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export function IconButton({
  label,
  hint = label,
  size = "icon",
  variant = "ghost",
  ...props
}: Omit<ComponentProps<typeof Button>, "size" | "aria-label"> & {
  label: string;
  hint?: string;
  size?: "icon" | "icon-sm";
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant={variant} size={size} aria-label={label} {...props} />
      </TooltipTrigger>
      <TooltipContent side="bottom" className="wrap-anywhere">{hint}</TooltipContent>
    </Tooltip>
  );
}
