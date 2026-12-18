import { PanelLeft } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type CSSProperties,
  type PropsWithChildren,
} from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

const SIDEBAR_STORAGE_KEY = "arbor:sidebar-open";
const WIDTH_KEY = "arbor:explorer-width";
const SIDEBAR_WIDTH_MOBILE = "17rem";
const MIN_WORKSPACE_WIDTH = 440;
const DEFAULT_WIDTH = 300;
const MIN_WIDTH = 240;
const MAX_WIDTH = 560;

function clampWidth(width: number) {
  return Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, width));
}

function initialWidth() {
  try {
    const stored = Number(window.localStorage.getItem(WIDTH_KEY));
    if (stored && Number.isFinite(stored)) return clampWidth(stored);
  } catch {
    // Storage may be unavailable.
  }
  return DEFAULT_WIDTH;
}

type SidebarContextValue = {
  open: boolean;
  openMobile: boolean;
  setOpenMobile: (open: boolean | ((value: boolean) => boolean)) => void;
  isMobile: boolean;
  toggleSidebar: () => void;
  width: number;
  resize: (width: number) => void;
};

const SidebarContext = createContext<SidebarContextValue | null>(null);

export function useSidebar() {
  const context = useContext(SidebarContext);
  if (!context) throw new Error("useSidebar must be used within a SidebarProvider.");
  return context;
}

function readStoredOpen() {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (raw === "true") return true;
    if (raw === "false") return false;
  } catch {
    // Ignore storage unavailability.
  }
  return true;
}

export function SidebarProvider({ children }: PropsWithChildren) {
  const isMobile = useIsMobile();
  const [width, setWidth] = useState(initialWidth);
  const resize = useCallback((value: number) => {
    setWidth(clampWidth(value));
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(WIDTH_KEY, String(width));
      } catch {
        // The current window can still resize.
      }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [width]);
  const [openMobile, setOpenMobile] = useState(false);
  const [open, setOpen] = useState(readStoredOpen);
  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(open));
    } catch {
      // Keep the current window usable when storage is unavailable.
    }
  }, [open]);

  const toggleSidebar = useCallback(() => {
    if (isMobile) {
      setOpenMobile((current) => !current);
    } else {
      setOpen((current) => !current);
    }
  }, [isMobile]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        (event.target instanceof HTMLElement &&
          (event.target.isContentEditable || event.target.closest("input, textarea, .cm-editor")))
      ) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        toggleSidebar();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleSidebar]);

  const contextValue = useMemo<SidebarContextValue>(
    () => ({ open, isMobile, openMobile, setOpenMobile, toggleSidebar, width, resize }),
    [open, isMobile, openMobile, toggleSidebar, width, resize],
  );

  return (
    <SidebarContext.Provider value={contextValue}>
      <div
        data-slot="sidebar-wrapper"
        style={{
          "--sidebar-width": `min(${width}px, 100vw - ${MIN_WORKSPACE_WIDTH}px)`,
        } as CSSProperties}
        className="flex h-dvh w-full overflow-hidden bg-sidebar text-foreground"
      >
        {children}
      </div>
    </SidebarContext.Provider>
  );
}

export function Sidebar({ children }: PropsWithChildren) {
  const { isMobile, open, openMobile, setOpenMobile } = useSidebar();

  if (isMobile) {
    return (
      <Sheet open={openMobile} onOpenChange={setOpenMobile}>
        <SheetContent
          data-sidebar="sidebar"
          data-slot="sidebar"
          data-mobile="true"
          className="w-(--sidebar-width) bg-sidebar p-0 text-sidebar-foreground"
          style={{ "--sidebar-width": SIDEBAR_WIDTH_MOBILE } as CSSProperties}
          side="left"
        >
          <SheetTitle className="sr-only">Sidebar navigation</SheetTitle>
          <SheetDescription className="sr-only">Project graph and knowledge files</SheetDescription>
          <div className="flex h-full w-full flex-col">{children}</div>
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <div className={cn("hidden shrink-0 md:block", open && "w-(--sidebar-width)")}>
      <aside
        inert={!open}
        aria-label="Project materials"
        className={cn(
          "fixed inset-y-0 left-0 z-20 flex w-(--sidebar-width) p-2 pr-0 text-sidebar-foreground transition-transform duration-200 ease-out",
          !open && "-translate-x-full",
        )}
      >
        <div className="flex h-full w-full flex-col overflow-hidden bg-sidebar">
          {children}
        </div>
      </aside>
    </div>
  );
}

export function SidebarTrigger({ className, onClick, ...props }: ComponentProps<typeof Button>) {
  const { toggleSidebar, open, isMobile, openMobile } = useSidebar();
  const expanded = isMobile ? openMobile : open;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          id="project-sidebar-toggle"
          data-sidebar="trigger"
          data-slot="sidebar-trigger"
          variant="ghost"
          size="icon"
          aria-label="Toggle sidebar"
          aria-expanded={expanded}
          className={cn("size-8 text-muted-foreground hover:text-foreground", className)}
          onClick={(event) => {
            onClick?.(event);
            toggleSidebar();
          }}
          {...props}
        >
          <PanelLeft className="size-4" aria-hidden="true" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">Toggle sidebar (⌘B)</TooltipContent>
    </Tooltip>
  );
}

export function SidebarRail() {
  const { width, resize } = useSidebar();
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize materials sidebar"
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={MAX_WIDTH}
      aria-valuenow={width}
      tabIndex={0}
      title="Drag to resize or double-click to reset"
      onDoubleClick={() => resize(DEFAULT_WIDTH)}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          resize(Math.min(event.clientX, window.innerWidth - MIN_WORKSPACE_WIDTH));
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") resize(width - 16);
        else if (event.key === "ArrowRight") resize(width + 16);
        else if (event.key === "Home") resize(DEFAULT_WIDTH);
        else return;
        event.preventDefault();
      }}
      className="absolute inset-y-2 -right-1 z-20 hidden w-2 touch-none cursor-ew-resize after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 hover:after:bg-primary/40 focus-visible:after:bg-primary md:flex"
    />
  );
}

export function SidebarInset({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-inset"
      className={cn(
        "relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background md:m-2 md:rounded-2xl md:border md:border-border/80 md:shadow-xs",
        className,
      )}
      {...props}
    />
  );
}

export function SidebarHeader({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-header"
      className={cn("flex flex-col gap-2 p-2", className)}
      {...props}
    />
  );
}

export function SidebarFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-footer"
      className={cn("mt-auto flex flex-col gap-1.5 p-2", className)}
      {...props}
    />
  );
}

export function SidebarContent({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      data-slot="sidebar-content"
      className={cn(
        "flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overflow-x-hidden",
        className,
      )}
      {...props}
    />
  );
}
