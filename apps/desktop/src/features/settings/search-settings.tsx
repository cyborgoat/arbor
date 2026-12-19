import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Globe, KeyRound, LoaderCircle, RotateCcw, Search } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import type { SearchConfig, SearchKind, SearchSettings, WebSource } from "@/lib/search.gen";
import { searchSettings } from "@/lib/search-ipc";
import { RequestConfirmation } from "./request-confirmation";
import { searchSettingsQuery } from "./request-queries";
import { providerDefaults, searchKeyState, searchProviders } from "./search-providers";

const DEFAULT_MAX_RESULTS = 5;
const DEFAULT_TIMEOUT_SECONDS = 20;

type SearchDraft = {
  kind: SearchKind;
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
    kind: config?.kind ?? "tavily",
    baseUrl: config?.baseUrl ?? searchProviders.tavily.baseUrl,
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
        kind: draft.kind,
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

  const provider = searchProviders[draft.kind];
  const { saved, needsReplacement } = searchKeyState(settings, draft);
  const original = draftFrom(settings);
  const dirty = (Object.keys(original) as (keyof SearchDraft)[]).some(
    (key) => draft[key] !== original[key],
  );
  const busy = testing || save.isPending;
  const canTest = saved && !dirty && !busy;
  const canSave = !busy && !needsReplacement && (
    !draft.enabledForGeneration || saved || Boolean(draft.apiKey.trim())
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Globe className="size-4 text-primary" aria-hidden="true" />
          Web search
        </CardTitle>
        <CardDescription>
          Add web excerpts to questions, assessments, and study guides. The search provider
          receives the question and, when relevant, the learning goal. Answers and files stay
          out of search requests.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (canSave) save.mutate();
          }}
        >
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge variant={settings?.hasApiKey && settings.config.enabledForGeneration ? "default" : "muted"}>
              {settings?.hasApiKey && settings.config.enabledForGeneration
                ? `${searchProviders[settings.config.kind].name} enabled for generation`
                : "Off for generation"}
            </Badge>
            {saved && (
              <Badge variant="muted" className="gap-1">
                <KeyRound className="size-2.5" aria-hidden="true" /> Key saved
              </Badge>
            )}
            {dirty && <span className="text-muted-foreground">Unsaved changes</span>}
          </div>

          <fieldset disabled={busy} className="space-y-2">
            <legend className="text-sm font-medium">Search provider</legend>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
              {(Object.keys(searchProviders) as SearchKind[]).map((kind) => (
                <label
                  key={kind}
                  className="flex cursor-pointer items-center justify-center rounded-lg px-2 py-2 text-center text-sm font-medium text-muted-foreground transition-colors hover:text-foreground has-checked:bg-background has-checked:text-foreground has-checked:shadow-xs has-focus-visible:ring-2 has-focus-visible:ring-ring"
                >
                  <input
                    type="radio"
                    className="sr-only"
                    name="search-provider"
                    value={kind}
                    checked={draft.kind === kind}
                    onChange={() => {
                      setTestResults(null);
                      setDraft((current) => ({ ...current, ...providerDefaults(kind) }));
                    }}
                  />
                  {searchProviders[kind].name}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="space-y-2">
            <Label htmlFor="search-base-url">API base URL</Label>
            <Input
              id="search-base-url"
              value={draft.baseUrl}
              onChange={(event) => {
                const baseUrl = event.target.value;
                setDraft((current) => ({ ...current, baseUrl, apiKey: "" }));
              }}
              placeholder={provider.baseUrl}
              autoComplete="off"
              spellCheck={false}
            />
          </div>

          <details className="text-sm text-muted-foreground">
            <summary className="w-fit cursor-pointer rounded-sm font-medium hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring/60">How to set up {provider.name}</summary>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-xs leading-relaxed text-muted-foreground">
              <li>Visit <strong className="select-text text-foreground">{provider.dashboard}</strong>. {provider.help}</li>
              <li>Keep the preset URL unless you use a compatible proxy. Paste the key below and choose <strong>Save search</strong>. Arbor stores the key in your system credential store.</li>
              <li>Choose <strong>Test search</strong> to send a sample query. Your provider may charge for requests.</li>
              <li>To include results in AI prompts, turn on <strong>Use for AI generation</strong> and save again. This also works with local models.</li>
            </ol>
          </details>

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
              placeholder={saved ? "•••••••• (saved)" : `Enter your ${provider.name} API key`}
              autoComplete="off"
              spellCheck={false}
            />
            {settings?.hasApiKey && settings.config.kind !== draft.kind && (
              <p className="text-xs text-muted-foreground" role="status">
                Arbor saves one search provider. Saving will replace the {searchProviders[settings.config.kind].name} profile and key.
              </p>
            )}
            {needsReplacement && (
              <p role="status" className="text-xs text-muted-foreground">
                Enter a new key or choose to remove the saved key before saving.
              </p>
            )}
            {settings?.hasApiKey && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={draft.removeApiKey}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      removeApiKey: event.target.checked,
                      enabledForGeneration: event.target.checked ? false : current.enabledForGeneration,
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

          <div className="flex items-center justify-between gap-4 py-2">
            <div className="space-y-0.5">
              <Label htmlFor="search-enabled" className="cursor-pointer">
                Use for AI generation
              </Label>
              <p className="text-xs text-muted-foreground">
                Arbor sends search excerpts to the AI provider. If search fails, generation
                continues without web results.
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

          {draft.enabledForGeneration && !saved && !draft.apiKey.trim() && !needsReplacement && (
            <p className="text-xs text-muted-foreground" role="status">
              Enter a {provider.name} API key to use web search during generation. Generation still works
              without it.
            </p>
          )}

          {!dirty && testResults && testResults.length > 0 && (
            <ul className="space-y-3 text-sm">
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
              variant="ghost"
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
              disabled={!canTest}
              onClick={() => setConfirmTest(true)}
            >
              {testing ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : <Search aria-hidden="true" />}
              {testing ? "Testing…" : "Test search"}
            </Button>
            <Button type="submit" size="compact" disabled={!canSave}>
              {save.isPending ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
              {save.isPending ? "Saving…" : "Save search"}
            </Button>
          </div>
          {confirmTest && (
            <RequestConfirmation
              request="test"
              title="Test web search?"
              description={`Arbor will send the sample query “transformer attention mechanisms” to ${provider.name} at ${draft.baseUrl}.`}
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
