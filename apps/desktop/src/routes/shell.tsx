import { Link, Outlet, useMatch } from "@tanstack/react-router";
import { HardDrive, Settings, Sprout } from "lucide-react";

export function Shell() {
  const workspace = useMatch({ from: "/projects/$projectId", shouldThrow: false });
  return (
    <div className="flex h-dvh flex-col">
      {!workspace && <header className="shrink-0 border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3.5 sm:px-9">
          <Link to="/" aria-label="Arbor home" className="inline-flex items-center gap-2.5 rounded-sm">
            <span className="flex size-9 items-center justify-center rounded-[0.65rem] bg-primary text-primary-foreground">
              <Sprout size={21} aria-hidden="true" />
            </span>
            <span className="font-display text-[1.8rem] leading-none">Arbor</span>
          </Link>
          <div className="flex items-center gap-4 sm:gap-6">
            <span className="hidden items-center gap-2 text-sm font-medium text-muted-foreground sm:inline-flex">
              <HardDrive size={15} aria-hidden="true" />
              Stored on this device
            </span>
            <Link
              to="/settings"
              className="inline-flex items-center gap-1.5 rounded-sm text-sm font-medium text-muted-foreground hover:text-primary [&[aria-current=page]]:text-primary"
            >
              <Settings size={16} aria-hidden="true" />
              Settings
            </Link>
          </div>
        </div>
      </header>}
      <div className="flex min-h-0 flex-1 flex-col overflow-auto">
        <Outlet />
      </div>
    </div>
  );
}
