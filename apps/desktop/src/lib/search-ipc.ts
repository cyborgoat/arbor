import { invoke, isTauri } from "@tauri-apps/api/core";

import type {
  SaveSearchInput,
  SearchError,
  SearchSettings,
  WebSource,
} from "./search.gen";

interface SearchCommands {
  get_search_settings: { args: undefined; result: SearchSettings | null };
  save_search_settings: { args: { input: SaveSearchInput }; result: SearchSettings };
  test_web_search: { args: { query: string | null }; result: WebSource[] };
}

export const searchErrorMessages: Record<SearchError, string> = {
  invalidUrl: "Enter an HTTP or HTTPS search API base URL without credentials, query parameters, or a fragment.",
  invalidLimits: "Check max results (1–10) and timeout (1–60 seconds).",
  invalidKey: "Enter a valid API key without spaces.",
  keyEndpointChanged: "Enter a key for the new provider or URL, or remove the saved key.",
  credentialStore: "Arbor couldn’t access the system credential store.",
  credentialTooLong: "The API key and URL together are too long for Windows Credential Manager.",
  credentialMissing: "The saved search API key is unavailable. Re-enter it or remove it in settings.",
  storage: "Arbor couldn’t access your web search settings.",
  notConfigured: "Save a search API key before testing.",
  testInProgress: "A search test is already running.",
  cancelled: "Search test cancelled.",
  timeout: "The search request timed out.",
  unreachable: "Arbor couldn’t reach the search API. Check the base URL and connection.",
  redirect: "The search endpoint redirected the request. Enter the final base URL.",
  authentication: "The search API rejected authentication. Check the API key.",
  rateLimited: "The search API is rate limiting requests. Try again later.",
  requestRejected: "The search API rejected the request. Check the endpoint and settings.",
  malformedResponse: "The search API returned an unexpected or incomplete response.",
  responseTooLarge: "The search response exceeded the size limit.",
};

async function call<Command extends keyof SearchCommands>(
  command: Command,
  args: SearchCommands[Command]["args"],
): Promise<SearchCommands[Command]["result"]> {
  if (!isTauri()) {
    throw new Error("Open the Arbor desktop app to use web search settings.");
  }
  try {
    return await invoke<SearchCommands[Command]["result"]>(command, args);
  } catch (error) {
    if (typeof error === "string" && Object.hasOwn(searchErrorMessages, error)) {
      throw new Error(searchErrorMessages[error as SearchError], { cause: error });
    }
    // eslint-disable-next-line preserve-caught-error -- An IPC parsing error may contain submitted credentials.
    throw new Error("Arbor couldn’t complete this web search request.");
  }
}

export const searchSettings = {
  get: () => call("get_search_settings", undefined),
  save: (input: SaveSearchInput) => call("save_search_settings", { input }),
  test: (query: string | null = null) => call("test_web_search", { query }),
};
