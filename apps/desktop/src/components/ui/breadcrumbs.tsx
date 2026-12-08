import { Fragment, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export type BreadcrumbItem = {
  label: string;
  /** When set, replaces the plain label (use a typed `Link`). */
  node?: ReactNode;
};

export function Breadcrumbs({
  items,
  className,
}: {
  items: BreadcrumbItem[];
  className?: string;
}) {
  return (
    <nav aria-label="Breadcrumb" className={cn("min-w-0", className)}>
      <ol className="flex min-w-0 flex-wrap items-center gap-1 text-sm text-muted-foreground">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <Fragment key={`${item.label}-${index}`}>
              {index > 0 && (
                <li aria-hidden="true" className="text-muted-foreground/70">
                  <ChevronRight className="size-3.5" />
                </li>
              )}
              <li className={cn("min-w-0 max-w-[12rem] sm:max-w-[16rem]", isLast && "max-w-[14rem] font-medium text-foreground sm:max-w-[20rem]")}>
                {isLast || !item.node ? (
                  <span className="block truncate" aria-current={isLast ? "page" : undefined} title={item.label}>
                    {item.label}
                  </span>
                ) : (
                  <span className="block truncate [&_a]:rounded-sm [&_a]:transition-colors [&_a]:hover:text-primary">
                    {item.node}
                  </span>
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}

export function PageChrome({
  breadcrumbs,
  actions,
  className,
}: {
  breadcrumbs: BreadcrumbItem[];
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/75 bg-card/80 px-4 py-3 backdrop-blur-md sm:px-6",
        className,
      )}
    >
      <Breadcrumbs items={breadcrumbs} className="min-w-0 flex-1" />
      {actions}
    </header>
  );
}
