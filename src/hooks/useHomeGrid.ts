import { useCallback, useEffect, useState } from "react";
import type {
  HomeGridItem,
  HomeIconPreferences,
  HomeWidgetId,
  WorkspaceAppId,
} from "../types/assistant";

const HOME_GRID_STORAGE_KEY = "nolan_home_grid_v1";
const HOME_ICON_PREFS_STORAGE_KEY = "nolan_home_icon_prefs_v1";

export const DEFAULT_HOME_GRID_ITEMS: HomeGridItem[] = [
  { id: "app-spotify", kind: "app", appId: "spotify", span: 1 },
  { id: "app-calendar", kind: "app", appId: "calendar", span: 1 },
  { id: "app-clock", kind: "app", appId: "clock", span: 1 },
  { id: "app-settings", kind: "app", appId: "settings", span: 1 },
];

export const DEFAULT_HOME_ICON_PREFS: HomeIconPreferences = {
  theme: "default",
  size: "regular",
};

const VALID_APPS = new Set<WorkspaceAppId>(["spotify", "calendar", "settings", "clock"]);
const VALID_WIDGETS = new Set<HomeWidgetId>([
  "spotify-player",
  "spotify-actions",
  "calendar-today",
  "calendar-week",
  "calendar-alert",
  "settings-language",
  "settings-haptic",
  "settings-engine",
  "clock-analog",
  "clock-world",
  "clock-timer",
]);

function loadInitialGrid(): HomeGridItem[] {
  if (typeof window === "undefined") return DEFAULT_HOME_GRID_ITEMS;
  try {
    const raw = localStorage.getItem(HOME_GRID_STORAGE_KEY);
    if (!raw) return DEFAULT_HOME_GRID_ITEMS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return DEFAULT_HOME_GRID_ITEMS;
    }

    const sanitized: HomeGridItem[] = [];
    const seenIds = new Set<string>();

    for (const entry of parsed) {
      if (!entry || typeof entry !== "object") continue;
      const id = typeof entry.id === "string" ? entry.id : "";
      const kind = entry.kind === "widget" ? "widget" : entry.kind === "app" ? "app" : null;
      const appId = VALID_APPS.has(entry.appId) ? (entry.appId as WorkspaceAppId) : null;
      if (!id || !kind || !appId || seenIds.has(id)) continue;

      if (kind === "widget") {
        const widgetId = VALID_WIDGETS.has(entry.widgetId)
          ? (entry.widgetId as HomeWidgetId)
          : null;
        if (!widgetId) continue;
        seenIds.add(id);
        sanitized.push({
          id,
          kind: "widget",
          appId,
          widgetId,
          span: entry.span === 2 ? 2 : 1,
        });
      } else {
        seenIds.add(id);
        sanitized.push({
          id,
          kind: "app",
          appId,
          span: 1,
        });
      }
    }

    // Guarantee all 3 core apps remain reachable on the home screen
    for (const defApp of DEFAULT_HOME_GRID_ITEMS) {
      if (!sanitized.some((item) => item.kind === "app" && item.appId === defApp.appId)) {
        sanitized.push(defApp);
      }
    }

    return sanitized.length > 0 ? sanitized : DEFAULT_HOME_GRID_ITEMS;
  } catch {
    return DEFAULT_HOME_GRID_ITEMS;
  }
}

function loadInitialIconPrefs(): HomeIconPreferences {
  if (typeof window === "undefined") return DEFAULT_HOME_ICON_PREFS;
  try {
    const raw = localStorage.getItem(HOME_ICON_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_HOME_ICON_PREFS;
    const parsed = JSON.parse(raw) as Partial<HomeIconPreferences>;
    const theme =
      parsed.theme === "dark" || parsed.theme === "liquid-glass" || parsed.theme === "default"
        ? parsed.theme
        : "default";
    const size = parsed.size === "large" ? "large" : "regular";
    return { theme, size };
  } catch {
    return DEFAULT_HOME_ICON_PREFS;
  }
}

export function useHomeGrid() {
  const [items, setItems] = useState<HomeGridItem[]>(loadInitialGrid);
  const [iconPreferences, setIconPreferences] =
    useState<HomeIconPreferences>(loadInitialIconPrefs);

  useEffect(() => {
    try {
      localStorage.setItem(HOME_GRID_STORAGE_KEY, JSON.stringify(items));
    } catch {
      // ignore storage quota errors
    }
  }, [items]);

  useEffect(() => {
    try {
      localStorage.setItem(
        HOME_ICON_PREFS_STORAGE_KEY,
        JSON.stringify(iconPreferences)
      );
    } catch {
      // ignore storage quota errors
    }
  }, [iconPreferences]);

  const reorderItem = useCallback((fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex) return;
    setItems((prev) => {
      if (
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= prev.length ||
        toIndex >= prev.length
      ) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }, []);

  const addWidget = useCallback(
    (appId: WorkspaceAppId, widgetId: HomeWidgetId, span: 1 | 2) => {
      const nextItem: HomeGridItem = {
        id: `widget-${widgetId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: "widget",
        appId,
        widgetId,
        span,
      };
      setItems((prev) => [...prev, nextItem]);
      return nextItem;
    },
    []
  );

  const removeWidget = useCallback((itemId: string) => {
    setItems((prev) =>
      prev.filter((item) => !(item.id === itemId && item.kind === "widget"))
    );
  }, []);

  const toggleWidgetSpan = useCallback((itemId: string) => {
    setItems((prev) =>
      prev.map((item) =>
        item.id === itemId && item.kind === "widget"
          ? { ...item, span: item.span === 2 ? 1 : 2 }
          : item
      )
    );
  }, []);

  const updateIconPreferences = useCallback(
    (patch: Partial<HomeIconPreferences>) => {
      setIconPreferences((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const resetGrid = useCallback(() => {
    setItems(DEFAULT_HOME_GRID_ITEMS);
    setIconPreferences(DEFAULT_HOME_ICON_PREFS);
  }, []);

  return {
    items,
    iconPreferences,
    reorderItem,
    addWidget,
    removeWidget,
    toggleWidgetSpan,
    updateIconPreferences,
    resetGrid,
  };
}
