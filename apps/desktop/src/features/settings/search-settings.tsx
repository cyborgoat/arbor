import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, KeyRound, RotateCcw } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import type { SearchConfig, SearchSettings, WebSource } from "@/lib/search.gen";
import { searchSettings } from "@/lib/search-ipc";
import { RequestConfirmation } from "./request-confirmation";
import { searchSettingsQuery } from "./request-queries";

const DEFAULT_BASE_URL = "https://api.tavily.com";
const DEFAULT_MAX_RESULTS = 5;
const DEFAULT_TIMEOUT_SECONDS = 20;

type SearchDraft = {
  baseUrl: string;
  enabledForGeneration: boolean;
  maxResults: string;
  timeoutSeconds: string;
  apiKey: string;
  removeApiKey: boolean;
};

function draftFrom(settings?: SearchSettings | null): SearchDraft {
  const config = settings?.config;
  return {
    baseUrl: config?.baseUrl ?? DEFAULT_BASE_URL,
    enabledForGeneration: config?.enabledForGeneration ?? false,
    maxResults: String(config?.maxResults ?? DEFAULT_MAX_RESULTS),
    timeoutSeconds: String(config?.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS),
    apiKey: "",
    removeApiKey: false,
  };
}

function parsePositiveInt(value: string, fallback: number) {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  return Number.isInteger(parsed) ? parsed : fallback;
}

