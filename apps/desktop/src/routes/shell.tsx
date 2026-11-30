import { Link, Outlet } from "@tanstack/react-router";
import { HardDrive, Sprout } from "lucide-react";

export function Shell() {
  return (
    <div className="flex h-dvh flex-col">
      <header className="shrink-0 border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3.5 sm:px-9">
          <Link to="/" aria-label="Arbor home" className="inline-flex items-center gap-2.5 rounded-sm">
            <span className="flex size-9 items-center justify-center rounded-[0.65rem] bg-primary text-primary-foreground">
              <Sprout size={21} aria-hidden="true" />
            </span>
            <span className="font-display text-[1.8rem] leading-none">Arbor</span>
          </Link>
          <span className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground sm:text-sm">
            <HardDrive size={15} aria-hidden="true" />
            Stored on this device
          </span>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col overflow-auto">
        <Outlet />
      </div>
    </div>
  );
}
