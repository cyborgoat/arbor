import { useSyncExternalStore } from "react";

export type DefaultProjectMode = "guided" | "manual";

export interface AppPreferences {
  defaultProjectMode: DefaultProjectMode;
  showCanvasGrid: boolean;
  reducedMotion: boolean;
}

const STORAGE_KEY = "arbor:preferences";

const defaultPreferences: AppPreferences = {
  defaultProjectMode: "guided",
  showCanvasGrid: true,
  reducedMotion: false,
};

let currentPreferences: AppPreferences = loadPreferences();
const listeners = new Set<() => void>();

function loadPreferences(): AppPreferences {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultPreferences;
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    return {
      defaultProjectMode: parsed.defaultProjectMode === "manual" ? "manual" : "guided",
      showCanvasGrid: typeof parsed.showCanvasGrid === "boolean" ? parsed.showCanvasGrid : true,
      reducedMotion: typeof parsed.reducedMotion === "boolean" ? parsed.reducedMotion : false,
    };
  } catch {
    return defaultPreferences;
  }
}

export function applyPreferencesToDocument(prefs: AppPreferences = currentPreferences) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.reducedMotion = prefs.reducedMotion ? "true" : "false";
}

export function updateAppPreferences(patch: Partial<AppPreferences>) {
  currentPreferences = { ...currentPreferences, ...patch };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(currentPreferences));
  } catch {
    // Ignore storage unavailability.
  }
  applyPreferencesToDocument(currentPreferences);
  for (const listener of listeners) listener();
}

export function resetAppPreferences() {
  updateAppPreferences(defaultPreferences);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return currentPreferences;
}

export function useAppPreferences(): AppPreferences {
  return useSyncExternalStore(subscribe, getSnapshot, () => defaultPreferences);
}
