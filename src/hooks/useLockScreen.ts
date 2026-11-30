import { useCallback, useEffect, useMemo, useState } from "react";
import type { HomeScreenTemplate, LockScreenWallpaper } from "../types/assistant";

const LOCK_SCREEN_STORAGE_KEY = "nolan_lock_screen_v2";
const LEGACY_LOCK_SCREEN_STORAGE_KEY = "nolan_lock_screen_v1";
const HOME_TEMPLATES_STORAGE_KEY = "nolan_home_templates_v1";

export const DEFAULT_LOCK_WALLPAPERS: LockScreenWallpaper[] = [
  {
    id: "default-grain-blue",
    name: "Grain Blue",
    imageUrl: "/assets/aistudio/2_735ef0f5.png",
    clockFont: "sans",
    clockColor: "#FFFFFF",
    clockScale: 1,
    wallpaperZoom: 1,
    widgets: [],
  },
];

interface StoredLockScreenState {
  activeWallpaperId: string;
  wallpapers: LockScreenWallpaper[];
}

interface StoredHomeScreenState {
  activeTemplateId: string | null;
  templates: HomeScreenTemplate[];
}

function loadInitialLockState(): StoredLockScreenState {
  if (typeof window === "undefined") {
    return {
      activeWallpaperId: "default-grain-blue",
      wallpapers: DEFAULT_LOCK_WALLPAPERS,
    };
  }
  try {
    const rawV2 = localStorage.getItem(LOCK_SCREEN_STORAGE_KEY);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<StoredLockScreenState>;
      const wallpapers =
        Array.isArray(parsed.wallpapers) && parsed.wallpapers.length > 0
          ? parsed.wallpapers
          : DEFAULT_LOCK_WALLPAPERS;
      const activeWallpaperId =
        parsed.activeWallpaperId &&
        wallpapers.some((w) => w.id === parsed.activeWallpaperId)
          ? parsed.activeWallpaperId
          : wallpapers[0].id;
      return { activeWallpaperId, wallpapers };
    }

    // Smooth migration from v1: preserve customized primary wallpaper and any custom user templates,
    // while removing uncreated side placeholder templates.
    const rawV1 = localStorage.getItem(LEGACY_LOCK_SCREEN_STORAGE_KEY);
    if (rawV1) {
      const parsed = JSON.parse(rawV1) as Partial<StoredLockScreenState>;
      const filtered = (parsed.wallpapers || []).filter(
        (w) => w.id === "default-grain-blue" || w.isCustom
      );
      const wallpapers = filtered.length > 0 ? filtered : DEFAULT_LOCK_WALLPAPERS;
      const activeWallpaperId =
        parsed.activeWallpaperId &&
        wallpapers.some((w) => w.id === parsed.activeWallpaperId)
          ? parsed.activeWallpaperId
          : wallpapers[0].id;
      return { activeWallpaperId, wallpapers };
    }
  } catch {
    // ignore invalid cache
  }
  return {
    activeWallpaperId: "default-grain-blue",
    wallpapers: DEFAULT_LOCK_WALLPAPERS,
  };
}

function loadInitialHomeState(): StoredHomeScreenState {
  if (typeof window === "undefined") {
    return { activeTemplateId: null, templates: [] };
  }
  try {
    const raw = localStorage.getItem(HOME_TEMPLATES_STORAGE_KEY);
    if (!raw) return { activeTemplateId: null, templates: [] };
    const parsed = JSON.parse(raw) as Partial<StoredHomeScreenState>;
    const templates = Array.isArray(parsed.templates) ? parsed.templates : [];
    const activeTemplateId =
      parsed.activeTemplateId &&
      templates.some((t) => t.id === parsed.activeTemplateId)
        ? parsed.activeTemplateId
        : null;
    return { activeTemplateId, templates };
  } catch {
    return { activeTemplateId: null, templates: [] };
  }
}

