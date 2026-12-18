import { queryOptions } from "@tanstack/react-query";
import { providers } from "@/lib/provider-ipc";
import { searchSettings } from "@/lib/search-ipc";

export const providerSettingsQuery = queryOptions({
  queryKey: ["provider-settings"],
  queryFn: providers.get,
});

export const searchSettingsQuery = queryOptions({
  queryKey: ["search-settings"],
  queryFn: searchSettings.get,
});
