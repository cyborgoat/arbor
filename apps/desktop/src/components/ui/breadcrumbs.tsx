import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type BreadcrumbItem = {
  label: string;
  /** A typed router link for an ancestor page. */
  node?: ReactNode;
};

export function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="-ml-1.5 flex min-w-0 items-center text-[13px] leading-5">
        {items.map(({ label, node }, index) => {
          const current = index === items.length - 1;
          return (
            <li
              key={index}
              className={cn(
                "flex min-w-0 items-center",
                !current && index === 0 && "shrink-0",
                !current && index > 0 && "max-w-[38%] shrink-0",
              )}
            >
              {index > 0 && (
                <span aria-hidden="true" className="mx-1 shrink-0 select-none text-foreground/30">/</span>
              )}
              {current || !node ? (
                <span
                  aria-current={current ? "page" : undefined}
                  title={label}
                  className="min-w-0 truncate px-1.5 font-semibold tracking-[-0.01em] text-foreground"
                >
                  {label}
                </span>
              ) : (
                <span className="min-w-0" title={label}>
                  {node}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function HeaderBar({ className, ...props }: ComponentProps<"header">) {
  return (
    <header
      className={cn("flex h-14 min-w-0 shrink-0 items-center gap-3 border-b border-divider px-4", className)}
      {...props}
    />
  );
}

export function PageChrome({
  breadcrumbs,
  leading,
  detail,
  actions,
  className,
}: {
  breadcrumbs: BreadcrumbItem[];
  leading?: ReactNode;
  detail?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <HeaderBar className={cn("sticky top-0 z-20 bg-background", className)}>
      {leading}
      {leading && <span aria-hidden="true" className="h-4 w-px shrink-0 bg-foreground/10" />}
      <div className="min-w-0 flex-1">
        <Breadcrumbs items={breadcrumbs} />
        {detail}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </HeaderBar>
  );
}
