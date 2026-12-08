import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

type ScrollPanelProps = {
  children: ReactNode;
  /** Accessible name for the scroll region. */
  label: string;
  /**
   * Grow to fill a flex parent (`min-h-0 flex-1`) instead of using a viewport-capped max height.
   * Prefer this inside SetupFrame / other h-full layouts.
   */
  fill?: boolean;
  /**
   * Used when `fill` is false. Caps height so chrome + primary actions stay in the first paint.
   */
  maxHeightClassName?: string;
  contentClassName?: string;
  footer?: ReactNode;
} & Omit<ComponentProps<"div">, "children">;

/**
 * Intentional subsection scroller for dense pages: long lists scroll here while
 * surrounding chrome and primary actions stay visible.
 */
export function ScrollPanel({
  children,
  label,
  fill = false,
  maxHeightClassName = "max-h-[min(24rem,calc(100dvh-22rem))]",
  className,
  contentClassName,
  footer,
  ...props
}: ScrollPanelProps) {
  return (
    <div
      className={cn(
        "flex min-h-0 flex-col",
        fill && "flex-1",
        className,
      )}
      {...props}
    >
      <div
        role="region"
        aria-label={label}
        tabIndex={0}
        className={cn(
          "arbor-scroll-panel min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain outline-none focus-visible:ring-2 focus-visible:ring-ring/30",
          fill ? "flex-1" : maxHeightClassName,
          contentClassName,
        )}
      >
        {children}
      </div>
      {footer}
    </div>
  );
}

export function StickyActionBar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "shrink-0 border-t border-border/75 bg-background/90 pt-4 backdrop-blur-sm",
        className,
      )}
    >
      {children}
    </div>
  );
}