export async function compressWallpaperImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) {
        reject(new Error("Empty file"));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const maxDim = 1600;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        try {
          resolve(canvas.toDataURL("image/jpeg", 0.84));
        } catch {
          resolve(dataUrl);
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function useLockScreen() {
  const [state, setState] = useState<StoredLockScreenState>(loadInitialLockState);
  const [homeState, setHomeState] = useState<StoredHomeScreenState>(loadInitialHomeState);

  useEffect(() => {
    try {
      localStorage.setItem(LOCK_SCREEN_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state]);

  useEffect(() => {
    try {
      localStorage.setItem(HOME_TEMPLATES_STORAGE_KEY, JSON.stringify(homeState));
    } catch {
      // ignore storage quota errors
    }
  }, [homeState]);

  const activeWallpaper = useMemo(() => {
    return (
      state.wallpapers.find((w) => w.id === state.activeWallpaperId) ||
      state.wallpapers[0] ||
      DEFAULT_LOCK_WALLPAPERS[0]
    );
  }, [state]);

  const activeHomeTemplate = useMemo(() => {
    if (!homeState.activeTemplateId) return null;
    return (
      homeState.templates.find((t) => t.id === homeState.activeTemplateId) || null
    );
  }, [homeState]);

  const selectWallpaper = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      activeWallpaperId: prev.wallpapers.some((w) => w.id === id)
        ? id
        : prev.activeWallpaperId,
    }));
  }, []);

  const updateWallpaper = useCallback(
    (id: string, patch: Partial<LockScreenWallpaper>) => {
      setState((prev) => ({
        ...prev,
        wallpapers: prev.wallpapers.map((w) =>
          w.id === id ? { ...w, ...patch } : w
        ),
      }));
    },
    []
  );

  const addWallpaper = useCallback((wallpaper: LockScreenWallpaper) => {
    setState((prev) => ({
      activeWallpaperId: wallpaper.id,
      wallpapers: [...prev.wallpapers, wallpaper],
    }));
  }, []);

  const deleteWallpaper = useCallback((id: string) => {
    setState((prev) => {
      if (prev.wallpapers.length <= 1) return prev;
      const next = prev.wallpapers.filter((w) => w.id !== id);
      const activeWallpaperId =
        prev.activeWallpaperId === id
          ? next[0].id
          : prev.activeWallpaperId;
      return { activeWallpaperId, wallpapers: next };
    });
  }, []);

  // Home screen template & background actions
  const selectHomeTemplate = useCallback((id: string | null) => {
    setHomeState((prev) => ({
      ...prev,
      activeTemplateId:
        id && prev.templates.some((t) => t.id === id) ? id : null,
    }));
  }, []);

  const addHomeTemplate = useCallback((tpl: HomeScreenTemplate) => {
    setHomeState((prev) => ({
      activeTemplateId: tpl.id,
      templates: [...prev.templates, tpl],
    }));
  }, []);

  const updateHomeTemplate = useCallback(
    (id: string, patch: Partial<HomeScreenTemplate>) => {
      setHomeState((prev) => ({
        ...prev,
        templates: prev.templates.map((t) =>
          t.id === id ? { ...t, ...patch } : t
        ),
      }));
    },
    []
  );

  const deleteHomeTemplate = useCallback((id: string) => {
    setHomeState((prev) => {
      const next = prev.templates.filter((t) => t.id !== id);
      const activeTemplateId =
        prev.activeTemplateId === id
          ? next[0]?.id ?? null
          : prev.activeTemplateId;
      return { activeTemplateId, templates: next };
    });
  }, []);

  return {
    wallpapers: state.wallpapers,
    activeWallpaperId: state.activeWallpaperId,
    activeWallpaper,
    selectWallpaper,
    updateWallpaper,
    addWallpaper,
    deleteWallpaper,
    homeTemplates: homeState.templates,
    activeHomeTemplateId: homeState.activeTemplateId,
    activeHomeTemplate,
    selectHomeTemplate,
    addHomeTemplate,
    updateHomeTemplate,
    deleteHomeTemplate,
  };
}
