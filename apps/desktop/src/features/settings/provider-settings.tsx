import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, CircleCheck, KeyRound, LoaderCircle, PlugZap, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants, IconButton } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import type { ConnectionEvent, ConnectionMode, ProviderSettings } from "@/lib/provider.gen";
import { providerErrorMessages, providers } from "@/lib/provider-ipc";
import { RequestConfirmation } from "./request-confirmation";
import { providerSettingsQuery } from "./request-queries";

const providerQueryKey = providerSettingsQuery.queryKey;
const providerProfilesKey = ["provider-profiles"] as const;
export const providerProfilesQuery = queryOptions({ queryKey: providerProfilesKey, queryFn: providers.list });

const CUSTOM_PRESET = "__custom__";
const presets = [
  { name: "OpenAI", url: "https://api.openai.com/v1" },
  { name: "OpenRouter", url: "https://openrouter.ai/api/v1" },
  { name: "Ollama", url: "http://localhost:11434/v1" },
  { name: "LM Studio", url: "http://localhost:1234/v1" },
  { name: "vLLM", url: "http://localhost:8000/v1" },
];

/** Mirrors Rust `DEFAULT_OUTPUT_TOKENS` / provider draft defaults. */
const DEFAULT_OUTPUT_TOKENS = 65_536;
const DEFAULT_TIMEOUT_SECONDS = 300;
const MAX_TIMEOUT_SECONDS = 600;
const DEFAULT_STREAMING = true;
const DEFAULT_STRUCTURED_OUTPUT = false;
const DEFAULT_TOOL_CALLING = false;

type ProviderDraft = {
  name: string;
  baseUrl: string;
  model: string;
  contextTokens: string;
  outputTokens: string;
  timeoutSeconds: string;
  temperature: string;
  streaming: boolean;
  structuredOutput: boolean;
  toolCalling: boolean;
};

function advancedDefaults(): Pick<
  ProviderDraft,
  | "contextTokens"
  | "outputTokens"
  | "timeoutSeconds"
  | "temperature"
  | "streaming"
  | "structuredOutput"
  | "toolCalling"
> {
  return {
    contextTokens: "",
    outputTokens: "",
    timeoutSeconds: "",
    temperature: "",
    streaming: DEFAULT_STREAMING,
    structuredOutput: DEFAULT_STRUCTURED_OUTPUT,
    toolCalling: DEFAULT_TOOL_CALLING,
  };
}

function initialDraft(profile?: ProviderSettings | null): ProviderDraft {
  const config = profile?.config;
  if (!config) {
    return {
      name: profile?.name ?? "",
      baseUrl: "",
      model: "",
      ...advancedDefaults(),
    };
  }
  return {
    name: profile?.name ?? "",
    baseUrl: config.baseUrl,
    model: config.model,
    contextTokens: config.contextTokens == null ? "" : String(config.contextTokens),
    outputTokens: String(config.outputTokens),
    timeoutSeconds: String(config.timeoutSeconds),
    temperature: config.temperature == null ? "" : String(config.temperature),
    streaming: config.streaming,
    structuredOutput: config.structuredOutput,
    toolCalling: config.toolCalling,
  };
}

function parseOptionalNumber(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return Number(trimmed);
}

function resolveOutputTokens(value: string) {
  return parseOptionalNumber(value) ?? DEFAULT_OUTPUT_TOKENS;
}

function resolveTimeoutSeconds(value: string) {
  return parseOptionalNumber(value) ?? DEFAULT_TIMEOUT_SECONDS;
}

function isRemoteHttp(value: string) {
  try {
    const url = new URL(value);
    const local = ["localhost", "[::1]"].includes(url.hostname) || /^127\./.test(url.hostname)
      && /^\d+\.\d+\.\d+\.\d+$/.test(url.hostname);
    return url.protocol === "http:" && !local;
  } catch {
    return false;
  }
}

function endpointHost(baseUrl: string) {
  try {
    return new URL(baseUrl).host;
  } catch {
    return baseUrl;
  }
}

type Feedback = { text: string; error?: boolean };
type ActiveTest = { id?: string; abandoned?: boolean };

const connected: Record<ConnectionMode, string> = {
  streaming: "Connected. Streaming works.",
  nonStreaming: "Connected. Streaming is disabled.",
  fallback: "Connected using a nonstreaming response.",
};

