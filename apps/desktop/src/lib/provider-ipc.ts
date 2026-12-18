import { Channel, invoke, isTauri } from "@tauri-apps/api/core";

import type {
  ConnectionEvent,
  ProviderError,
  ProviderSettings,
  SaveProviderInput,
} from "./provider.gen";

interface ProviderCommands {
  get_provider_settings: { args: undefined; result: ProviderSettings | null };
  list_provider_profiles: { args: undefined; result: ProviderSettings[] };
  save_provider_settings: { args: { input: SaveProviderInput }; result: ProviderSettings };
  activate_provider_profile: { args: { profileId: string }; result: ProviderSettings };
  delete_provider_profile: { args: { profileId: string }; result: void };
  start_provider_test: { args: { profileId: string | null; onEvent: Channel<ConnectionEvent> }; result: string };
  cancel_provider_test: { args: { runId: string }; result: void };
}

export const providerErrorMessages: Record<ProviderError, string> = {
  invalidName: "Enter a profile name with up to 80 characters.",
  invalidUrl: "Enter an HTTP or HTTPS API base URL without credentials, query parameters, or a fragment.",
  invalidModel: "Enter a model ID with up to 256 characters.",
  invalidLimits: "Check the token limits, timeout, and temperature.",
  invalidKey: "Enter a valid API key without spaces.",
  keyEndpointChanged: "Enter a key for the new endpoint or remove the saved API key.",
  notFound: "That provider profile no longer exists.",
  credentialStore: "Arbor couldn’t access the system credential store.",
  credentialTooLong: "The API key and URL together are too long for Windows Credential Manager.",
  credentialMissing: "The saved API key is unavailable. Re-enter it or remove it in settings.",
  storage: "Arbor couldn’t access your provider settings.",
  notConfigured: "Save a provider before testing the connection.",
  testInProgress: "A connection test is already running.",
  cancelled: "Connection test cancelled.",
  timeout: "The connection test timed out.",
  unreachable: "Arbor couldn’t reach the provider. Check the base URL and connection.",
  redirect: "The endpoint redirected the request. Enter the provider’s final base URL.",
  authentication: "The provider rejected authentication. Check the API key and model access.",
  rateLimited: "The provider is rate limiting requests. Try again later.",
  requestRejected: "The provider rejected the request. Check the endpoint, model ID, and settings.",
  unsupportedCapability: "The provider doesn’t support one of the enabled capabilities.",
  malformedResponse: "The provider returned an unexpected or incomplete response.",
  responseTooLarge: "The provider response exceeded the connection test size limit.",
};

async function call<Command extends keyof ProviderCommands>(
  command: Command,
  args: ProviderCommands[Command]["args"],
): Promise<ProviderCommands[Command]["result"]> {
  if (!isTauri()) {
    throw new Error("Open the Arbor desktop app to use provider settings.");
  }
  try {
    return await invoke<ProviderCommands[Command]["result"]>(command, args);
  } catch (error) {
    if (typeof error === "string" && Object.hasOwn(providerErrorMessages, error)) {
      throw new Error(providerErrorMessages[error as ProviderError], { cause: error });
    }
    // eslint-disable-next-line preserve-caught-error -- An IPC parsing error may contain submitted credentials.
    throw new Error("Arbor couldn’t complete this provider request.");
  }
}

export const providers = {
  get: () => call("get_provider_settings", undefined),
  list: () => call("list_provider_profiles", undefined),
  save: (input: SaveProviderInput) => call("save_provider_settings", { input }),
  activate: (profileId: string) => call("activate_provider_profile", { profileId }),
  remove: (profileId: string) => call("delete_provider_profile", { profileId }),
  startTest: (onEvent: (event: ConnectionEvent) => void, profileId: string | null = null) =>
    call("start_provider_test", { profileId, onEvent: new Channel(onEvent) }),
  cancelTest: (runId: string) => call("cancel_provider_test", { runId }),
};
