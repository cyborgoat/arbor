import { ProviderSettingsPanel } from "@/features/settings/provider-settings";

export function SettingsPage() {
  return (
    <main className="mx-auto w-full max-w-[45rem] px-5 pt-8 pb-12 sm:px-8 sm:pt-10">
      <h1 className="font-display text-5xl tracking-tight text-primary">AI provider</h1>
      <p className="mt-2 mb-6 text-muted-foreground">
        Connect an OpenAI-compatible model for Arbor’s AI features.
      </p>
      <ProviderSettingsPanel />
    </main>
  );
}
