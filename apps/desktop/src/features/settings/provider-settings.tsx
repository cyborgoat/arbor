import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ConnectionEvent, ConnectionMode, ProviderSettings } from "@/lib/provider.gen";
import { providerErrorMessages, providers } from "@/lib/provider-ipc";

const providerQueryKey = ["provider-settings"] as const;
export const providerSettingsQuery = queryOptions({ queryKey: providerQueryKey, queryFn: providers.get });
const presets = [
  { name: "OpenAI", url: "https://api.openai.com/v1" },
  { name: "OpenRouter", url: "https://openrouter.ai/api/v1" },
  { name: "Ollama", url: "http://localhost:11434/v1" },
  { name: "LM Studio", url: "http://localhost:1234/v1" },
  { name: "vLLM", url: "http://localhost:8000/v1" },
];

function initialDraft(config?: ProviderSettings["config"]) {
  return {
    baseUrl: config?.baseUrl ?? "",
    model: config?.model ?? "",
    contextTokens: String(config?.contextTokens ?? ""),
    outputTokens: String(config?.outputTokens ?? 1024),
    timeoutSeconds: String(config?.timeoutSeconds ?? 30),
    temperature: String(config?.temperature ?? ""),
    streaming: config?.streaming ?? true,
    structuredOutput: config?.structuredOutput ?? false,
    toolCalling: config?.toolCalling ?? false,
  };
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

type Feedback = { text: string; error?: boolean };
type ActiveTest = { id?: string; abandoned?: boolean };

const connected: Record<ConnectionMode, string> = {
  streaming: "Connected. Streaming works.",
  nonStreaming: "Connected. Streaming is disabled.",
  fallback: "Connected using a nonstreaming response.",
};

export function ProviderSettingsPanel({ onSaved }: { onSaved?: () => void }) {
  const query = useQuery(providerSettingsQuery);
  if (query.isPending) return <p role="status">Loading provider settings…</p>;
  if (query.isError) {
    return (
      <div className="grid justify-items-start gap-3">
        <p role="alert" className="text-destructive">{query.error.message}</p>
        <Button variant="outline" onClick={() => void query.refetch()}>Retry</Button>
      </div>
    );
  }
  return <ProviderForm settings={query.data} onSaved={onSaved} />;
}

function ProviderForm({ settings, onSaved }: { settings: ProviderSettings | null; onSaved?: () => void }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState(() => initialDraft(settings?.config));
  const [keyEntered, setKeyEntered] = useState(false);
  const [removeKey, setRemoveKey] = useState(false);
  const [saving, setSaving] = useState(false);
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
    JSON.stringify(draft) !== JSON.stringify(initialDraft(settings?.config));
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
      // Keep the key out of React state and TanStack Query mutation variables.
      const result = await providers.save({
        config: {
          ...draft,
          contextTokens: draft.contextTokens ? Number(draft.contextTokens) : null,
          outputTokens: Number(draft.outputTokens),
          timeoutSeconds: Number(draft.timeoutSeconds),
          temperature: draft.temperature ? Number(draft.temperature) : null,
        },
        apiKey,
        removeApiKey: removeKey,
      });
      queryClient.setQueryData(providerQueryKey, result);
      setDraft(initialDraft(result.config));
      setRemoveKey(false);
      setFeedback({ text: "Provider settings saved." });
      onSaved?.();
    } catch (error) {
      setFeedback({ text: (error as Error).message, error: true });
    } finally {
      setSaving(false);
    }
  }

  async function test() {
    if (!settings || dirty || busy || activeTest.current) return;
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
      run.id = await providers.startTest(onEvent);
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

  return (
    <form className="grid gap-5" onSubmit={(event) => void save(event)}>
      <fieldset disabled={busy} className="grid gap-5 rounded-xl border border-border bg-card p-5 sm:p-6">
        <legend className="px-2 text-sm font-semibold">Connection</legend>
        <label className="grid gap-1.5 text-sm font-medium">
          Endpoint preset
          <select
            className="w-full rounded-md border border-input bg-background px-3.5 py-2.5 text-base"
            value={presets.some(({ url }) => draft.baseUrl === url) ? draft.baseUrl : ""}
            onChange={(event) => update("baseUrl", event.currentTarget.value)}
          >
            <option value="">Custom</option>
            {presets.map(({ name, url }) => <option key={url} value={url}>{name}</option>)}
          </select>
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Base URL
          <Input
            type="url" required maxLength={2048} spellCheck={false}
            placeholder="https://example.com/v1"
            value={draft.baseUrl}
            onChange={(event) => update("baseUrl", event.currentTarget.value)}
          />
          {isRemoteHttp(draft.baseUrl) && (
            <span className="text-destructive">
              Requests and API keys sent to this HTTP endpoint travel without encryption.
            </span>
          )}
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Model ID
          <Input
            required maxLength={256} spellCheck={false}
            placeholder="Enter the model ID from your provider"
            value={draft.model}
            onChange={(event) => update("model", event.currentTarget.value)}
          />
        </label>
        <div className="grid gap-2">
          <label className="grid gap-1.5 text-sm font-medium">
            API key
            <Input
              ref={keyInput} type="password" autoComplete="new-password" maxLength={4096}
              placeholder={settings?.hasApiKey ? "A key is saved" : "Optional if your provider allows it"}
              disabled={removeKey}
              onChange={(event) => {
                setKeyEntered(Boolean(event.currentTarget.value.trim()));
                setFeedback(null);
              }}
            />
          </label>
          {settings?.hasApiKey && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox" checked={removeKey}
                onChange={(event) => {
                  setRemoveKey(event.currentTarget.checked);
                  setKeyEntered(false);
                  if (keyInput.current) keyInput.current.value = "";
                  setFeedback(null);
                }}
              />
              Remove saved API key
            </label>
          )}
        </div>
      </fieldset>

      <fieldset disabled={busy} className="rounded-xl border border-border bg-card px-5 pb-1 sm:px-6">
        <legend className="sr-only">Advanced settings</legend>
        <details>
          <summary className="cursor-pointer py-4 text-sm font-semibold">Advanced settings</summary>
          <div className="grid gap-4 pb-5 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium">
              Context token limit
              <Input
                type="number" min={1} max={10000000} placeholder="Optional"
                value={draft.contextTokens}
                onChange={(event) => update("contextTokens", event.currentTarget.value)}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Output token limit
              <Input
                type="number" required min={1} max={131072}
                value={draft.outputTokens}
                onChange={(event) => update("outputTokens", event.currentTarget.value)}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Timeout in seconds
              <Input
                type="number" required min={1} max={300}
                value={draft.timeoutSeconds}
                onChange={(event) => update("timeoutSeconds", event.currentTarget.value)}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Temperature
              <Input
                type="number" min={0} max={2} step="any" placeholder="Provider default"
                value={draft.temperature}
                onChange={(event) => update("temperature", event.currentTarget.value)}
              />
            </label>
            <div className="grid gap-2 sm:col-span-2">
              {([
                ["streaming", "Try streaming replies"],
                ["structuredOutput", "Use JSON schema output"],
                ["toolCalling", "Use tool calling"],
              ] as const).map(([field, label]) => (
                <label key={field} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox" checked={draft[field]}
                    onChange={(event) => update(field, event.currentTarget.checked)}
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>
        </details>
      </fieldset>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || !dirty}>
          {saving ? "Saving…" : onSaved ? "Save and generate questions" : "Save settings"}
        </Button>
        {testing ? (
          <Button variant="outline" disabled={!canCancel} onClick={() => void cancel()}>Cancel test</Button>
        ) : (
          <Button variant="outline" disabled={busy || dirty || !settings} onClick={() => void test()}>
            Test connection
          </Button>
        )}
      </div>
      {feedback ? (
        <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
          {feedback.text}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          Save your settings before testing. The test sends a fixed prompt to your provider.
        </p>
      )}
    </form>
  );
}