export function SearchSettingsPanel() {
  const query = useQuery(searchSettingsQuery);

  if (query.isPending) {
    return (
      <div role="status" aria-label="Loading web search settings" className="space-y-4">
        <Card>
          <CardContent className="space-y-3 pt-6">
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (query.isError) {
    return (
      <Card>
        <CardContent className="grid justify-items-start gap-3 pt-6">
          <p role="alert" className="text-sm text-destructive">{query.error.message}</p>
          <Button variant="outline" size="compact" onClick={() => void query.refetch()}>
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <SearchSettingsForm
      key={query.data?.updatedAt ?? "unset"}
      settings={query.data}
    />
  );
}

function SearchSettingsForm({ settings }: { settings: SearchSettings | null }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(() => draftFrom(settings));
  const [testResults, setTestResults] = useState<WebSource[] | null>(null);
  const [confirmTest, setConfirmTest] = useState(false);
  const [testing, setTesting] = useState(false);

  const save = useMutation({
    mutationFn: async () => {
      const config: SearchConfig = {
        kind: "tavily",
        baseUrl: draft.baseUrl.trim(),
        enabledForGeneration: draft.enabledForGeneration,
        maxResults: parsePositiveInt(draft.maxResults, DEFAULT_MAX_RESULTS),
        timeoutSeconds: parsePositiveInt(draft.timeoutSeconds, DEFAULT_TIMEOUT_SECONDS),
      };
      return searchSettings.save({
        config,
        apiKey: draft.apiKey.trim() ? draft.apiKey.trim() : null,
        removeApiKey: draft.removeApiKey,
      });
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(searchSettingsQuery.queryKey, saved);
      toast.success("Web search settings saved.");
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  async function onTest() {
    if (!settings?.hasApiKey) {
      toast.message("Save the API key before testing search.");
      return;
    }
    setTesting(true);
    setTestResults(null);
    try {
      const results = await searchSettings.test(null);
      setTestResults(results);
      toast.success(
        results.length > 0
          ? `Search works (${results.length} result${results.length === 1 ? "" : "s"}).`
          : "Search connected, but returned no results.",
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Search test failed.");
    } finally {
      setTesting(false);
    }
  }

  const generationReady = Boolean(settings?.config.enabledForGeneration && settings.hasApiKey);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Globe className="size-4 text-primary" aria-hidden="true" />
          Web search
        </CardTitle>
        <CardDescription>
          Optionally ground question generation, answer assessment, and study guides with fresh
          web excerpts from Tavily. Question text (and learning goals) leave the device when
          enabled; learner answers and attachments do not.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            save.mutate();
          }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">Tavily</Badge>
            {settings?.hasApiKey && (
              <Badge variant="muted" className="gap-1">
                <KeyRound className="size-2.5" aria-hidden="true" /> Key saved
              </Badge>
            )}
            {generationReady ? (
              <Badge variant="default">Enabled for generation</Badge>
            ) : (
              <Badge variant="muted">Off for generation</Badge>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="search-base-url">API base URL</Label>
            <Input
              id="search-base-url"
              value={draft.baseUrl}
              onChange={(event) => setDraft((current) => ({ ...current, baseUrl: event.target.value }))}
              placeholder={DEFAULT_BASE_URL}
              autoComplete="off"
              spellCheck={false}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="search-api-key">API key</Label>
            <Input
              id="search-api-key"
              type="password"
              value={draft.apiKey}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  apiKey: event.target.value,
                  removeApiKey: false,
                }))
              }
              placeholder={settings?.hasApiKey ? "•••••••• (saved)" : "tvly-…"}
              autoComplete="off"
              spellCheck={false}
            />
            {settings?.hasApiKey && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={draft.removeApiKey}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      removeApiKey: event.target.checked,
                      apiKey: event.target.checked ? "" : current.apiKey,
                    }))
                  }
                />
                Remove saved API key
              </label>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="search-max-results">Max results</Label>
              <Input
                id="search-max-results"
                inputMode="numeric"
                value={draft.maxResults}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, maxResults: event.target.value }))
                }
                placeholder={String(DEFAULT_MAX_RESULTS)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="search-timeout">Timeout (seconds)</Label>
              <Input
                id="search-timeout"
                inputMode="numeric"
                value={draft.timeoutSeconds}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, timeoutSeconds: event.target.value }))
                }
                placeholder={String(DEFAULT_TIMEOUT_SECONDS)}
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-border/75 bg-muted/25 px-4 py-3">
            <div className="space-y-0.5">
              <Label htmlFor="search-enabled" className="cursor-pointer">
                Use for AI generation
              </Label>
              <p className="text-xs text-muted-foreground">
                When on, Arbor searches before generating questions, assessments, and study guides.
                Search failures still allow offline generation.
              </p>
            </div>
            <Switch
              id="search-enabled"
              checked={draft.enabledForGeneration}
              onCheckedChange={(checked) =>
                setDraft((current) => ({ ...current, enabledForGeneration: checked }))
              }
            />
          </div>

          {draft.enabledForGeneration && !settings?.hasApiKey && !draft.apiKey.trim() && (
            <p className="text-xs text-muted-foreground" role="status">
              Save a Tavily API key to use web search during generation. Generation still works
              without it.
            </p>
          )}

          {testResults && testResults.length > 0 && (
            <ul className="space-y-2 rounded-xl border border-border/75 bg-muted/20 p-3 text-sm">
              {testResults.slice(0, 3).map((source) => (
                <li key={source.url} className="min-w-0">
                  <p className="truncate font-medium text-foreground">{source.title}</p>
                  <p className="truncate text-xs text-muted-foreground">{source.url}</p>
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="compact"
              onClick={() => {
                setDraft(draftFrom(settings));
                setTestResults(null);
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden="true" /> Reset form
            </Button>
            <Button
              type="button"
              variant="outline"
              size="compact"
              disabled={testing || save.isPending || !settings?.hasApiKey}
              onClick={() => setConfirmTest(true)}
            >
              {testing ? "Testing…" : "Test search"}
            </Button>
            <Button type="submit" size="compact" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save search"}
            </Button>
          </div>
          {confirmTest && (
            <RequestConfirmation
              request="test"
              title="Test web search?"
              description="Arbor will send the sample query “transformer attention mechanisms” to your saved search provider."
              action="Test search"
              onCancel={() => setConfirmTest(false)}
              onConfirm={() => { setConfirmTest(false); void onTest(); }}
            />
          )}
        </form>
      </CardContent>
    </Card>
  );
}
