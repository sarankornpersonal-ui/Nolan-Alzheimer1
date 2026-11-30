import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion, type PanInfo } from "motion/react";
import {
  AlarmClock,
  BellRing,
  CalendarCheck2,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  Globe,
  ImagePlus,
  Lock,
  Mic,
  MicOff,
  Minus,
  Pause,
  Play,
  Plus,
  Shuffle,
  SkipForward,
  Timer as TimerIcon,
  Trash2,
  Vibrate,
  VibrateOff,
  X,
  ZoomIn,
} from "lucide-react";
import type {
  CalendarEvent,
  ClockAlarmItem,
  ClockRegionConfig,
  ClockTimerState,
  LockScreenClockFont,
  LockScreenWallpaper,
  LockScreenWidgetId,
  NolanEngineMode,
  SessionStatus,
  SpokenLanguage,
  SpotifyPlaybackState,
  WorldClockCity,
  WorkspaceAppId,
} from "../types/assistant";
import {
  formatTimerRemaining,
  getZonedTimeParts,
} from "../hooks/useClock";
import { compressWallpaperImage } from "../hooks/useLockScreen";
import {
  AppleSettingsLiquidGlassIcon,
  CalendarLiquidGlassIcon,
  ClockLiquidGlassIcon,
  SpotifyLiquidGlassIcon,
} from "./AppGridWorkspace";

interface LockScreenOverlayProps {
  language: SpokenLanguage;
  wallpapers: LockScreenWallpaper[];
  activeWallpaper: LockScreenWallpaper;
  onSelectWallpaper: (id: string) => void;
  onUpdateWallpaper: (id: string, patch: Partial<LockScreenWallpaper>) => void;
  onAddWallpaper: (wp: LockScreenWallpaper) => void;
  onDeleteWallpaper: (id: string) => void;
  onUnlock: () => void;
  // Live app integrations for direct Lock Screen widgets & Nolan Mic
  status: SessionStatus;
  isMuted: boolean;
  subtitleText: string;
  spotifyPlayback: SpotifyPlaybackState | null;
  spotifyNotice: string | null;
  calendarEvents: CalendarEvent[];
  calendarNotice: string | null;
  clockRegion?: ClockRegionConfig;
  currentDate?: Date;
  worldClocks?: WorldClockCity[];
  clockAlarms?: ClockAlarmItem[];
  clockTimer?: ClockTimerState;
  clockTimerRemainingMs?: number;
  hapticEnabled: boolean;
  selectedEngine: NolanEngineMode;
  onStartNolan: () => void;
  onStopNolan: () => void;
  onToggleSpotifyPlay: () => void;
  onToggleSpotifyShuffle: () => void;
  onNextSpotifyTrack: () => void;
  onTestCalendarAlert: (ev?: CalendarEvent) => void;
  onPauseOrResumeTimer?: () => void;
  onStartQuickTimer?: (h: number, m: number, s: number) => void;
  onToggleHaptic: (enabled: boolean) => void;
  onChangeLanguage: (lang: SpokenLanguage) => void;
  onChangeEngine: (engine: NolanEngineMode) => void;
}

type LockViewMode = "lock" | "collections" | "customize";

interface WidgetCatalogItem {
  id: LockScreenWidgetId;
  appId: WorkspaceAppId;
  label: string;
  labelTh: string;
  renderIcon: (active?: boolean) => React.ReactNode;
}

const WIDGET_CATALOG: WidgetCatalogItem[] = [
  {
    id: "spotify-play",
    appId: "spotify",
    label: "Play",
    labelTh: "เล่นเพลง",
    renderIcon: (active) =>
      active ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 ml-0.5 fill-current" />,
  },
  {
    id: "spotify-shuffle",
    appId: "spotify",
    label: "Shuffle",
    labelTh: "สุ่มเพลง",
    renderIcon: () => <Shuffle className="w-5 h-5" />,
  },
  {
    id: "spotify-next",
    appId: "spotify",
    label: "Next",
    labelTh: "ถัดไป",
    renderIcon: () => <SkipForward className="w-5 h-5" />,
  },
  {
    id: "calendar-today",
    appId: "calendar",
    label: "Today",
    labelTh: "วันนี้",
    renderIcon: () => <CalendarDays className="w-5 h-5" />,
  },
  {
    id: "calendar-alert",
    appId: "calendar",
    label: "Alert",
    labelTh: "เตือน 5 น.",
    renderIcon: () => <BellRing className="w-5 h-5" />,
  },
  {
    id: "calendar-holiday",
    appId: "calendar",
    label: "Status",
    labelTh: "สถานะวัน",
    renderIcon: () => <CalendarCheck2 className="w-5 h-5" />,
  },
  {
    id: "settings-haptic",
    appId: "settings",
    label: "Haptic",
    labelTh: "ระบบสั่น",
    renderIcon: (active) =>
      active ? <Vibrate className="w-5 h-5" /> : <VibrateOff className="w-5 h-5" />,
  },
  {
    id: "settings-language",
    appId: "settings",
    label: "TH / EN",
    labelTh: "ภาษา",
    renderIcon: () => <Globe className="w-5 h-5" />,
  },
  {
    id: "settings-engine",
    appId: "settings",
    label: "Engine",
    labelTh: "โหมดเสียง",
    renderIcon: () => <Cpu className="w-5 h-5" />,
  },
  {
    id: "clock-world",
    appId: "clock",
    label: "World",
    labelTh: "เวลาโลก",
    renderIcon: () => <Clock className="w-5 h-5" />,
  },
  {
    id: "clock-alarm",
    appId: "clock",
    label: "Alarm",
    labelTh: "ปลุก",
    renderIcon: () => <AlarmClock className="w-5 h-5" />,
  },
  {
    id: "clock-timer",
    appId: "clock",
    label: "Timer",
    labelTh: "นับถอยหลัง",
    renderIcon: () => <TimerIcon className="w-5 h-5" />,
  },
];

