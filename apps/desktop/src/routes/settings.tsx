import { useQuery } from "@tanstack/react-query";
import { Cpu, HardDrive, Info, Keyboard, RotateCcw, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { version } from "../../package.json";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { projectList } from "@/features/projects/queries";
import {
  resetAppPreferences,
  updateAppPreferences,
  useAppPreferences,
  type DefaultProjectMode,
} from "@/features/settings/preferences";
import { ProjectFolderSettings } from "@/features/settings/project-folder";
import { providerProfilesQuery, ProviderSettingsPanel } from "@/features/settings/provider-settings";
import { SearchSettingsPanel } from "@/features/settings/search-settings";

const shortcuts = [
  { keys: "⌘B", label: "Toggle sidebar" },
  { keys: "⌘K", label: "Find nodes in graph" },
  { keys: "Enter / Space", label: "Open focused node details" },
  { keys: "Shift + F10", label: "Open node context menu" },
  { keys: "Delete / Backspace", label: "Remove selected edge" },
  { keys: "Esc", label: "Close active dialog or menu" },
];

export function SettingsPage() {
  return (
    <main className="page-enter mx-auto w-full max-w-[46rem] px-5 pt-8 pb-14 sm:px-8 sm:pt-10">
      <h1 className="arbor-heading-page text-primary">Settings</h1>
      <p className="mt-1.5 mb-6 text-[15px] leading-relaxed text-muted-foreground">
        Manage AI providers, optional web search, workspace preferences, and local data.
      </p>

      <Tabs defaultValue="providers" className="gap-5">
        <TabsList>
          <TabsTrigger value="providers">
            <Cpu className="size-3.5" aria-hidden="true" />
            AI Providers
          </TabsTrigger>
          <TabsTrigger value="workspace">
            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
            Workspace
          </TabsTrigger>
          <TabsTrigger value="about">
            <Info className="size-3.5" aria-hidden="true" />
            Data & About
          </TabsTrigger>
        </TabsList>

        <TabsContent value="providers">
          <div className="space-y-5">
            <ProviderSettingsPanel />
            <SearchSettingsPanel />
          </div>
        </TabsContent>

        <TabsContent value="workspace">
          <WorkspaceSettingsTab />
        </TabsContent>

        <TabsContent value="about">
          <DataAndAboutTab />
        </TabsContent>
      </Tabs>
    </main>
  );
}

function WorkspaceSettingsTab() {
  const prefs = useAppPreferences();

  return (
    <div className="space-y-4">
      <ProjectFolderSettings />
      <Card>
        <CardHeader>
          <CardTitle>Project & canvas</CardTitle>
          <CardDescription>Customize how new projects start and how the graph canvas behaves.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/75 bg-muted/25 px-4 py-3">
            <div className="space-y-0.5">
              <Label htmlFor="default-project-mode">Default project creation</Label>
              <p className="text-xs text-muted-foreground">
                Choose the primary action when creating a new learning project on Home.
              </p>
            </div>
            <Select
              value={prefs.defaultProjectMode}
              onValueChange={(value) => {
                updateAppPreferences({ defaultProjectMode: value as DefaultProjectMode });
                toast.success("Workspace preference updated.");
              }}
            >
              <SelectTrigger id="default-project-mode" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="guided">Guided AI setup</SelectItem>
                <SelectItem value="manual">Manual (offline)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-border/75 bg-muted/25 px-4 py-3">
            <div className="space-y-0.5">
              <Label htmlFor="show-canvas-grid" className="cursor-pointer">Canvas dot grid</Label>
              <p className="text-xs text-muted-foreground">
                Display a subtle dot grid behind nodes on the graph canvas.
              </p>
            </div>
            <Switch
              id="show-canvas-grid"
              checked={prefs.showCanvasGrid}
              onCheckedChange={(checked) => updateAppPreferences({ showCanvasGrid: checked })}
            />
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-border/75 bg-muted/25 px-4 py-3">
            <div className="space-y-0.5">
              <Label htmlFor="reduced-motion" className="cursor-pointer">Reduce motion</Label>
              <p className="text-xs text-muted-foreground">
                Minimize animations and transitions across dialogs, menus, and the sidebar.
              </p>
            </div>
            <Switch
              id="reduced-motion"
              checked={prefs.reducedMotion}
              onCheckedChange={(checked) => updateAppPreferences({ reducedMotion: checked })}
            />
          </div>

          <div className="flex justify-end pt-1">
            <Button
              variant="outline"
              size="compact"
              onClick={() => {
                resetAppPreferences();
                toast.success("Workspace preferences reset to defaults.");
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" /> Reset defaults
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function DataAndAboutTab() {
  const projects = useQuery(projectList);
  const profiles = useQuery(providerProfilesQuery);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HardDrive className="size-4 text-primary" aria-hidden="true" />
            Local-first storage
          </CardTitle>
          <CardDescription>
            All projects, questions, answers, notes, and attachments are stored locally on this device in SQLite.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-border/75 bg-muted/25 px-4 py-3">
              <p className="text-xs font-medium text-muted-foreground">Saved projects</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                {projects.data ? projects.data.length : "—"}
              </p>
            </div>
            <div className="rounded-xl border border-border/75 bg-muted/25 px-4 py-3">
              <p className="text-xs font-medium text-muted-foreground">AI provider profiles</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                {profiles.data ? profiles.data.length : "—"}
              </p>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Arbor stores API keys in macOS Keychain or Windows Credential Manager and never writes them to SQLite. No telemetry is collected.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Keyboard className="size-4 text-primary" aria-hidden="true" />
            Keyboard shortcuts
          </CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="divide-y divide-border/75 rounded-xl border border-border/80">
            {shortcuts.map(({ keys, label }) => (
              <div key={keys} className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-sm">
                <dt className="text-foreground/90">{label}</dt>
                <dd>
                  <kbd className="rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                    {keys}
                  </kbd>
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-5">
          <div className="flex items-center gap-3">
            <img src="/arbor-icon.svg" alt="" width={32} height={32} className="size-8 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-foreground">Arbor Desktop</p>
              <p className="text-xs text-muted-foreground">Local-first, graph-first learning environment</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="muted">v{version}</Badge>
            <Separator orientation="vertical" className="h-4" />
            <Badge variant="secondary">On-device</Badge>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