export function ProviderSettingsPanel({ onSaved }: { onSaved?: () => void }) {
  const queryClient = useQueryClient();
  const query = useQuery(providerProfilesQuery);
  const [selectedId, setSelectedId] = useState<string | "new" | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ProviderSettings | null>(null);

  const activate = useMutation({
    mutationFn: (profileId: string) => providers.activate(profileId),
    onSuccess: async (activated) => {
      queryClient.setQueryData(providerQueryKey, activated);
      await queryClient.invalidateQueries({ queryKey: providerProfilesKey });
      toast.success(`Switched active provider to “${activated.name}”.`);
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  const remove = useMutation({
    mutationFn: (profileId: string) => providers.remove(profileId),
    onSuccess: async (_, deletedId) => {
      if (selectedId === deletedId) setSelectedId(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: providerProfilesKey }),
        queryClient.invalidateQueries({ queryKey: providerQueryKey }),
      ]);
      toast.success("Provider profile deleted.");
    },
    onError: (error) => {
      toast.error(error.message);
    },
  });

  if (query.isPending) {
    return (
      <div role="status" aria-label="Loading provider settings" className="space-y-4">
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
          <Button variant="outline" size="compact" onClick={() => void query.refetch()}>Retry</Button>
        </CardContent>
      </Card>
    );
  }

  const profiles = query.data;
  const activeProfile = profiles.find((p) => p.isActive) ?? profiles[0] ?? null;
  const effectiveSelection = selectedId === "new"
    ? null
    : profiles.find((p) => p.id === selectedId) ?? activeProfile;
  const isCreating = selectedId === "new" || profiles.length === 0;

  return (
    <div className="space-y-6">
      {profiles.length > 0 && (
        <Card>
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 pb-3">
            <div className="space-y-1">
              <CardTitle>Saved profiles</CardTitle>
              <CardDescription>Switch between saved models and providers at any time.</CardDescription>
            </div>
            <Button
              size="compact"
              variant={isCreating ? "secondary" : "outline"}
              onClick={() => setSelectedId("new")}
            >
              <Plus aria-hidden="true" /> Add profile
            </Button>
          </CardHeader>
          <CardContent>
            <ul className="-mx-3 space-y-1">
              {profiles.map((profile) => {
                const isSelected = !isCreating && effectiveSelection?.id === profile.id;
                return (
                  <li
                    key={profile.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-lg px-3 py-2.5 transition-colors ${
                      isSelected ? "bg-muted" : "hover:bg-muted/60"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(profile.id)}
                      className="min-w-0 flex-1 rounded-sm text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-foreground">{profile.name}</span>
                        {profile.isActive && (
                          <Badge variant="default" className="gap-1 px-2 py-0 text-[10px]">
                            <Check className="size-2.5" aria-hidden="true" /> Active
                          </Badge>
                        )}
                        {profile.hasApiKey && (
                          <Badge variant="muted" className="gap-1 px-2 py-0 text-[10px]">
                            <KeyRound className="size-2.5" aria-hidden="true" /> Key saved
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                        {profile.config.model} · {endpointHost(profile.config.baseUrl)}
                      </p>
                    </button>

                    <div role="group" aria-label={`Actions for ${profile.name}`} className="flex shrink-0 items-center gap-1">
                      {!profile.isActive && (
                        <IconButton
                          label={`Use ${profile.name}`}
                          disabled={activate.isPending}
                          onClick={() => activate.mutate(profile.id)}
                        >
                          <CircleCheck aria-hidden="true" />
                        </IconButton>
                      )}
                      <IconButton
                        label={`Delete ${profile.name}`}
                        disabled={remove.isPending}
                        className="hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => setPendingDelete(profile)}
                      >
                        <Trash2 aria-hidden="true" />
                      </IconButton>
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}

      {profiles.length > 0 && <Separator />}
      <ProviderForm
        key={isCreating ? "new" : effectiveSelection?.id ?? "new"}
        profile={isCreating ? null : effectiveSelection}
        canCancelNew={isCreating && profiles.length > 0}
        onCancelNew={() => setSelectedId(activeProfile?.id ?? null)}
        onSaved={(saved) => {
          setSelectedId(saved.id);
          onSaved?.();
        }}
        activateOnSave={Boolean(onSaved) || isCreating}
      />

      <AlertDialog open={Boolean(pendingDelete)} onOpenChange={(open) => { if (!open) setPendingDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete provider profile?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete
                ? `“${pendingDelete.name}” and its saved API key (if any) will be permanently removed.`
                : "This provider profile will be permanently removed."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "destructive" })}
              onClick={() => {
                if (!pendingDelete) return;
                const id = pendingDelete.id;
                setPendingDelete(null);
                remove.mutate(id);
              }}
            >
              Delete profile
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ProviderForm({
  profile,
  canCancelNew,
  onCancelNew,
  onSaved,
  activateOnSave,
}: {
  profile: ProviderSettings | null;
  canCancelNew: boolean;
  onCancelNew: () => void;
  onSaved?: (saved: ProviderSettings) => void;
  activateOnSave: boolean;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(() => initialDraft(profile));
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [keyEntered, setKeyEntered] = useState(false);
  const [removeKey, setRemoveKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmTest, setConfirmTest] = useState(false);
  const [testing, setTesting] = useState(false);
  const [canCancel, setCanCancel] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const keyInput = useRef<HTMLInputElement>(null);
  const activeTest = useRef<ActiveTest | null>(null);

  useEffect(() => () => {
    const run = activeTest.current;
    if (run) {
      run.abandoned = true;
      activeTest.current = null;
      if (run.id) void providers.cancelTest(run.id).catch(() => {});
    }
  }, []);

  function update<Field extends keyof typeof draft>(field: Field, value: (typeof draft)[Field]) {
    setDraft((previous) => ({ ...previous, [field]: value }));
    setFeedback(null);
  }

  const dirty = keyEntered || removeKey ||
    JSON.stringify(draft) !== JSON.stringify(initialDraft(profile));
  const busy = saving || testing;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !dirty) return;
    const apiKey = keyInput.current?.value.trim() || null;
    if (keyInput.current) keyInput.current.value = "";
    setKeyEntered(false);
    setSaving(true);
    setFeedback(null);
    try {
      const name = draft.name.trim() || draft.model.trim() || "Custom provider";
      // Keep the key out of React state and TanStack Query mutation variables.
      const result = await providers.save({
        id: profile?.id ?? null,
        name,
        activate: activateOnSave || Boolean(profile?.isActive),
        config: {
          baseUrl: draft.baseUrl,
          model: draft.model,
          contextTokens: parseOptionalNumber(draft.contextTokens),
          outputTokens: resolveOutputTokens(draft.outputTokens),
          timeoutSeconds: resolveTimeoutSeconds(draft.timeoutSeconds),
          temperature: parseOptionalNumber(draft.temperature),
          streaming: draft.streaming,
          structuredOutput: draft.structuredOutput,
          toolCalling: draft.toolCalling,
        },
        apiKey,
        removeApiKey: removeKey,
      });
      if (result.isActive) {
        queryClient.setQueryData(providerQueryKey, result);
      }
      await queryClient.invalidateQueries({ queryKey: providerProfilesKey });
      setDraft(initialDraft(result));
      setRemoveKey(false);
      setFeedback({ text: `Saved “${result.name}”.` });
      toast.success(`Saved “${result.name}”.`);
      onSaved?.(result);
    } catch (error) {
      setFeedback({ text: (error as Error).message, error: true });
    } finally {
      setSaving(false);
    }
  }

  async function test() {
    if (!profile || dirty || busy || activeTest.current) return;
    const run: ActiveTest = {};
    activeTest.current = run;
    setTesting(true);
    setFeedback({ text: "Connecting to provider…" });

    function finish(result: Feedback) {
      activeTest.current = null;
      setTesting(false);
      setCanCancel(false);
      setFeedback(result);
    }

    function onEvent(event: ConnectionEvent) {
      if (activeTest.current !== run) return;
      switch (event.type) {
        case "receiving":
          setFeedback({ text: "Receiving a reply…" });
          break;
        case "checkingStructuredOutput":
          setFeedback({ text: "Checking structured output…" });
          break;
        case "checkingToolCalling":
          setFeedback({ text: "Checking tool calling…" });
          break;
        case "connected":
          finish({ text: connected[event.mode] });
          break;
        case "failed":
          finish({ text: providerErrorMessages[event.error], error: event.error !== "cancelled" });
          break;
      }
    }

    try {
      run.id = await providers.startTest(onEvent, profile.id);
      if (run.abandoned) {
        void providers.cancelTest(run.id).catch(() => {});
      } else if (activeTest.current === run) {
        setCanCancel(true);
      }
    } catch (error) {
      if (activeTest.current === run) finish({ text: (error as Error).message, error: true });
    }
  }

  async function cancel() {
    const run = activeTest.current;
    if (!run?.id) return;
    setCanCancel(false);
    setFeedback({ text: "Cancelling connection test…" });
    try {
      await providers.cancelTest(run.id);
    } catch (error) {
      if (activeTest.current === run) {
        setCanCancel(true);
        setFeedback({ text: (error as Error).message, error: true });
      }
    }
  }

  const presetValue = presets.some(({ url }) => draft.baseUrl === url) ? draft.baseUrl : CUSTOM_PRESET;

  return (
    <form className="grid gap-4" onSubmit={(event) => void save(event)}>
      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2">
          <div className="space-y-1">
            <CardTitle>{profile ? `Edit “${profile.name}”` : "New provider profile"}</CardTitle>
            <CardDescription>
              Configure an OpenAI-compatible endpoint and model. Arbor saves API keys in your system credential store.
            </CardDescription>
          </div>
          {canCancelNew && (
            <Button variant="ghost" size="compact" onClick={onCancelNew}>Cancel</Button>
          )}
        </CardHeader>
        <CardContent>
          <fieldset disabled={busy} className="grid gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="provider-name">Profile name</Label>
              <Input
                id="provider-name"
                required
                maxLength={80}
                placeholder="e.g. OpenAI GPT-4o or Local Ollama"
                value={draft.name}
                onChange={(event) => update("name", event.currentTarget.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="provider-preset">Endpoint preset</Label>
              <Select
                value={presetValue}
                disabled={busy}
                onValueChange={(value) => {
                  const url = value === CUSTOM_PRESET ? "" : value;
                  const preset = presets.find((p) => p.url === url);
                  setDraft((previous) => ({
                    ...previous,
                    baseUrl: url,
                    name: previous.name.trim() ? previous.name : preset?.name ?? previous.name,
                  }));
                  setFeedback(null);
                }}
              >
                <SelectTrigger id="provider-preset">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={CUSTOM_PRESET}>Custom</SelectItem>
                  {presets.map(({ name, url }) => (
                    <SelectItem key={url} value={url}>{name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="provider-base-url">Base URL</Label>
              <Input
                id="provider-base-url"
                aria-describedby="provider-url-hint"
                type="url"
                required
                maxLength={2048}
                spellCheck={false}
                placeholder="https://example.com/v1"
                className="font-mono text-[13px]"
                value={draft.baseUrl}
                onChange={(event) => update("baseUrl", event.currentTarget.value)}
              />
              <p id="provider-url-hint" className="text-xs leading-relaxed text-muted-foreground">
                Enter an HTTP or HTTPS URL, with or without <code>/chat/completions</code>.
                {isRemoteHttp(draft.baseUrl) && (
                  <span className="block font-medium text-amber-700 dark:text-amber-400">
                    HTTP sends prompts and API keys without encryption. Use HTTPS on untrusted networks.
                  </span>
                )}
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="provider-model">Model ID</Label>
              <Input
                id="provider-model"
                required
                maxLength={256}
                spellCheck={false}
                placeholder="Enter the model ID from your provider"
                className="font-mono text-[13px]"
                value={draft.model}
                onChange={(event) => update("model", event.currentTarget.value)}
              />
            </div>

            <div className="space-y-2.5">
              <div className="space-y-1.5">
                <Label htmlFor="provider-api-key">API key</Label>
                <Input
                  id="provider-api-key"
                  ref={keyInput}
                  type="password"
                  autoComplete="new-password"
                  maxLength={4096}
                  placeholder={profile?.hasApiKey ? "A key is saved" : "Optional if your provider allows it"}
                  disabled={removeKey}
                  onChange={(event) => {
                    setKeyEntered(Boolean(event.currentTarget.value.trim()));
                    setFeedback(null);
                  }}
                />
              </div>
              {profile?.hasApiKey && (
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="remove-api-key"
                    checked={removeKey}
                    disabled={busy}
                    onCheckedChange={(checked) => {
                      const next = checked === true;
                      setRemoveKey(next);
                      setKeyEntered(false);
                      if (keyInput.current) keyInput.current.value = "";
                      setFeedback(null);
                    }}
                  />
                  <Label htmlFor="remove-api-key" className="cursor-pointer font-normal text-muted-foreground">
                    Remove saved API key
                  </Label>
                </div>
              )}
            </div>
          </fieldset>
        </CardContent>
      </Card>

      <Card>
        <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
          <CollapsibleTrigger className="flex w-full items-center gap-2 rounded-sm py-1.5 text-left text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring/60">
            <span>Advanced settings</span>
            <ChevronDown
              className={`size-4 text-muted-foreground transition-transform duration-200 ${advancedOpen ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <fieldset disabled={busy} className="grid gap-4 pt-4 pb-1 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="context-tokens">Context token limit</Label>
                <Input
                  id="context-tokens"
                  type="number"
                  min={1}
                  max={10000000}
                  placeholder="No limit"
                  value={draft.contextTokens}
                  onChange={(event) => update("contextTokens", event.currentTarget.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="output-tokens">Output token limit</Label>
                <Input
                  id="output-tokens"
                  type="number"
                  min={1}
                  max={131072}
                  placeholder={`Default ${DEFAULT_OUTPUT_TOKENS.toLocaleString()}`}
                  value={draft.outputTokens}
                  onChange={(event) => update("outputTokens", event.currentTarget.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="timeout-seconds">Idle timeout in seconds</Label>
                <Input
                  id="timeout-seconds"
                  aria-describedby="timeout-help"
                  type="number"
                  min={1}
                  max={MAX_TIMEOUT_SECONDS}
                  placeholder={`Default ${DEFAULT_TIMEOUT_SECONDS}`}
                  value={draft.timeoutSeconds}
                  onChange={(event) => update("timeoutSeconds", event.currentTarget.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="temperature">Temperature</Label>
                <Input
                  id="temperature"
                  type="number"
                  min={0}
                  max={2}
                  step="any"
                  placeholder="Provider default"
                  value={draft.temperature}
                  onChange={(event) => update("temperature", event.currentTarget.value)}
                />
              </div>
              <p id="timeout-help" className="text-xs leading-relaxed text-muted-foreground sm:col-span-2">
                Arbor waits at least 60 seconds for the first output. Each new response chunk restarts
                the idle timer. Generation stops after 10 minutes. Connection tests use the entered timeout for the entire test.
              </p>
              <div className="space-y-4 py-1 sm:col-span-2">
                {([
                  ["streaming", "Try streaming replies"],
                  ["structuredOutput", "Use JSON schema output"],
                  ["toolCalling", "Use tool calling"],
                ] as const).map(([field, label]) => (
                  <div key={field} className="flex items-center justify-between gap-3">
                    <Label htmlFor={`cap-${field}`} className="cursor-pointer font-normal">
                      {label}
                    </Label>
                    <Switch
                      id={`cap-${field}`}
                      checked={draft[field]}
                      disabled={busy}
                      onCheckedChange={(checked) => update(field, checked)}
                    />
                  </div>
                ))}
              </div>
              <div className="sm:col-span-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="compact"
                  disabled={busy}
                  onClick={() => {
                    setDraft((previous) => ({ ...previous, ...advancedDefaults() }));
                    setFeedback(null);
                  }}
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  Reset advanced to defaults
                </Button>
              </div>
            </fieldset>
          </CollapsibleContent>
        </Collapsible>
      </Card>

      <div className="flex flex-wrap items-center gap-2.5">
        <Button type="submit" disabled={busy || !dirty}>
          {saving ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
          {saving ? "Saving…" : profile ? "Save changes" : "Save profile"}
        </Button>
        {testing ? (
          <Button variant="outline" disabled={!canCancel} onClick={() => void cancel()}>
            <X aria-hidden="true" /> Cancel test
          </Button>
        ) : (
          <Button variant="outline" disabled={busy || dirty || !profile} onClick={() => setConfirmTest(true)}>
            <PlugZap aria-hidden="true" /> Test connection
          </Button>
        )}
      </div>

      {confirmTest && profile && (
        <RequestConfirmation
          request="test"
          title="Test AI connection?"
          subject={`${profile.name} / ${profile.config.model}`}
          description="Arbor will send test prompts to this provider to check the connection and selected capabilities. Your project data stays on this device."
          action="Test connection"
          onCancel={() => setConfirmTest(false)}
          onConfirm={() => { setConfirmTest(false); void test(); }}
        />
      )}

      {feedback ? (
        <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "text-sm font-medium text-destructive" : "text-sm text-muted-foreground"}>
          {feedback.text}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Save your profile before testing. The test sends a fixed prompt to this provider.
        </p>
      )}
    </form>
  );
}