const CLOCK_FONT_OPTIONS: Array<{
  id: LockScreenClockFont;
  className: string;
}> = [
  { id: "sans", className: "font-sans font-light tracking-tight" },
  { id: "bold", className: "font-sans font-black tracking-tighter" },
  { id: "serif", className: "font-serif font-normal tracking-normal" },
  { id: "mono", className: "font-mono font-medium tracking-tight" },
];

const CLOCK_COLORS = [
  "#FFFFFF",
  "#E2E8F0",
  "#0F172A",
  "#60A5FA",
  "#34D399",
  "#FBBF24",
];

function getFontClass(font: LockScreenClockFont): string {
  return CLOCK_FONT_OPTIONS.find((f) => f.id === font)?.className || "font-sans font-light tracking-tight";
}

export function LockScreenOverlay({
  language,
  wallpapers,
  activeWallpaper,
  onSelectWallpaper,
  onUpdateWallpaper,
  onAddWallpaper,
  onDeleteWallpaper,
  onUnlock,
  status,
  isMuted,
  subtitleText,
  spotifyPlayback,
  spotifyNotice,
  calendarEvents,
  calendarNotice,
  clockRegion,
  currentDate,
  worldClocks = [],
  clockAlarms = [],
  clockTimer,
  clockTimerRemainingMs = 0,
  hapticEnabled,
  selectedEngine,
  onStartNolan,
  onStopNolan,
  onToggleSpotifyPlay,
  onToggleSpotifyShuffle,
  onNextSpotifyTrack,
  onTestCalendarAlert,
  onPauseOrResumeTimer,
  onStartQuickTimer,
  onToggleHaptic,
  onChangeLanguage,
  onChangeEngine,
}: LockScreenOverlayProps) {
  const prefersReducedMotion = useReducedMotion();
  const isThai = language === "th";

  const [internalNow, setInternalNow] = useState<Date>(() => new Date());
  const [mode, setMode] = useState<LockViewMode>("lock");
  const [focusedIndex, setFocusedIndex] = useState<number>(() => {
    const idx = wallpapers.findIndex((w) => w.id === activeWallpaper.id);
    return idx >= 0 ? idx : 0;
  });

  // Draft state inside Customize mode
  const [draftWallpaper, setDraftWallpaper] = useState<LockScreenWallpaper>(activeWallpaper);
  const [showFontPopover, setShowFontPopover] = useState(false);
  const [showZoomPopover, setShowZoomPopover] = useState(false);
  const [showWidgetPicker, setShowWidgetPicker] = useState(false);
  const [pickerApp, setPickerApp] = useState<WorkspaceAppId | null>(null);
  const [calendarPeekText, setCalendarPeekText] = useState<string | null>(null);

  // Long press detector on Lock Screen
  const longPressTimerRef = useRef<number | null>(null);
  const holdOriginRef = useRef<{ x: number; y: number } | null>(null);
  const [isPressingHold, setIsPressingHold] = useState(false);

  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const galleryUploadInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (currentDate) return;
    const timer = window.setInterval(() => {
      setInternalNow(new Date());
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [currentDate]);

  useEffect(() => {
    const idx = wallpapers.findIndex((w) => w.id === activeWallpaper.id);
    if (idx >= 0) setFocusedIndex(idx);
  }, [activeWallpaper.id, wallpapers]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const effectiveTimeZone =
    clockRegion?.timeZone ||
    (typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : "Asia/Bangkok");
  const activeClockDate = currentDate || internalNow;
  const { dateStr, timeStr, isoDate } = useMemo(() => {
    const parts = getZonedTimeParts(activeClockDate, effectiveTimeZone);
    return {
      dateStr: parts.dateLabel,
      timeStr: parts.hhmm,
      isoDate: parts.isoDate,
    };
  }, [activeClockDate, effectiveTimeZone]);

  const todayEvents = useMemo(() => {
    return calendarEvents
      .filter((ev) => !ev.isHoliday && ev.startDate === isoDate)
      .sort((a, b) => (a.startTime || "").localeCompare(b.startTime || ""));
  }, [calendarEvents, isoDate]);

  const todayHoliday = useMemo(() => {
    return calendarEvents.find((ev) => ev.isHoliday && ev.startDate === isoDate) || null;
  }, [calendarEvents, isoDate]);

  const triggerHapticPulse = (ms = 12) => {
    if (hapticEnabled && typeof window !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate?.(ms);
      } catch {
        // ignore
      }
    }
  };

  const openCollections = () => {
    triggerHapticPulse(18);
    const idx = wallpapers.findIndex((w) => w.id === activeWallpaper.id);
    setFocusedIndex(idx >= 0 ? idx : 0);
    setMode("collections");
  };

  const enterCustomize = (wp: LockScreenWallpaper) => {
    if (wp.imageUrl && typeof window !== "undefined") {
      const img = new Image();
      img.src = wp.imageUrl;
      if (typeof img.decode === "function") {
        void img.decode().catch(() => {});
      }
    }
    setDraftWallpaper({ ...wp, widgets: [...wp.widgets] });
    setShowFontPopover(false);
    setShowZoomPopover(false);
    setShowWidgetPicker(false);
    setPickerApp(null);
    setMode("customize");
  };

  const handleBackdropPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Only trigger long-press when pressing directly on the Lock Screen canvas/clock area
    if ((e.target as HTMLElement).closest("button, input, a, [data-lock-interactive='true']")) {
      return;
    }
    holdOriginRef.current = { x: e.clientX, y: e.clientY };
    setIsPressingHold(true);
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
    }
    longPressTimerRef.current = window.setTimeout(() => {
      setIsPressingHold(false);
      holdOriginRef.current = null;
      openCollections();
    }, 520);
  };

  const handleBackdropPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!holdOriginRef.current) return;
    if (
      Math.hypot(
        e.clientX - holdOriginRef.current.x,
        e.clientY - holdOriginRef.current.y
      ) > 8
    ) {
      cancelLongPress();
    }
  };

  const cancelLongPress = () => {
    holdOriginRef.current = null;
    setIsPressingHold(false);
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  // Unlock gesture: Slide UP from bottom to open Home Screen
  const handleSwipeUnlockDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    if (info.offset.y < -40 || info.velocity.y < -250) {
      triggerHapticPulse(14);
      onUnlock();
    }
  };

  const handleUploadPhotoToDraft = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await compressWallpaperImage(file);
      setDraftWallpaper((prev) => ({
        ...prev,
        imageUrl: dataUrl,
        gradientCss: undefined,
      }));
    } catch {
      // ignore invalid file
    }
  };

  const handleUploadNewWallpaperToGallery = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await compressWallpaperImage(file);
      const newWp: LockScreenWallpaper = {
        id: `custom-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, "").slice(0, 18) || "Photo",
        imageUrl: dataUrl,
        clockFont: "sans",
        clockColor: "#FFFFFF",
        clockScale: 1,
        wallpaperZoom: 1,
        widgets: [],
        isCustom: true,
      };
      onAddWallpaper(newWp);
      setFocusedIndex(wallpapers.length);
      enterCustomize(newWp);
    } catch {
      // ignore invalid file
    }
  };

  const toggleDraftWidget = (widgetId: LockScreenWidgetId) => {
    setDraftWallpaper((prev) => {
      const exists = prev.widgets.includes(widgetId);
      if (exists) {
        return { ...prev, widgets: prev.widgets.filter((w) => w !== widgetId) };
      }
      if (prev.widgets.length >= 4) {
        return { ...prev, widgets: [...prev.widgets.slice(1), widgetId] };
      }
      return { ...prev, widgets: [...prev.widgets, widgetId] };
    });
  };

  const handleWidgetAction = (widgetId: LockScreenWidgetId) => {
    triggerHapticPulse(10);
    switch (widgetId) {
      case "spotify-play":
        onToggleSpotifyPlay();
        break;
      case "spotify-shuffle":
        onToggleSpotifyShuffle();
        break;
      case "spotify-next":
        onNextSpotifyTrack();
        break;
      case "calendar-today": {
        const nextEv = todayEvents[0];
        const msg = nextEv
          ? `${nextEv.allDay ? (isThai ? "ทั้งวัน" : "All-day") : nextEv.startTime} · ${nextEv.title}`
          : isThai
            ? "วันนี้ว่าง ไม่มีนัดหมาย"
            : "No events today";
        setCalendarPeekText(msg);
        window.setTimeout(() => setCalendarPeekText(null), 3600);
        break;
      }
      case "calendar-alert":
        onTestCalendarAlert(todayEvents[0]);
        break;
      case "calendar-holiday": {
        const msg = todayHoliday
          ? todayHoliday.title
          : todayEvents.length > 0
            ? isThai
              ? `วันนี้มี ${todayEvents.length} กิจกรรม`
              : `${todayEvents.length} event(s) today`
            : isThai
              ? "ไม่มีวันหยุดพิเศษวันนี้"
              : "Clear schedule";
        setCalendarPeekText(msg);
        window.setTimeout(() => setCalendarPeekText(null), 3600);
        break;
      }
      case "settings-haptic":
        onToggleHaptic(!hapticEnabled);
        break;
      case "settings-language":
        onChangeLanguage(language === "th" ? "en" : "th");
        break;
      case "settings-engine":
        onChangeEngine(selectedEngine === "gemini-live" ? "gemma-open" : "gemini-live");
        break;
      case "clock-world": {
        const preview = worldClocks[0]
          ? `${worldClocks[0].city}: ${getZonedTimeParts(activeClockDate, worldClocks[0].timeZone).hhmm}`
          : `${clockRegion?.cityLabel || "Local"}: ${timeStr}`;
        setCalendarPeekText(preview);
        window.setTimeout(() => setCalendarPeekText(null), 3200);
        break;
      }
      case "clock-alarm": {
        const nextAlarm = clockAlarms.find((a) => a.enabled);
        const msg = nextAlarm
          ? `${isThai ? "ปลุกถัดไป" : "Next Alarm"}: ${String(nextAlarm.hour).padStart(
              2,
              "0"
            )}:${String(nextAlarm.minute).padStart(2, "0")}`
          : isThai
            ? "ไม่มีนาฬิกาปลุกที่เปิดอยู่"
            : "No active alarms";
        setCalendarPeekText(msg);
        window.setTimeout(() => setCalendarPeekText(null), 3200);
        break;
      }
      case "clock-timer": {
        const isCounting =
          Boolean(clockTimer?.isRunning) ||
          (Boolean(clockTimer) &&
            clockTimerRemainingMs > 0 &&
            clockTimerRemainingMs < (clockTimer?.totalDurationMs || 0));
        if (isCounting) {
          onPauseOrResumeTimer?.();
        } else {
          onStartQuickTimer?.(0, 5, 0);
        }
        break;
      }
    }
  };

  const renderWidgetIconButton = (
    widgetId: LockScreenWidgetId,
    interactive = true,
    removable = false
  ) => {
    const item = WIDGET_CATALOG.find((w) => w.id === widgetId);
    if (!item) return null;

    let isActiveState = false;
    let badgeText: string | null = null;

    if (widgetId === "spotify-play") {
      isActiveState = Boolean(spotifyPlayback?.isPlaying);
    } else if (widgetId === "spotify-shuffle") {
      isActiveState = Boolean(spotifyPlayback?.shuffleState);
    } else if (widgetId === "calendar-today") {
      isActiveState = todayEvents.length > 0;
      badgeText = todayEvents.length > 0 ? String(todayEvents.length) : null;
    } else if (widgetId === "calendar-holiday") {
      isActiveState = Boolean(todayHoliday);
    } else if (widgetId === "settings-haptic") {
      isActiveState = hapticEnabled;
    } else if (widgetId === "settings-language") {
      badgeText = language.toUpperCase();
    } else if (widgetId === "settings-engine") {
      isActiveState = selectedEngine === "gemini-live";
    } else if (widgetId === "clock-alarm") {
      const activeCount = clockAlarms.filter((a) => a.enabled).length;
      isActiveState = activeCount > 0;
      badgeText = activeCount > 0 ? String(activeCount) : null;
    } else if (widgetId === "clock-timer") {
      isActiveState = Boolean(clockTimer?.isRunning);
      if (isActiveState && clockTimerRemainingMs > 0) {
        badgeText = formatTimerRemaining(clockTimerRemainingMs);
      }
    } else if (widgetId === "clock-world") {
      badgeText = worldClocks[0]
        ? getZonedTimeParts(activeClockDate, worldClocks[0].timeZone).hhmm
        : timeStr;
    }

    const activeColorClass =
      item.appId === "spotify" && isActiveState
        ? "bg-white/32 text-white border-white/55 ring-1 ring-emerald-400/40"
        : item.appId === "calendar" && isActiveState
          ? "bg-white/32 text-white border-white/55 ring-1 ring-rose-400/40"
          : item.appId === "clock" && isActiveState
            ? "bg-white/32 text-white border-white/55 ring-1 ring-amber-400/40"
            : item.appId === "settings" && isActiveState
              ? "bg-white/32 text-white border-white/55 ring-1 ring-blue-400/40"
              : "bg-white/18 hover:bg-white/28 text-white border-white/30";

    return (
      <div key={widgetId} className="relative">
        <button
          type="button"
          onClick={() => {
            if (!interactive) return;
            if (removable) {
              toggleDraftWidget(widgetId);
            } else {
              handleWidgetAction(widgetId);
            }
          }}
          aria-label={isThai ? item.labelTh : item.label}
          title={isThai ? item.labelTh : item.label}
          className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full backdrop-blur-xl border flex flex-col items-center justify-center shadow-lg transition-all cursor-pointer active:scale-90 ${activeColorClass}`}
        >
          {item.renderIcon(isActiveState)}
          {badgeText && (
            <span className="text-[9px] font-bold leading-none mt-0.5 tabular-nums">
              {badgeText}
            </span>
          )}
        </button>

        {removable && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleDraftWidget(widgetId);
            }}
            aria-label={`Remove ${item.label}`}
            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-zinc-200 text-zinc-900 flex items-center justify-center shadow cursor-pointer"
          >
            <Minus className="w-3 h-3 stroke-[3]" />
          </button>
        )}
      </div>
    );
  };

  const renderWallpaperSurface = (wp: LockScreenWallpaper) => (
    <div className="absolute inset-0 overflow-hidden bg-slate-900">
      {wp.imageUrl ? (
        <img
          src={wp.imageUrl}
          alt={wp.name}
          referrerPolicy="no-referrer"
          loading="eager"
          decoding="sync"
          draggable={false}
          style={{
            transform: `scale(${wp.wallpaperZoom || 1}) translateZ(0)`,
          }}
          className="w-full h-full object-cover select-none pointer-events-none transition-transform duration-150 gpu-layer"
        />
      ) : (
        <div
          style={{
            background:
              wp.gradientCss ||
              "linear-gradient(150deg, #D8E0E8 0%, #3B608C 52%, #0F172A 100%)",
            transform: `scale(${wp.wallpaperZoom || 1}) translateZ(0)`,
          }}
          className="w-full h-full transition-transform duration-150 gpu-layer"
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-black/35 via-black/10 to-transparent"
      />
    </div>
  );

  const isNolanActive =
    status === "connecting" || status === "listening" || status === "speaking";

  return (
    <div className="fixed inset-0 z-[80] overflow-hidden select-none bg-black">
      <AnimatePresence mode="sync" initial={false}>
        {/* ================= 1. ACTIVE LOCK SCREEN (Slide Up to Unlock) ================= */}
        {mode === "lock" && (
          <motion.div
            key="lock-screen-active"
            drag={prefersReducedMotion ? false : "y"}
            dragConstraints={{ top: -300, bottom: 0 }}
            dragElastic={0.2}
            dragSnapToOrigin
            onDragStart={cancelLongPress}
            onDragEnd={handleSwipeUnlockDragEnd}
            initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -220 }}
            transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
            onPointerDown={handleBackdropPointerDown}
            onPointerMove={handleBackdropPointerMove}
            onPointerUp={cancelLongPress}
            onPointerLeave={cancelLongPress}
            onPointerCancel={cancelLongPress}
            onContextMenu={(e) => {
              e.preventDefault();
              openCollections();
            }}
            className="absolute inset-0 w-full h-full flex flex-col justify-between bg-black touch-none gpu-layer"
          >
            {renderWallpaperSurface(activeWallpaper)}

            {/* Subtle scale aura during long-press */}
            {isPressingHold && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 ring-4 ring-inset ring-white/40 animate-pulse"
              />
            )}

            {/* Top Minimal Padlock (Tap to unlock) & Live Feedback Notice */}
            <div className="relative z-10 pt-[max(0.75rem,env(safe-area-inset-top))] px-5 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  triggerHapticPulse(12);
                  onUnlock();
                }}
                aria-label={isThai ? "ปลดล็อกหน้าจอ" : "Unlock"}
                className="w-7 h-7 rounded-full bg-black/25 backdrop-blur-md border border-white/20 text-white/80 hover:text-white flex items-center justify-center cursor-pointer transition-transform active:scale-90"
              >
                <Lock className="w-3.5 h-3.5" />
              </button>

              {(calendarPeekText || spotifyNotice || calendarNotice || (isNolanActive && subtitleText)) && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="px-4 py-1.5 rounded-full bg-black/55 backdrop-blur-xl border border-white/20 text-white text-xs sm:text-sm font-medium shadow-md max-w-md truncate pointer-events-none"
                >
                  {calendarPeekText ||
                    spotifyNotice ||
                    calendarNotice ||
                    subtitleText}
                </motion.div>
              )}
            </div>

            {/* Bottom Lock Screen Bar (Matches Lock_Screen_1b0124c0.png) */}
            <div className="relative z-10 px-6 sm:px-9 md:px-12 pb-[max(3.25rem,calc(env(safe-area-inset-bottom)+2.5rem))] flex items-end justify-between gap-4">
              {/* Bottom-Left: Date & Live Clock */}
              <div
                style={{
                  color: activeWallpaper.clockColor || "#FFFFFF",
                  transform: `scale(${activeWallpaper.clockScale || 1})`,
                  transformOrigin: "bottom left",
                }}
                className="leading-none drop-shadow-[0_2px_14px_rgba(0,0,0,0.28)] pointer-events-none"
              >
                <p className="text-sm sm:text-base font-medium tracking-tight opacity-95 mb-1">
                  {dateStr}
                </p>
                <p
                  className={`text-[54px] sm:text-[66px] leading-[0.95] tabular-nums ${getFontClass(
                    activeWallpaper.clockFont
                  )}`}
                >
                  {timeStr}
                </p>
              </div>

              {/* Bottom-Center: Home Indicator Bar with upward swipe unlock gesture */}
              <div
                onClick={() => {
                  triggerHapticPulse(14);
                  onUnlock();
                }}
                className="absolute left-1/2 -translate-x-1/2 bottom-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-col items-center gap-1 cursor-pointer select-none group"
                aria-label={isThai ? "เลื่อนขึ้นเพื่อเปิดหน้าโฮม" : "Swipe up to open"}
              >
                <span className="text-[10px] font-medium tracking-wider uppercase text-white/55 group-hover:text-white/85 transition-colors whitespace-nowrap">
                  {isThai ? "เลื่อนขึ้นเพื่อเปิด" : "Swipe up to open"}
                </span>
                <span className="block w-36 sm:w-44 h-1 rounded-full bg-white/80 group-hover:bg-white transition-colors shadow-xs" />
              </div>

              {/* Bottom-Right: Interactive App Widgets + Blue Nolan Mic */}
              <div
                className="flex items-center gap-2.5 sm:gap-3"
                data-lock-interactive="true"
                onPointerDownCapture={(e) => e.stopPropagation()}
              >
                {activeWallpaper.widgets.length > 0 && (
                  <div className="flex items-center gap-2">
                    {activeWallpaper.widgets.map((widgetId) =>
                      renderWidgetIconButton(widgetId, true, false)
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    triggerHapticPulse(12);
                    if (isNolanActive) {
                      onStopNolan();
                    } else {
                      onStartNolan();
                    }
                  }}
                  aria-label={isNolanActive ? "Stop Nolan" : "Start Nolan"}
                  title={isNolanActive ? "Stop Nolan" : "Talk to Nolan"}
                  className={`w-12 h-12 rounded-full flex items-center justify-center shadow-sm transition-all cursor-pointer active:scale-90 ${
                    isNolanActive
                      ? "bg-[#FF3B30] text-white ring-2 ring-white/30"
                      : "bg-[#007AFF] hover:bg-[#0066D6] text-white"
                  }`}
                >
                  {isNolanActive && isMuted ? (
                    <MicOff className="w-5 h-5" />
                  ) : (
                    <Mic className="w-5 h-5" />
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {/* ================= 2. COLLECTIONS GALLERY CAROUSEL (Matches Customize_5db9f49d.png) ================= */}
        {mode === "collections" && (
          <motion.div
            key="lock-screen-collections"
            initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.98 }}
            transition={{ duration: prefersReducedMotion ? 0.08 : 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0 w-full h-full bg-black text-white flex flex-col justify-between pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] px-4 gpu-layer"
          >
            <input
              ref={galleryUploadInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleUploadNewWallpaperToGallery}
              className="hidden"
            />

            {/* Top Header */}
            <div className="flex items-center justify-between max-w-5xl w-full mx-auto px-2">
              <button
                type="button"
                onClick={() => galleryUploadInputRef.current?.click()}
                aria-label={isThai ? "เพิ่มวอลล์เปเปอร์ใหม่" : "Add new wallpaper"}
                title={isThai ? "เพิ่มวอลล์เปเปอร์ใหม่" : "Add wallpaper"}
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <Plus className="w-5 h-5" />
              </button>

              <h2 className="text-xs sm:text-sm font-medium tracking-[0.18em] uppercase text-white/95">
                COLLECTIONS
              </h2>

              <button
                type="button"
                onClick={() => setMode("lock")}
                aria-label="Close collections"
                className="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Horizontal Wallpaper Cards Stage (Swipe Left / Right when multiple templates exist) */}
            <div className="flex-1 flex items-center justify-center overflow-hidden py-4 relative">
              {wallpapers.length > 1 && focusedIndex > 0 && (
                <button
                  type="button"
                  onClick={() => setFocusedIndex((i) => Math.max(0, i - 1))}
                  aria-label="Previous template"
                  className="hidden sm:flex absolute left-4 z-30 w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 border border-white/20 items-center justify-center cursor-pointer transition-colors"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}

              <motion.div
                drag={wallpapers.length > 1 && !prefersReducedMotion ? "x" : false}
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.22}
                onDragEnd={(_e, info) => {
                  if (wallpapers.length <= 1) return;
                  if (info.offset.x < -48 || info.velocity.x < -280) {
                    setFocusedIndex((prev) => Math.min(wallpapers.length - 1, prev + 1));
                  } else if (info.offset.x > 48 || info.velocity.x > 280) {
                    setFocusedIndex((prev) => Math.max(0, prev - 1));
                  }
                }}
                className="flex items-center justify-center gap-4 sm:gap-8 w-full max-w-6xl px-2 touch-pan-y"
              >
                {wallpapers.map((wp, idx) => {
                  const offset = idx - focusedIndex;
                  if (Math.abs(offset) > 1 && wallpapers.length > 3) return null;
                  const isFocused = idx === focusedIndex;

                  return (
                    <motion.div
                      key={wp.id}
                      layout
                      onClick={() => {
                        if (isFocused) {
                          triggerHapticPulse(14);
                          onSelectWallpaper(wp.id);
                          setMode("lock");
                        } else {
                          setFocusedIndex(idx);
                        }
                      }}
                      animate={{
                        scale: isFocused ? 1 : 0.88,
                        opacity: isFocused ? 1 : 0.72,
                      }}
                      transition={{ type: "spring", stiffness: 360, damping: 32 }}
                      className={`relative rounded-[28px] overflow-hidden cursor-pointer shrink-0 shadow-2xl border gpu-layer ${
                        isFocused
                          ? "w-[min(74vw,660px)] max-h-[52dvh] aspect-[16/10] border-white/30 z-10"
                          : "hidden sm:block w-[22vw] max-w-[260px] max-h-[40dvh] aspect-[16/10] border-white/10"
                      }`}
                    >
                      {renderWallpaperSurface(wp)}

                      {/* Delete button on custom wallpapers */}
                      {isFocused && wp.isCustom && wallpapers.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteWallpaper(wp.id);
                          }}
                          aria-label="Delete wallpaper"
                          className="absolute top-3 right-3 z-20 w-10 h-10 rounded-full bg-black/55 hover:bg-red-600 text-white flex items-center justify-center backdrop-blur-md cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}

                      {/* Live Mini Preview Overlay (Clock + Placed Widgets) */}
                      <div className="absolute inset-x-5 bottom-4 flex items-end justify-between pointer-events-none">
                        <div
                          style={{
                            color: wp.clockColor || "#FFFFFF",
                            transform: `scale(${Math.min(1.05, wp.clockScale * 0.72)})`,
                            transformOrigin: "bottom left",
                          }}
                          className="leading-none drop-shadow"
                        >
                          <p className="text-xs font-medium opacity-90 mb-0.5">{dateStr}</p>
                          <p className={`text-4xl tabular-nums ${getFontClass(wp.clockFont)}`}>
                            {timeStr}
                          </p>
                        </div>

                        {wp.widgets.length > 0 && (
                          <div className="flex items-center gap-1.5 scale-75 origin-bottom-right">
                            {wp.widgets.map((wid) => renderWidgetIconButton(wid, false, false))}
                          </div>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </motion.div>

              {wallpapers.length > 1 && focusedIndex < wallpapers.length - 1 && (
                <button
                  type="button"
                  onClick={() => setFocusedIndex((i) => Math.min(wallpapers.length - 1, i + 1))}
                  aria-label="Next template"
                  className="hidden sm:flex absolute right-4 z-30 w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 border border-white/20 items-center justify-center cursor-pointer transition-colors"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Bottom Dots (only when user has 2+ templates) + Customize Blue CTA */}
            <div className="flex flex-col items-center gap-4 pb-2">
              {wallpapers.length > 1 && (
                <div className="flex items-center gap-2">
                  {wallpapers.map((wp, idx) => (
                    <button
                      key={wp.id}
                      type="button"
                      onClick={() => setFocusedIndex(idx)}
                      aria-label={wp.name}
                      className={`w-2 h-2 rounded-full transition-all cursor-pointer ${
                        idx === focusedIndex ? "bg-white scale-110" : "bg-white/35"
                      }`}
                    />
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  const target = wallpapers[focusedIndex] || activeWallpaper;
                  onSelectWallpaper(target.id);
                  enterCustomize(target);
                }}
                className="h-11 px-7 rounded-full bg-[#007AFF] hover:bg-[#0066D6] text-white text-sm font-medium shadow-lg transition-transform active:scale-95 cursor-pointer inline-flex items-center justify-center"
              >
                Customize
              </button>
            </div>
          </motion.div>
        )}

        {/* ================= 3. CUSTOMIZE WALLPAPER & WIDGETS (Matches Customize_Wallpaper_1398a618.png & Customize_Font___Color_82089bfd.png) ================= */}
        {mode === "customize" && (
          <motion.div
            key="lock-screen-customize"
            initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.99 }}
            transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0 w-full h-full flex flex-col justify-between bg-black gpu-layer"
          >
            {renderWallpaperSurface(draftWallpaper)}

            <input
              ref={wallpaperInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleUploadPhotoToDraft}
              className="hidden"
            />

            {/* Top Action Bar: Cancel | Photo & Zoom Tools | Done */}
            <div className="relative z-20 flex items-center justify-between px-5 sm:px-8 pt-[max(1.25rem,env(safe-area-inset-top))]">
              <button
                type="button"
                onClick={() => setMode("collections")}
                className="h-10 px-5 rounded-full bg-[#007AFF] hover:bg-[#0066D6] text-white text-sm font-medium shadow-md transition-transform active:scale-95 cursor-pointer inline-flex items-center justify-center"
              >
                Cancel
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => wallpaperInputRef.current?.click()}
                  aria-label={isThai ? "โหลดรูปพื้นหลัง" : "Load photo"}
                  title={isThai ? "โหลดรูปพื้นหลัง" : "Load photo"}
                  className="w-10 h-10 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-xl border border-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowZoomPopover((prev) => !prev);
                    setShowFontPopover(false);
                  }}
                  aria-label={isThai ? "ขยายพื้นหลัง" : "Zoom background"}
                  title={isThai ? "ขยายพื้นหลัง" : "Zoom background"}
                  className={`w-10 h-10 rounded-full backdrop-blur-xl border flex items-center justify-center transition-colors cursor-pointer ${
                    showZoomPopover
                      ? "bg-[#007AFF] text-white border-white/40"
                      : "bg-black/45 hover:bg-black/65 text-white border-white/25"
                  }`}
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  triggerHapticPulse(14);
                  onUpdateWallpaper(draftWallpaper.id, draftWallpaper);
                  onSelectWallpaper(draftWallpaper.id);
                  setMode("lock");
                }}
                className="h-10 px-5 rounded-full bg-[#007AFF] hover:bg-[#0066D6] text-white text-sm font-medium shadow-md transition-transform active:scale-95 cursor-pointer inline-flex items-center justify-center"
              >
                Done
              </button>
            </div>

            {/* Wallpaper Zoom Popover */}
            <AnimatePresence>
              {showZoomPopover && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="relative z-30 mx-auto mt-3 px-5 py-3 rounded-2xl bg-white/80 backdrop-blur-2xl border border-white/60 shadow-xl flex items-center gap-3 text-zinc-900"
                >
                  <ZoomIn className="w-4 h-4 text-zinc-600 shrink-0" />
                  <input
                    type="range"
                    min={1}
                    max={2.2}
                    step={0.02}
                    value={draftWallpaper.wallpaperZoom}
                    aria-label="Wallpaper zoom"
                    onChange={(e) =>
                      setDraftWallpaper((prev) => ({
                        ...prev,
                        wallpaperZoom: Number(e.target.value),
                      }))
                    }
                    className="w-40 accent-[#007AFF] cursor-pointer"
                  />
                  <span className="text-xs font-mono tabular-nums text-zinc-700 w-9 text-right">
                    {draftWallpaper.wallpaperZoom.toFixed(1)}x
                  </span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Bottom Editable Frames */}
            <div className="relative z-20 px-5 sm:px-8 pb-[max(1.5rem,env(safe-area-inset-bottom))] flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4">
              {/* Bottom-Left: Font & Color Popover + Clickable Clock Frame */}
              <div className="relative">
                <AnimatePresence>
                  {showFontPopover && (
                    <motion.div
                      initial={{ opacity: 0, y: 10, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 10, scale: 0.96 }}
                      transition={{ duration: 0.18 }}
                      className="mb-3 w-[290px] sm:w-[330px] rounded-[24px] p-4 bg-white/65 backdrop-blur-2xl border border-white/70 shadow-2xl text-black space-y-3.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-black">
                          Font &amp; Color
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowFontPopover(false)}
                          aria-label="Close font panel"
                          className="w-6 h-6 rounded-full bg-black/10 hover:bg-black/20 flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Font Options ("12") */}
                      <div className="grid grid-cols-4 gap-2">
                        {CLOCK_FONT_OPTIONS.map((fontOpt) => {
                          const selected = draftWallpaper.clockFont === fontOpt.id;
                          return (
                            <button
                              key={fontOpt.id}
                              type="button"
                              onClick={() =>
                                setDraftWallpaper((prev) => ({
                                  ...prev,
                                  clockFont: fontOpt.id,
                                }))
                              }
                              className={`py-2 rounded-xl text-2xl transition-all cursor-pointer ${
                                fontOpt.className
                              } ${
                                selected
                                  ? "bg-white text-black shadow-sm ring-2 ring-[#007AFF]"
                                  : "bg-black/5 text-black/60 hover:bg-white/60"
                              }`}
                            >
                              12
                            </button>
                          );
                        })}
                      </div>

                      {/* Color Swatches */}
                      <div className="flex items-center justify-between gap-2 px-1">
                        {CLOCK_COLORS.map((hex) => {
                          const picked =
                            draftWallpaper.clockColor.toUpperCase() === hex.toUpperCase();
                          return (
                            <button
                              key={hex}
                              type="button"
                              onClick={() =>
                                setDraftWallpaper((prev) => ({
                                  ...prev,
                                  clockColor: hex,
                                }))
                              }
                              aria-label={hex}
                              style={{ backgroundColor: hex }}
                              className={`w-6 h-6 rounded-full border border-black/15 cursor-pointer transition-transform ${
                                picked ? "ring-2 ring-offset-2 ring-[#007AFF] scale-110" : ""
                              }`}
                            />
                          );
                        })}
                      </div>

                      {/* Clock Scale Slider (A --- A) */}
                      <div className="flex items-center gap-2.5 pt-0.5">
                        <span className="text-[11px] font-medium text-zinc-700">A</span>
                        <input
                          type="range"
                          min={0.75}
                          max={1.45}
                          step={0.02}
                          value={draftWallpaper.clockScale}
                          aria-label="Clock size"
                          onChange={(e) =>
                            setDraftWallpaper((prev) => ({
                              ...prev,
                              clockScale: Number(e.target.value),
                            }))
                          }
                          className="flex-1 accent-white cursor-pointer"
                        />
                        <span className="text-base font-semibold text-zinc-900">A</span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <button
                  type="button"
                  onClick={() => {
                    setShowFontPopover((prev) => !prev);
                    setShowZoomPopover(false);
                  }}
                  style={{
                    color: draftWallpaper.clockColor || "#FFFFFF",
                  }}
                  className="text-left rounded-2xl border-2 border-white/75 px-4 py-2 bg-white/5 hover:bg-white/10 backdrop-blur-xs transition-colors cursor-pointer"
                >
                  <div
                    style={{
                      transform: `scale(${draftWallpaper.clockScale || 1})`,
                      transformOrigin: "bottom left",
                    }}
                    className="leading-none"
                  >
                    <p className="text-sm sm:text-base font-medium opacity-95 mb-1">
                      {dateStr}
                    </p>
                    <p
                      className={`text-[50px] sm:text-[60px] leading-[0.95] tabular-nums ${getFontClass(
                        draftWallpaper.clockFont
                      )}`}
                    >
                      {timeStr}
                    </p>
                  </div>
                </button>
              </div>

              {/* Bottom-Center Static Bar Preview */}
              <div className="hidden sm:block absolute left-1/2 -translate-x-1/2 bottom-[max(0.75rem,env(safe-area-inset-bottom))] pointer-events-none">
                <span className="block w-36 h-1.5 rounded-full bg-white/90" />
              </div>

              {/* Bottom-Right: + ADD WIDGETS Box */}
              <div className="relative">
                <div
                  onClick={() => {
                    setShowWidgetPicker(true);
                    setPickerApp(null);
                  }}
                  className="min-w-[210px] sm:min-w-[240px] min-h-[96px] rounded-2xl border-2 border-white/75 px-4 py-3 bg-black/25 hover:bg-black/35 backdrop-blur-md flex items-center justify-center gap-2.5 cursor-pointer transition-colors"
                >
                  {draftWallpaper.widgets.length === 0 ? (
                    <span className="text-xs font-medium tracking-wide text-white/90">
                      + ADD WIDGETS
                    </span>
                  ) : (
                    <>
                      <div className="flex items-center gap-2">
                        {draftWallpaper.widgets.map((wid) =>
                          renderWidgetIconButton(wid, true, true)
                        )}
                      </div>
                      {draftWallpaper.widgets.length < 4 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowWidgetPicker(true);
                            setPickerApp(null);
                          }}
                          aria-label="Add widget"
                          className="w-10 h-10 rounded-full bg-white/30 hover:bg-white/45 text-white flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* 4-Step App -> Widget Picker Modal */}
            <AnimatePresence>
              {showWidgetPicker && (
                <div
                  role="dialog"
                  aria-modal="true"
                  onClick={() => setShowWidgetPicker(false)}
                  className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
                >
                  <motion.div
                    initial={{ opacity: 0, y: 24, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 24, scale: 0.96 }}
                    transition={{ duration: 0.2 }}
                    onClick={(e) => e.stopPropagation()}
                    className="w-full max-w-md rounded-[28px] bg-white/90 backdrop-blur-2xl border border-white/70 p-5 text-black shadow-2xl space-y-4"
                  >
                    {/* Header */}
                    <div className="flex items-center justify-between">
                      {pickerApp ? (
                        <button
                          type="button"
                          onClick={() => setPickerApp(null)}
                          className="w-10 h-10 rounded-full bg-zinc-200/80 hover:bg-zinc-300 text-black flex items-center justify-center cursor-pointer"
                          aria-label="Back to apps"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                      ) : (
                        <div className="w-10" />
                      )}

                      <h3 className="text-base font-semibold text-black capitalize">
                        {pickerApp || "Widgets"}
                      </h3>

                      <button
                        type="button"
                        onClick={() => setShowWidgetPicker(false)}
                        aria-label="Close widget picker"
                        className="w-10 h-10 rounded-full bg-zinc-200/80 hover:bg-zinc-300 text-black flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Step 1: Pick Application OR Step 2: Pick Widget inside Selected App */}
                    {!pickerApp ? (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-2">
                        <button
                          type="button"
                          onClick={() => setPickerApp("spotify")}
                          className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-black/5 transition-colors cursor-pointer"
                        >
                          <SpotifyLiquidGlassIcon size="sm" />
                          <span className="text-xs font-medium">Spotify</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setPickerApp("calendar")}
                          className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-black/5 transition-colors cursor-pointer"
                        >
                          <CalendarLiquidGlassIcon size="sm" />
                          <span className="text-xs font-medium">
                            {isThai ? "ปฏิทิน" : "Calendar"}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setPickerApp("clock")}
                          className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-black/5 transition-colors cursor-pointer"
                        >
                          <ClockLiquidGlassIcon
                            size="sm"
                            timeZone={effectiveTimeZone}
                            date={activeClockDate}
                          />
                          <span className="text-xs font-medium">
                            {isThai ? "นาฬิกา" : "Clock"}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setPickerApp("settings")}
                          className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-black/5 transition-colors cursor-pointer"
                        >
                          <AppleSettingsLiquidGlassIcon size="sm" />
                          <span className="text-xs font-medium">
                            {isThai ? "การตั้งค่า" : "Settings"}
                          </span>
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-3 gap-2.5 py-2">
                        {WIDGET_CATALOG.filter((w) => w.appId === pickerApp).map((widget) => {
                          const isAdded = draftWallpaper.widgets.includes(widget.id);
                          return (
                            <button
                              key={widget.id}
                              type="button"
                              onClick={() => toggleDraftWidget(widget.id)}
                              className={`relative flex flex-col items-center gap-2 p-3.5 rounded-2xl border transition-all cursor-pointer ${
                                isAdded
                                  ? "bg-[#007AFF]/10 border-[#007AFF] text-[#007AFF]"
                                  : "bg-zinc-100/90 hover:bg-zinc-200/80 border-transparent text-zinc-900"
                              }`}
                            >
                              <div className="w-11 h-11 rounded-full bg-white shadow-xs flex items-center justify-center">
                                {widget.renderIcon(isAdded)}
                              </div>
                              <span className="text-xs font-medium truncate max-w-full">
                                {isThai ? widget.labelTh : widget.label}
                              </span>
                              {isAdded && (
                                <span className="absolute top-2 right-2 w-4 h-4 rounded-full bg-[#007AFF] text-white flex items-center justify-center">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </motion.div>
                </div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
