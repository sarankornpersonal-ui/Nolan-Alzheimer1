import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  BellRing,
  CalendarDays,
  ChevronLeft,
  Clock,
  Cpu,
  Globe,
  ImagePlus,
  Maximize2,
  Minimize2,
  Minus,
  Music,
  Palette,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Timer as TimerIcon,
  Vibrate,
  VibrateOff,
  X,
} from "lucide-react";
import type {
  CalendarEvent,
  ClockRegionConfig,
  ClockTimerState,
  HomeGridItem,
  HomeIconPreferences,
  HomeIconSize,
  HomeIconTheme,
  HomeWidgetId,
  NolanEngineMode,
  SpokenLanguage,
  SpotifyPlaybackState,
  WorldClockCity,
  WorkspaceAppId,
} from "../types/assistant";
import {
  formatTimerRemaining,
  getRelativeTimezoneSummary,
  getZonedTimeParts,
} from "../hooks/useClock";

interface AppGridWorkspaceProps {
  language: SpokenLanguage;
  items: HomeGridItem[];
  iconPreferences: HomeIconPreferences;
  isEditingGrid: boolean;
  showWidgetPicker: boolean;
  hasCustomBackground?: boolean;
  spotifyConnected: boolean;
  spotifyPlayback: SpotifyPlaybackState | null;
  calendarEvents: CalendarEvent[];
  clockRegion?: ClockRegionConfig;
  currentDate?: Date;
  worldClocks?: WorldClockCity[];
  clockTimer?: ClockTimerState;
  clockTimerRemainingMs?: number;
  hapticEnabled: boolean;
  selectedEngine: NolanEngineMode;
  autoGreeting: boolean;
  onOpenApp: (appId: WorkspaceAppId) => void;
  onReorderItem: (fromIndex: number, toIndex: number) => void;
  onAddWidget: (appId: WorkspaceAppId, widgetId: HomeWidgetId, span: 1 | 2) => void;
  onRemoveWidget: (itemId: string) => void;
  onToggleWidgetSpan: (itemId: string) => void;
  onUpdateIconPreferences: (patch: Partial<HomeIconPreferences>) => void;
  onOpenWallpaperCustomize: () => void;
  onResetGrid: () => void;
  onSetEditingGrid: (editing: boolean) => void;
  onSetShowWidgetPicker: (show: boolean) => void;
  onToggleSpotifyPlay: () => void;
  onNextSpotifyTrack: () => void;
  onPrevSpotifyTrack: () => void;
  onToggleSpotifyShuffle: () => void;
  onTestCalendarAlert: (ev?: CalendarEvent) => void;
  onPauseOrResumeTimer?: () => void;
  onStartQuickTimer?: (h: number, m: number, s: number) => void;
  onCancelTimer?: () => void;
  onToggleHaptic: (enabled: boolean) => void;
  onChangeLanguage: (lang: SpokenLanguage) => void;
  onChangeEngine: (engine: NolanEngineMode) => void;
  onToggleAutoGreeting: (enabled: boolean) => void;
}

function getAppTileBoxClass(
  size: "sm" | "lg",
  iconSize: HomeIconSize = "regular"
): string {
  if (size === "sm") return "w-10 h-10 rounded-[11px]";
  if (iconSize === "large") return "w-24 h-24 sm:w-[104px] sm:h-[104px] rounded-[26px]";
  return "w-20 h-20 sm:w-22 sm:h-22 rounded-[22px]";
}

function SpotifyGlyphSvg({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M5.2 9.4C9.7 8.1 14.9 8.4 18.8 10.6"
        stroke="currentColor"
        strokeWidth="2.35"
        strokeLinecap="round"
      />
      <path
        d="M6.4 13.1C10.1 12.1 14.2 12.4 17.3 14.2"
        stroke="currentColor"
        strokeWidth="2.05"
        strokeLinecap="round"
      />
      <path
        d="M7.6 16.5C10.4 15.8 13.4 16 15.8 17.3"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SpotifyLiquidGlassIcon({
  size = "lg",
  appearance = "default",
  iconSize = "regular",
  onPhotoBg = false,
}: {
  size?: "sm" | "lg";
  appearance?: HomeIconTheme;
  iconSize?: HomeIconSize;
  onPhotoBg?: boolean;
}) {
  const boxClass = getAppTileBoxClass(size, iconSize);
  const glyphClass =
    size === "sm"
      ? "w-6 h-6"
      : iconSize === "large"
        ? "w-14 h-14 sm:w-16 sm:h-16"
        : "w-12 h-12";

  if (appearance === "dark") {
    return (
      <div
        className={`relative ${boxClass} overflow-hidden bg-gradient-to-b from-[#26262C] to-[#111115] shadow-[0_8px_20px_-4px_rgba(0,0,0,0.35)] ring-1 ring-inset ring-white/12 flex items-center justify-center`}
      >
        <SpotifyGlyphSvg className={`${glyphClass} text-[#1ED760]`} />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[42%] bg-gradient-to-b from-white/10 to-transparent"
        />
      </div>
    );
  }

  if (appearance === "liquid-glass") {
    return (
      <div
        className={`relative ${boxClass} overflow-hidden flex items-center justify-center ${
          onPhotoBg ? "liquid-glass-app-tile" : "liquid-glass-app-tile-light"
        }`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#1ED760]/12 via-transparent to-emerald-400/8"
        />
        <SpotifyGlyphSvg
          className={`${glyphClass} relative z-10 ${
            onPhotoBg
              ? "text-white"
              : "text-[#149A45]"
          }`}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[46%] bg-gradient-to-b from-white/40 via-white/10 to-transparent"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative ${boxClass} overflow-hidden shadow-[0_8px_20px_-4px_rgba(0,0,0,0.12)] bg-[#1ED760]`}
    >
      <img
        src="/assets/aistudio/spotify-ios-app-icon-uw6p061459_17645e08.webp"
        alt="Spotify"
        loading="eager"
        decoding="sync"
        draggable={false}
        className="w-full h-full object-cover select-none pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[44%] bg-gradient-to-b from-white/20 via-white/5 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/30"
      />
    </div>
  );
}

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const SHORT_WEEK_LETTERS = ["S", "M", "T", "W", "T", "F", "S"] as const;

export function CalendarLiquidGlassIcon({
  size = "lg",
  appearance = "default",
  iconSize = "regular",
  onPhotoBg = false,
}: {
  size?: "sm" | "lg";
  appearance?: HomeIconTheme;
  iconSize?: HomeIconSize;
  onPhotoBg?: boolean;
}) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const syncDate = () => {
      const current = new Date();
      setNow((prev) =>
        prev.getFullYear() === current.getFullYear() &&
        prev.getMonth() === current.getMonth() &&
        prev.getDate() === current.getDate()
          ? prev
          : current
      );
    };

    const timer = window.setInterval(syncDate, 15_000);
    window.addEventListener("focus", syncDate);
    document.addEventListener("visibilitychange", syncDate);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", syncDate);
      document.removeEventListener("visibilitychange", syncDate);
    };
  }, []);

  const weekday = SHORT_WEEKDAYS[now.getDay()];
  const dayNum = now.getDate();
  const isSmall = size === "sm";
  const isLarge = !isSmall && iconSize === "large";
  const boxClass = getAppTileBoxClass(size, iconSize);

  const surfaceClass =
    appearance === "dark"
      ? "bg-gradient-to-b from-[#26262C] to-[#111115] shadow-[0_8px_20px_-4px_rgba(0,0,0,0.35)] border border-white/12"
      : appearance === "liquid-glass"
        ? onPhotoBg
          ? "liquid-glass-app-tile"
          : "liquid-glass-app-tile-light"
        : "bg-white shadow-[0_8px_20px_-4px_rgba(0,0,0,0.08)] border border-black/[0.04]";

  const weekdayColorClass =
    appearance === "dark"
      ? "text-[#FF453A]"
      : appearance === "liquid-glass" && onPhotoBg
        ? "text-[#FF6961]"
        : "text-[#FF3B30]";

  const dayColorClass =
    appearance === "dark"
      ? "text-white"
      : appearance === "liquid-glass"
        ? onPhotoBg
          ? "text-white"
          : "text-zinc-900"
        : "text-black";

  return (
    <div
      className={`relative ${boxClass} ${surfaceClass} flex flex-col items-center justify-center overflow-hidden select-none`}
    >
      <span
        className={`relative z-10 font-semibold ${weekdayColorClass} leading-none tracking-tight ${
          isSmall
            ? "text-[9px] mt-0.5"
            : isLarge
              ? "text-[18px] sm:text-[19px] mt-1"
              : "text-[15px] sm:text-[17px] mt-1"
        }`}
      >
        {weekday}
      </span>
      <span
        className={`relative z-10 font-normal ${dayColorClass} leading-none tracking-tight tabular-nums ${
          isSmall
            ? "text-[18px] mt-0.5"
            : isLarge
              ? "text-[48px] sm:text-[52px] -mt-0.5"
              : "text-[40px] sm:text-[44px] -mt-0.5"
        }`}
      >
        {dayNum}
      </span>

      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 top-0 h-[44%] bg-gradient-to-b ${
          appearance === "dark"
            ? "from-white/14 to-transparent"
            : "from-white/45 via-white/10 to-transparent"
        }`}
      />
      {appearance === "default" && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/70"
        />
      )}
    </div>
  );
}

export function AppleSettingsLiquidGlassIcon({
  size = "lg",
  appearance = "default",
  iconSize = "regular",
  onPhotoBg = false,
}: {
  size?: "sm" | "lg";
  appearance?: HomeIconTheme;
  iconSize?: HomeIconSize;
  onPhotoBg?: boolean;
}) {
  const boxClass = getAppTileBoxClass(size, iconSize);
  const gearSizeClass =
    size === "sm"
      ? "w-5 h-5"
      : iconSize === "large"
        ? "w-13 h-13 sm:w-14 sm:h-14"
        : "w-11 h-11";

  if (appearance === "dark") {
    return (
      <div
        className={`relative ${boxClass} overflow-hidden bg-gradient-to-b from-[#2A2A32] to-[#121216] shadow-[0_8px_20px_-4px_rgba(0,0,0,0.35)] ring-1 ring-inset ring-white/12 flex items-center justify-center`}
      >
        <div className="rounded-full p-2 bg-white/8 ring-1 ring-white/12 flex items-center justify-center">
          <Settings className={`${gearSizeClass} text-zinc-200 stroke-[1.7]`} aria-hidden="true" />
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[42%] bg-gradient-to-b from-white/10 to-transparent"
        />
      </div>
    );
  }

  if (appearance === "liquid-glass") {
    return (
      <div
        className={`relative ${boxClass} overflow-hidden flex items-center justify-center ${
          onPhotoBg ? "liquid-glass-app-tile" : "liquid-glass-app-tile-light"
        }`}
      >
        <Settings
          className={`${gearSizeClass} relative z-10 stroke-[1.65] ${
            onPhotoBg
              ? "text-white"
              : "text-zinc-700"
          }`}
          aria-hidden="true"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-[46%] bg-gradient-to-b from-white/40 via-white/10 to-transparent"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative ${boxClass} overflow-hidden shadow-[0_8px_20px_-4px_rgba(0,0,0,0.12)]`}
    >
      <img
        src="/assets/aistudio/file-13qNomXqTB_cfca56f3.png"
        alt="Settings"
        loading="eager"
        decoding="sync"
        draggable={false}
        className="w-full h-full object-cover select-none pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[44%] bg-gradient-to-b from-white/35 via-white/10 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/55"
      />
    </div>
  );
}

function getSquircleTickRadius(
  angleRad: number,
  halfSize = 44.5,
  cornerRadius = 19.5
): number {
  const dx = Math.sin(angleRad);
  const dy = -Math.cos(angleRad);
  const ux = Math.max(Math.abs(dx), Math.abs(dy));
  const uy = Math.min(Math.abs(dx), Math.abs(dy));
  const c = halfSize - cornerRadius;

  if (ux > 0.0001 && halfSize * (uy / ux) <= c) {
    return halfSize / ux;
  }

  const sum = ux + uy;
  const disc = Math.max(
    0,
    c * c * sum * sum - (2 * c * c - cornerRadius * cornerRadius)
  );
  return c * sum + Math.sqrt(disc);
}

export function ClockLiquidGlassIcon({
  size = "lg",
  appearance = "default",
  iconSize = "regular",
  onPhotoBg = false,
  timeZone,
  date,
}: {
  size?: "sm" | "lg";
  appearance?: HomeIconTheme;
  iconSize?: HomeIconSize;
  onPhotoBg?: boolean;
  timeZone?: string;
  date?: Date;
}) {
  const [internalNow, setInternalNow] = useState<Date>(() => new Date());

  useEffect(() => {
    if (date) return;
    const timer = window.setInterval(() => {
      setInternalNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [date]);

  const effectiveTz =
    timeZone ||
    (typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : "Asia/Bangkok");
  const parts = getZonedTimeParts(date || internalNow, effectiveTz);

  const secondAngle = parts.second * 6;
  const minuteAngle = parts.minute * 6 + parts.second * 0.1;
  const hourAngle = (parts.hour % 12) * 30 + parts.minute * 0.5;

  const boxClass = getAppTileBoxClass(size, iconSize);
  const isSmall = size === "sm";

  const frameClass =
    appearance === "dark"
      ? "bg-gradient-to-b from-[#25252B] to-[#111114] shadow-[0_8px_20px_-4px_rgba(0,0,0,0.35)] ring-1 ring-inset ring-white/12"
      : appearance === "liquid-glass"
        ? onPhotoBg
          ? "liquid-glass-app-tile"
          : "liquid-glass-app-tile-light"
        : "bg-gradient-to-b from-[#FFFFFF] to-[#F7F8FA] shadow-[0_8px_20px_-4px_rgba(0,0,0,0.08)] ring-1 ring-inset ring-zinc-200/80";

  const isLightText =
    appearance === "dark" || (appearance === "liquid-glass" && onPhotoBg);

  const handColor = isLightText ? "#FFFFFF" : "#09090B";
  const hourTickColor = isLightText ? "rgba(244,244,245,0.92)" : "#3F3F46";
  const minuteTickColor = isLightText
    ? "rgba(255,255,255,0.34)"
    : appearance === "liquid-glass"
      ? "rgba(113,113,122,0.4)"
      : "#CCCCCC";
  const numeralColor = isLightText ? "#F4F4F5" : "#3A3A3C";
  const centerCoreColor =
    appearance === "dark" ? "#18181B" : isLightText ? "rgba(255,255,255,0.88)" : "#FFFFFF";

  const ticks = useMemo(() => {
    const count = isSmall ? 12 : 60;
    const stepDeg = isSmall ? 30 : 6;
    return Array.from({ length: count }, (_, idx) => {
      const deg = idx * stepDeg;
      const rad = (deg * Math.PI) / 180;
      const isHour = isSmall || idx % 5 === 0;
      const rOuter = getSquircleTickRadius(rad, 44.5, 19.5);
      const cornerExtra = (rOuter - 44.5) * 0.34;
      const tickLen = isSmall
        ? 10.5
        : isHour
          ? 10.2 + cornerExtra
          : 5.2 + cornerExtra * 0.25;
      const rInner = rOuter - tickLen;
      const sinA = Math.sin(rad);
      const cosA = Math.cos(rad);
      return {
        idx,
        isHour,
        x1: 50 + rInner * sinA,
        y1: 50 - rInner * cosA,
        x2: 50 + rOuter * sinA,
        y2: 50 - rOuter * cosA,
      };
    });
  }, [isSmall]);

  return (
    <div
      className={`relative ${boxClass} ${frameClass} flex items-center justify-center overflow-hidden select-none`}
    >
      <svg
        viewBox="0 0 100 100"
        className="w-full h-full relative z-10"
        aria-hidden="true"
      >
        {/* 60 Squircle Perimeter Minute & Hour Ticks */}
        {ticks.map((t) => (
          <line
            key={t.idx}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            stroke={t.isHour ? hourTickColor : minuteTickColor}
            strokeWidth={isSmall ? "3" : t.isHour ? "2.15" : "1.55"}
            strokeLinecap="round"
          />
        ))}

        {/* Cardinal Numerals: 12, 3, 6, 9 matching squircle dial */}
        {!isSmall && (
          <g
            fill={numeralColor}
            fontSize="13.5"
            fontWeight="600"
            fontFamily='"SF Pro Rounded", "Prompt", system-ui, -apple-system, sans-serif'
            textAnchor="middle"
            dominantBaseline="central"
          >
            <text x="50" y="25.2" letterSpacing="-0.4">
              12
            </text>
            <text x="77.8" y="50.5">
              3
            </text>
            <text x="50" y="76.2">
              6
            </text>
            <text x="22.2" y="50.5">
              9
            </text>
          </g>
        )}

        {/* Hour Hand (stem + bold rounded blade) */}
        <g transform={`rotate(${hourAngle} 50 50)`}>
          <line
            x1="50"
            y1="50"
            x2="50"
            y2="39"
            stroke={handColor}
            strokeWidth={isSmall ? "2.8" : "2.1"}
            strokeLinecap="round"
          />
          <line
            x1="50"
            y1="40.5"
            x2="50"
            y2="24.5"
            stroke={handColor}
            strokeWidth={isSmall ? "5.2" : "4.7"}
            strokeLinecap="round"
          />
        </g>

        {/* Minute Hand (stem + bold rounded blade) */}
        <g transform={`rotate(${minuteAngle} 50 50)`}>
          <line
            x1="50"
            y1="50"
            x2="50"
            y2="39"
            stroke={handColor}
            strokeWidth={isSmall ? "2.8" : "2.1"}
            strokeLinecap="round"
          />
          <line
            x1="50"
            y1="40.5"
            x2="50"
            y2="13.5"
            stroke={handColor}
            strokeWidth={isSmall ? "4.6" : "4.2"}
            strokeLinecap="round"
          />
        </g>

        {/* Center Pivot Outer Ring */}
        <circle cx="50" cy="50" r={isSmall ? "4.2" : "3.4"} fill={handColor} />

        {/* Real-time Orange Second Hand */}
        <g transform={`rotate(${secondAngle} 50 50)`}>
          <line
            x1="50"
            y1="57.5"
            x2="50"
            y2="11.5"
            stroke="#FF9F0A"
            strokeWidth={isSmall ? "2.2" : "1.85"}
            strokeLinecap="round"
          />
          <circle cx="50" cy="50" r={isSmall ? "2.8" : "2.35"} fill="#FF9F0A" />
        </g>

        <circle cx="50" cy="50" r={isSmall ? "1.1" : "0.95"} fill={centerCoreColor} />
      </svg>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[38%] bg-gradient-to-b from-white/30 via-white/6 to-transparent"
      />
    </div>
  );
}

interface HomeWidgetCatalogEntry {
  id: HomeWidgetId;
  appId: WorkspaceAppId;
  titleEn: string;
  titleTh: string;
  defaultSpan: 1 | 2;
  canResize: boolean;
}

const HOME_WIDGET_CATALOG: HomeWidgetCatalogEntry[] = [
  {
    id: "spotify-player",
    appId: "spotify",
    titleEn: "Now Playing",
    titleTh: "เครื่องเล่นเพลง",
    defaultSpan: 2,
    canResize: true,
  },
  {
    id: "spotify-actions",
    appId: "spotify",
    titleEn: "Quick Mix",
    titleTh: "ควบคุมด่วน",
    defaultSpan: 1,
    canResize: true,
  },
  {
    id: "calendar-today",
    appId: "calendar",
    titleEn: "Today Schedule",
    titleTh: "กำหนดการวันนี้",
    defaultSpan: 2,
    canResize: true,
  },
  {
    id: "calendar-week",
    appId: "calendar",
    titleEn: "Week Glance",
    titleTh: "ปฏิทินสัปดาห์",
    defaultSpan: 2,
    canResize: false,
  },
  {
    id: "calendar-alert",
    appId: "calendar",
    titleEn: "Voice Alert",
    titleTh: "เตือนล่วงหน้า",
    defaultSpan: 1,
    canResize: false,
  },
  {
    id: "clock-analog",
    appId: "clock",
    titleEn: "Analog Clock",
    titleTh: "นาฬิกาเข็ม",
    defaultSpan: 1,
    canResize: true,
  },
  {
    id: "clock-world",
    appId: "clock",
    titleEn: "World Clock",
    titleTh: "เวลาต่างประเทศ",
    defaultSpan: 2,
    canResize: true,
  },
  {
    id: "clock-timer",
    appId: "clock",
    titleEn: "Quick Timer",
    titleTh: "ตัวนับถอยหลัง",
    defaultSpan: 1,
    canResize: true,
  },
  {
    id: "settings-engine",
    appId: "settings",
    titleEn: "Nolan Core",
    titleTh: "โหมดโนแลน",
    defaultSpan: 2,
    canResize: true,
  },
  {
    id: "settings-language",
    appId: "settings",
    titleEn: "Language",
    titleTh: "ภาษา TH/EN",
    defaultSpan: 1,
    canResize: false,
  },
  {
    id: "settings-haptic",
    appId: "settings",
    titleEn: "Haptics",
    titleTh: "ระบบสั่น",
    defaultSpan: 1,
    canResize: false,
  },
];

interface DragState {
  itemId: string;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  originLeft: number;
  originTop: number;
  width: number;
  height: number;
}

export function AppGridWorkspace({
  language,
  items,
  iconPreferences,
  isEditingGrid,
  showWidgetPicker,
  hasCustomBackground = false,
  spotifyConnected,
  spotifyPlayback,
  calendarEvents,
  clockRegion,
  currentDate,
  worldClocks = [],
  clockTimer,
  clockTimerRemainingMs = 0,
  hapticEnabled,
  selectedEngine,
  autoGreeting,
  onOpenApp,
  onReorderItem,
  onAddWidget,
  onRemoveWidget,
  onToggleWidgetSpan,
  onUpdateIconPreferences,
  onOpenWallpaperCustomize,
  onResetGrid,
  onSetEditingGrid,
  onSetShowWidgetPicker,
  onToggleSpotifyPlay,
  onNextSpotifyTrack,
  onPrevSpotifyTrack,
  onToggleSpotifyShuffle,
  onTestCalendarAlert,
  onPauseOrResumeTimer,
  onStartQuickTimer,
  onCancelTimer,
  onToggleHaptic,
  onChangeLanguage,
  onChangeEngine,
  onToggleAutoGreeting,
}: AppGridWorkspaceProps) {
  const prefersReducedMotion = useReducedMotion();
  const isThai = language === "th";
  const isDarkTheme = iconPreferences.theme === "dark";
  const isLargeIcons = iconPreferences.size === "large";

  const [pickerApp, setPickerApp] = useState<WorkspaceAppId | null>(null);
  const [showIconCustomizer, setShowIconCustomizer] = useState(false);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const tileRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const holdTimerRef = useRef<number | null>(null);
  const lastSwapAtRef = useRef<number>(0);
  const suppressClickUntilRef = useRef<number>(0);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const pulse = (ms = 12) => {
    if (hapticEnabled && typeof window !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate?.(ms);
      } catch {
        // ignore
      }
    }
  };

  useEffect(() => {
    if (!showWidgetPicker) {
      setPickerApp(null);
    }
  }, [showWidgetPicker]);

  useEffect(() => {
    if (!isEditingGrid) {
      setShowIconCustomizer(false);
    }
  }, [isEditingGrid]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
      }
    };
  }, []);

  const todayMeta = useMemo(() => {
    const now = new Date();
    const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}`;
    const events = calendarEvents
      .filter((ev) => !ev.isHoliday && ev.startDate === iso)
      .sort((a, b) => (a.startTime || "").localeCompare(b.startTime || ""));
    const holiday = calendarEvents.find((ev) => ev.isHoliday && ev.startDate === iso) || null;

    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - now.getDay());
    const weekDays = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      const dayIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
        2,
        "0"
      )}-${String(d.getDate()).padStart(2, "0")}`;
      const dayEvents = calendarEvents.filter((ev) => ev.startDate === dayIso);
      return {
        letter: SHORT_WEEK_LETTERS[d.getDay()],
        dateNum: d.getDate(),
        iso: dayIso,
        isToday: dayIso === iso,
        dotColor: dayEvents[0]?.color || (dayEvents.length > 0 ? "#007AFF" : null),
      };
    });

    return {
      iso,
      weekday: SHORT_WEEKDAYS[now.getDay()],
      dayNum: now.getDate(),
      events,
      holiday,
      weekDays,
    };
  }, [calendarEvents]);

  useEffect(() => {
    if (!dragState) return;

    const handlePointerMove = (e: PointerEvent) => {
      setDragState((prev) =>
        prev
          ? {
              ...prev,
              currentX: e.clientX,
              currentY: e.clientY,
            }
          : null
      );

      const nowMs = performance.now();
      if (nowMs - lastSwapAtRef.current < 105) return;

      const currentItems = itemsRef.current;
      const fromIndex = currentItems.findIndex((it) => it.id === dragState.itemId);
      if (fromIndex < 0) return;

      let targetIndex = -1;
      for (let idx = 0; idx < currentItems.length; idx++) {
        if (idx === fromIndex) continue;
        const el = tileRefs.current.get(currentItems[idx].id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const padX = Math.min(14, rect.width * 0.14);
        const padY = Math.min(14, rect.height * 0.14);
        if (
          e.clientX >= rect.left + padX &&
          e.clientX <= rect.right - padX &&
          e.clientY >= rect.top + padY &&
          e.clientY <= rect.bottom - padY
        ) {
          targetIndex = idx;
          break;
        }
      }

      if (targetIndex >= 0 && targetIndex !== fromIndex) {
        lastSwapAtRef.current = nowMs;
        onReorderItem(fromIndex, targetIndex);
        pulse(8);
      }
    };

    const finishDrag = () => {
      suppressClickUntilRef.current = performance.now() + 180;
      setDragState(null);
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", finishDrag);

    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", finishDrag);
    };
  }, [dragState?.itemId, onReorderItem]);

  const startTileDrag = (itemId: string, clientX: number, clientY: number) => {
    const el = tileRefs.current.get(itemId);
    if (!el) return;
    const rect = el.getBoundingClientRect();
    pulse(10);
    setDragState({
      itemId,
      startX: clientX,
      startY: clientY,
      currentX: clientX,
      currentY: clientY,
      originLeft: rect.left,
      originTop: rect.top,
      width: rect.width,
      height: rect.height,
    });
  };

  const handleTilePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    item: HomeGridItem
  ) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (
      (e.target as HTMLElement).closest(
        "[data-tile-control='true'], [data-widget-action='true']"
      )
    ) {
      return;
    }

    const startX = e.clientX;
    const startY = e.clientY;
    const pointerType = e.pointerType;

    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }

    if (isEditingGrid) {
      const moveListener = (mv: PointerEvent) => {
        if (Math.hypot(mv.clientX - startX, mv.clientY - startY) > 5) {
          cleanup();
          startTileDrag(item.id, startX, startY);
        }
      };
      const cleanup = () => {
        window.removeEventListener("pointermove", moveListener);
        window.removeEventListener("pointerup", cleanup);
        window.removeEventListener("pointercancel", cleanup);
      };
      window.addEventListener("pointermove", moveListener, { passive: true });
      window.addEventListener("pointerup", cleanup);
      window.addEventListener("pointercancel", cleanup);
      return;
    }

    holdTimerRef.current = window.setTimeout(() => {
      holdTimerRef.current = null;
      onSetEditingGrid(true);
      startTileDrag(item.id, startX, startY);
    }, pointerType === "touch" ? 380 : 420);

    const cancelHold = (mv: PointerEvent) => {
      if (Math.hypot(mv.clientX - startX, mv.clientY - startY) > 10) {
        if (holdTimerRef.current !== null) {
          window.clearTimeout(holdTimerRef.current);
          holdTimerRef.current = null;
        }
        cleanupOutside();
      }
    };
    const cleanupOutside = () => {
      if (holdTimerRef.current !== null) {
        window.clearTimeout(holdTimerRef.current);
        holdTimerRef.current = null;
      }
      window.removeEventListener("pointermove", cancelHold);
      window.removeEventListener("pointerup", cleanupOutside);
      window.removeEventListener("pointercancel", cleanupOutside);
    };
    window.addEventListener("pointermove", cancelHold, { passive: true });
    window.addEventListener("pointerup", cleanupOutside);
    window.addEventListener("pointercancel", cleanupOutside);
  };

  const renderWidgetContent = (item: HomeGridItem) => {
    const widgetSurface = isDarkTheme
      ? "liquid-glass-widget-dark"
      : hasCustomBackground
        ? "liquid-glass-widget-photo"
        : "liquid-glass-widget";

    const useLightForeground = isDarkTheme || hasCustomBackground;
    const titleTextClass = useLightForeground ? "text-white" : "text-zinc-900";
    const mutedTextClass = isDarkTheme
      ? "text-zinc-400"
      : hasCustomBackground
        ? "text-white/70"
        : "text-zinc-500";
    const subTextClass = isDarkTheme
      ? "text-zinc-300"
      : hasCustomBackground
        ? "text-white/85"
        : "text-zinc-600";
    const widgetBtnClass = useLightForeground
      ? "bg-white/16 hover:bg-white/26 text-white border-white/24"
      : "bg-white/75 hover:bg-white text-zinc-800 border-white/80";
    const redAccentTextClass = useLightForeground ? "text-[#FF6961]" : "text-[#FF3B30]";
    const blueAccentTextClass = useLightForeground ? "text-[#60A5FA]" : "text-[#007AFF]";

    if (item.kind === "app") {
      const label =
        item.appId === "spotify"
          ? "Spotify"
          : item.appId === "calendar"
            ? isThai
              ? "ปฏิทิน"
              : "Calendar"
            : item.appId === "clock"
              ? isThai
                ? "นาฬิกา"
                : "Clock"
              : isThai
                ? "การตั้งค่า"
                : "Settings";

      const isSpotifyActive =
        item.appId === "spotify" && (spotifyConnected || Boolean(spotifyPlayback?.isPlaying));

      return (
        <button
          type="button"
          onClick={() => {
            if (isEditingGrid || performance.now() < suppressClickUntilRef.current) return;
            onOpenApp(item.appId);
          }}
          aria-label={label}
          className={`group w-full h-full flex flex-col items-center justify-center gap-2.5 p-2 rounded-[28px] transition-transform focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 ${
            isEditingGrid
              ? "cursor-grab active:cursor-grabbing bg-white/22 backdrop-blur-md border border-white/50 shadow-sm"
              : "cursor-pointer hover:-translate-y-0.5 active:scale-95"
          }`}
        >
          <div className="relative">
            {item.appId === "spotify" ? (
              <SpotifyLiquidGlassIcon
                size="lg"
                appearance={iconPreferences.theme}
                iconSize={iconPreferences.size}
                onPhotoBg={hasCustomBackground}
              />
            ) : item.appId === "calendar" ? (
              <CalendarLiquidGlassIcon
                size="lg"
                appearance={iconPreferences.theme}
                iconSize={iconPreferences.size}
                onPhotoBg={hasCustomBackground}
              />
            ) : item.appId === "clock" ? (
              <ClockLiquidGlassIcon
                size="lg"
                appearance={iconPreferences.theme}
                iconSize={iconPreferences.size}
                onPhotoBg={hasCustomBackground}
                timeZone={clockRegion?.timeZone}
                date={currentDate}
              />
            ) : (
              <AppleSettingsLiquidGlassIcon
                size="lg"
                appearance={iconPreferences.theme}
                iconSize={iconPreferences.size}
                onPhotoBg={hasCustomBackground}
              />
            )}
            {isSpotifyActive && (
              <span
                aria-hidden="true"
                className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-4 h-1 rounded-full bg-emerald-500/90 shadow-xs"
              />
            )}
          </div>

          {!isLargeIcons && (
            <p
              className={`text-sm font-normal tracking-tight whitespace-nowrap ${
                hasCustomBackground
                  ? "text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]"
                  : "text-zinc-900"
              }`}
            >
              {label}
            </p>
          )}
        </button>
      );
    }

    // Liquid Glass / Dark Mode Widgets
    const wid = item.widgetId;
    const isWide = item.span === 2;

    if (wid === "spotify-player") {
      const track = spotifyPlayback?.track;
      const isPlaying = Boolean(spotifyPlayback?.isPlaying);
      return (
        <div
          onClick={() => {
            if (isEditingGrid || performance.now() < suppressClickUntilRef.current) return;
            onOpenApp("spotify");
          }}
          className={`w-full h-full rounded-[28px] ${widgetSurface} p-3.5 sm:p-4 flex flex-col justify-between relative overflow-hidden ${
            isEditingGrid ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
          }`}
        >

          <div className="relative z-10 flex items-center gap-3 min-w-0">
            {track?.albumArtUrl ? (
              <img
                src={track.albumArtUrl}
                alt={track.name}
                referrerPolicy="no-referrer"
                draggable={false}
                className="w-11 h-11 rounded-[12px] object-cover shadow-md shrink-0"
              />
            ) : (
              <SpotifyLiquidGlassIcon
                size="sm"
                appearance={iconPreferences.theme}
                onPhotoBg={hasCustomBackground}
              />
            )}
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-semibold ${titleTextClass} truncate leading-tight`}>
                {track ? track.name : "Spotify"}
              </p>
              <p className={`text-xs ${subTextClass} truncate mt-0.5`}>
                {track
                  ? track.artists
                  : isThai
                    ? "แตะเพื่อเปิดเพลง"
                    : "Tap to play music"}
              </p>
            </div>
          </div>

          <div
            className="relative z-10 flex items-center justify-between gap-2 pt-2"
            data-widget-action="true"
          >
            <button
              type="button"
              disabled={isEditingGrid}
              onClick={(e) => {
                e.stopPropagation();
                onPrevSpotifyTrack();
              }}
              aria-label={isThai ? "เพลงก่อนหน้า" : "Previous track"}
              className={`w-10 h-10 rounded-full flex items-center justify-center shadow-xs border transition-transform active:scale-92 cursor-pointer disabled:pointer-events-none ${widgetBtnClass}`}
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={isEditingGrid}
              onClick={(e) => {
                e.stopPropagation();
                if (track) {
                  onToggleSpotifyPlay();
                } else {
                  onOpenApp("spotify");
                }
              }}
              aria-label={isPlaying ? "Pause" : "Play"}
              className="w-10 h-10 rounded-full bg-[#1ED760] hover:bg-[#1db954] text-black flex items-center justify-center shadow-md transition-transform active:scale-92 cursor-pointer disabled:pointer-events-none"
            >
              {isPlaying ? (
                <Pause className="w-4 h-4 fill-current" />
              ) : (
                <Play className="w-4 h-4 ml-0.5 fill-current" />
              )}
            </button>

            {isWide && (
              <button
                type="button"
                disabled={isEditingGrid}
                onClick={(e) => {
                  e.stopPropagation();
                  onNextSpotifyTrack();
                }}
                aria-label={isThai ? "เพลงถัดไป" : "Next track"}
                className={`w-10 h-10 rounded-full flex items-center justify-center shadow-xs border transition-transform active:scale-92 cursor-pointer disabled:pointer-events-none ${widgetBtnClass}`}
              >
                <SkipForward className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      );
    }

    if (wid === "spotify-actions") {
      const shuffled = Boolean(spotifyPlayback?.shuffleState);
      return (
        <div
          onClick={() => {
            if (isEditingGrid || performance.now() < suppressClickUntilRef.current) return;
            onOpenApp("spotify");
          }}
          className={`w-full h-full rounded-[28px] ${widgetSurface} p-3.5 flex flex-col justify-between relative overflow-hidden ${
            isEditingGrid ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#1ED760] flex items-center justify-center text-black shadow-xs shrink-0">
              <Music className="w-4 h-4" />
            </div>
            <span className={`text-xs font-medium ${subTextClass} truncate`}>
              {isThai ? "ควบคุมเพลง" : "Mix"}
            </span>
          </div>

          <div
            className="flex items-center justify-between gap-2 pt-2"
            data-widget-action="true"
          >
            <button
              type="button"
              disabled={isEditingGrid}
              onClick={(e) => {
                e.stopPropagation();
                onToggleSpotifyShuffle();
              }}
              aria-label="Shuffle"
              className={`w-10 h-10 rounded-full flex items-center justify-center border transition-transform active:scale-92 cursor-pointer disabled:pointer-events-none ${
                shuffled
                  ? "bg-[#1ED760] text-black border-white/60 shadow-sm"
                  : widgetBtnClass
              }`}
            >
              <Shuffle className="w-4 h-4" />
            </button>

            <button
              type="button"
              disabled={isEditingGrid}
              onClick={(e) => {
                e.stopPropagation();
                onNextSpotifyTrack();
              }}
              aria-label="Next track"
              className={`w-10 h-10 rounded-full border flex items-center justify-center shadow-xs transition-transform active:scale-92 cursor-pointer disabled:pointer-events-none ${widgetBtnClass}`}
            >
              <SkipForward className="w-4 h-4" />
            </button>
          </div>
        </div>
      );
    }

    if (wid === "calendar-today") {
      const previewEvents = todayMeta.events.slice(0, isWide ? 2 : 1);
      return (
        <div
          onClick={() => {
            if (isEditingGrid || performance.now() < suppressClickUntilRef.current) return;
            onOpenApp("calendar");
          }}
          className={`w-full h-full rounded-[28px] ${widgetSurface} p-3.5 sm:p-4 flex flex-col justify-between relative overflow-hidden ${
            isEditingGrid ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
          }`}
        >

          <div className="relative z-10 flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-2">
              <span className={`text-xs font-semibold ${redAccentTextClass} uppercase tracking-wide`}>
                {todayMeta.weekday}
              </span>
              <span className={`text-2xl font-normal ${titleTextClass} tabular-nums leading-none`}>
                {todayMeta.dayNum}
              </span>
            </div>
            <span className={`text-[11px] font-medium ${mutedTextClass} tabular-nums`}>
              {todayMeta.events.length > 0
                ? isThai
                  ? `${todayMeta.events.length} นัด`
                  : `${todayMeta.events.length} today`
                : isThai
                  ? "ว่าง"
                  : "Clear"}
            </span>
          </div>

          <div className="relative z-10 space-y-1.5 pt-2">
            {previewEvents.length === 0 ? (
              <p className={`text-xs ${subTextClass} truncate`}>
                {todayMeta.holiday
                  ? todayMeta.holiday.title
                  : isThai
                    ? "ไม่มีนัดหมายวันนี้"
                    : "No events scheduled"}
              </p>
            ) : (
              previewEvents.map((ev) => (
                <div
                  key={ev.id}
                  className={`flex items-center gap-2 text-xs ${titleTextClass} min-w-0`}
                >
                  <span
                    className="w-1.5 h-3.5 rounded-full shrink-0"
                    style={{ backgroundColor: ev.color || "#007AFF" }}
                  />
                  <span className={`font-mono tabular-nums text-[11px] ${subTextClass} shrink-0`}>
                    {ev.allDay ? "All" : ev.startTime}
                  </span>
                  <span className="truncate font-medium">{ev.title}</span>
                </div>
              ))
            )}
          </div>
        </div>
      );
    }

    if (wid === "calendar-week") {
      return (
        <div
          onClick={() => {
            if (isEditingGrid || performance.now() < suppressClickUntilRef.current) return;
            onOpenApp("calendar");
          }}
          className={`w-full h-full rounded-[28px] ${widgetSurface} p-3.5 sm:p-4 flex flex-col justify-between relative overflow-hidden ${
            isEditingGrid ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs font-semibold ${redAccentTextClass} flex items-center gap-1.5`}>
              <CalendarDays className="w-3.5 h-3.5" />
              <span>{isThai ? "สัปดาห์นี้" : "This Week"}</span>
            </span>
            <span className={`text-[11px] ${mutedTextClass} tabular-nums`}>
              {todayMeta.iso}
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1 pt-2">
            {todayMeta.weekDays.map((day) => (
              <div key={day.iso} className="flex flex-col items-center gap-1">
                <span className={`text-[10px] ${mutedTextClass} font-medium`}>
                  {day.letter}
                </span>
                <span
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs tabular-nums ${
                    day.isToday
                      ? "bg-[#FF3B30] text-white font-semibold shadow-sm"
                      : `${titleTextClass} font-medium`
                  }`}
                >
                  {day.dateNum}
                </span>
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{
                    backgroundColor: day.dotColor || "transparent",
                  }}
                />
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (wid === "calendar-alert") {
      const nextEv = todayMeta.events[0];
      return (
        <div
          onClick={() => {
            if (isEditingGrid || performance.now() < suppressClickUntilRef.current) return;
            onTestCalendarAlert(nextEv);
          }}
          className={`w-full h-full rounded-[28px] ${widgetSurface} p-3.5 flex flex-col justify-between relative overflow-hidden ${
            isEditingGrid ? "cursor-grab active:cursor-grabbing" : "cursor-pointer active:scale-96"
          }`}
        >
          <div className="flex items-center justify-between">
            <div className={`w-10 h-10 rounded-full ${useLightForeground ? "bg-[#FF453A]/22 text-[#FF6961]" : "bg-[#FF3B30]/15 text-[#FF3B30]"} flex items-center justify-center`}>
              <BellRing className="w-4 h-4" />
            </div>
            <span className={`text-[11px] font-medium ${mutedTextClass}`}>5m</span>
          </div>
          <div className="pt-2 min-w-0">
            <p className={`text-xs font-semibold ${titleTextClass} truncate`}>
              {nextEv ? nextEv.title : isThai ? "เตือนด้วยเสียง" : "Voice Alert"}
            </p>
            <p className={`text-[11px] ${mutedTextClass} truncate`}>
              {nextEv ? nextEv.startTime : isThai ? "แตะเพื่อทดสอบ" : "Tap to test"}
            </p>
          </div>
        </div>
      );
    }

    if (wid === "settings-language") {
      return (
        <button
          type="button"
          onClick={() => {
            if (isEditingGrid || performance.now() < suppressClickUntilRef.current) return;
            pulse(10);
            onChangeLanguage(language === "th" ? "en" : "th");
          }}
          className={`w-full h-full text-left rounded-[28px] ${widgetSurface} p-3.5 flex flex-col justify-between relative overflow-hidden ${
            isEditingGrid
              ? "cursor-grab active:cursor-grabbing"
              : "cursor-pointer active:scale-96"
          }`}
        >
          <div className="flex items-center justify-between w-full">
            <div className={`w-10 h-10 rounded-full ${useLightForeground ? "bg-[#0A84FF]/22 text-[#60A5FA]" : "bg-[#007AFF]/15 text-[#007AFF]"} flex items-center justify-center`}>
              <Globe className="w-4 h-4" />
            </div>
            <span className={`text-xs font-semibold ${blueAccentTextClass} tabular-nums`}>
              {language.toUpperCase()}
            </span>
          </div>
          <div className="pt-2">
            <p className={`text-xs font-semibold ${titleTextClass} truncate`}>
              {language === "th" ? "ภาษาไทย" : "English"}
            </p>
            <p className={`text-[11px] ${mutedTextClass} truncate`}>
              {isThai ? "แตะเพื่อสลับ" : "Tap to switch"}
            </p>
          </div>
        </button>
      );
    }

    if (wid === "settings-haptic") {
      return (
        <button
          type="button"
          onClick={() => {
            if (isEditingGrid || performance.now() < suppressClickUntilRef.current) return;
            onToggleHaptic(!hapticEnabled);
          }}
          className={`w-full h-full text-left rounded-[28px] ${widgetSurface} p-3.5 flex flex-col justify-between relative overflow-hidden ${
            isEditingGrid
              ? "cursor-grab active:cursor-grabbing"
              : "cursor-pointer active:scale-96"
          }`}
        >
          <div className="flex items-center justify-between w-full">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center ${
                hapticEnabled
                  ? isDarkTheme
                    ? "bg-white text-black"
                    : "bg-zinc-900 text-white"
                  : isDarkTheme
                    ? "bg-white/15 text-zinc-400"
                    : "bg-zinc-200/80 text-zinc-500"
              }`}
            >
              {hapticEnabled ? (
                <Vibrate className="w-4 h-4" />
              ) : (
                <VibrateOff className="w-4 h-4" />
              )}
            </div>
            <span className={`text-xs font-medium ${subTextClass}`}>
              {hapticEnabled ? "ON" : "OFF"}
            </span>
          </div>
          <div className="pt-2">
            <p className={`text-xs font-semibold ${titleTextClass} truncate`}>
              {isThai ? "ระบบสั่น" : "Haptic"}
            </p>
            <p className={`text-[11px] ${mutedTextClass} truncate`}>
              {hapticEnabled
                ? isThai
                  ? "เปิดอยู่"
                  : "Enabled"
                : isThai
                  ? "ปิดอยู่"
                  : "Muted"}
            </p>
          </div>
        </button>
      );
    }

    if (wid === "clock-analog") {
      const effectiveTz = clockRegion?.timeZone || "Asia/Bangkok";
      const nowParts = getZonedTimeParts(currentDate || new Date(), effectiveTz);
      return (
        <div
          onClick={() => {
            if (isEditingGrid || performance.now() < suppressClickUntilRef.current) return;
            onOpenApp("clock");
          }}
          className={`w-full h-full rounded-[28px] ${widgetSurface} p-3.5 flex items-center justify-between gap-3 relative overflow-hidden ${
            isEditingGrid ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
          }`}
        >
          <ClockLiquidGlassIcon
            size={isWide ? "lg" : "sm"}
            appearance={iconPreferences.theme}
            onPhotoBg={hasCustomBackground}
            timeZone={effectiveTz}
            date={currentDate}
          />
          <div className="min-w-0 flex-1 text-right">
            <p className={`text-xs font-medium ${mutedTextClass} truncate`}>
              {clockRegion?.cityLabel || "Local"}
            </p>
            <p className={`text-lg sm:text-xl font-semibold ${titleTextClass} tabular-nums leading-tight`}>
              {nowParts.hhmm}
            </p>
            {isWide && (
              <p className={`text-[11px] ${subTextClass} tabular-nums`}>
                {nowParts.dateLabel}
              </p>
            )}
          </div>
        </div>
      );
    }

    if (wid === "clock-world") {
      const baseTz = clockRegion?.timeZone || "Asia/Bangkok";
      const nowObj = currentDate || new Date();
      const cities = worldClocks.slice(0, isWide ? 3 : 2);
      const singleCity = cities.length <= 1 ? cities[0] || null : null;
      const singleParts = getZonedTimeParts(
        nowObj,
        singleCity?.timeZone || baseTz
      );
      const singleRel = singleCity
        ? getRelativeTimezoneSummary(nowObj, singleCity.timeZone, baseTz)
            .replace("Today, ", "")
            .replace("Tomorrow, ", "+1d ")
            .replace("Yesterday, ", "-1d ")
        : "+0HRS";

      return (
        <div
          onClick={() => {
            if (isEditingGrid || performance.now() < suppressClickUntilRef.current) return;
            onOpenApp("clock");
          }}
          className={`w-full h-full rounded-[28px] ${widgetSurface} p-3.5 sm:p-4 flex flex-col justify-between relative overflow-hidden ${
            isEditingGrid ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#FF9F0A] flex items-center gap-1.5 min-w-0">
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{isThai ? "เวลาโลก" : "World Clock"}</span>
            </span>
            {cities.length > 1 && (
              <span className={`text-[10px] font-medium ${mutedTextClass} shrink-0 tabular-nums`}>
                {cities.length}
              </span>
            )}
          </div>

          {singleCity ? (
            isWide ? (
              <div className="flex items-end justify-between gap-3 pt-1">
                <div className="min-w-0">
                  <p className={`text-sm font-semibold ${titleTextClass} truncate`}>
                    {singleCity.city}
                  </p>
                  <p className={`text-[11px] ${mutedTextClass} truncate mt-0.5`}>
                    {singleParts.dateLabel} · <span className="text-[#FF9F0A] font-medium">{singleRel}</span>
                  </p>
                </div>
                <p className={`text-3xl sm:text-[34px] font-normal ${titleTextClass} tabular-nums leading-none shrink-0`}>
                  {singleParts.hhmm}
                </p>
              </div>
            ) : (
              <div className="pt-1 min-w-0">
                <p className={`text-xs font-medium ${subTextClass} truncate`}>
                  {singleCity.city}
                </p>
                <p className={`text-[28px] sm:text-[30px] font-normal ${titleTextClass} tabular-nums leading-tight mt-0.5`}>
                  {singleParts.hhmm}
                </p>
                <p className="text-[11px] font-medium text-[#FF9F0A] tabular-nums truncate">
                  {singleRel}
                </p>
              </div>
            )
          ) : isWide ? (
            <div className={`grid ${cities.length >= 3 ? "grid-cols-3" : "grid-cols-2"} gap-3 pt-2`}>
              {cities.map((c) => {
                const cParts = getZonedTimeParts(nowObj, c.timeZone);
                const rel = getRelativeTimezoneSummary(nowObj, c.timeZone, baseTz)
                  .replace("Today, ", "")
                  .replace("Tomorrow, ", "+1d ")
                  .replace("Yesterday, ", "-1d ");
                return (
                  <div key={c.id} className="min-w-0">
                    <p className={`text-[11px] font-medium ${subTextClass} truncate`}>{c.city}</p>
                    <p className={`text-xl font-normal ${titleTextClass} tabular-nums leading-tight mt-0.5`}>
                      {cParts.hhmm}
                    </p>
                    <p className="text-[10px] font-medium text-[#FF9F0A] tabular-nums truncate">{rel}</p>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 pt-1">
              {cities.map((c) => {
                const cParts = getZonedTimeParts(nowObj, c.timeZone);
                const rel = getRelativeTimezoneSummary(nowObj, c.timeZone, baseTz)
                  .replace("Today, ", "")
                  .replace("Tomorrow, ", "+1d ")
                  .replace("Yesterday, ", "-1d ");
                return (
                  <div key={c.id} className="flex items-baseline justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <p className={`text-xs font-medium ${subTextClass} truncate leading-tight`}>
                        {c.city}
                      </p>
                      <p className="text-[10px] text-[#FF9F0A] tabular-nums leading-tight">
                        {rel}
                      </p>
                    </div>
                    <p className={`text-base font-medium ${titleTextClass} tabular-nums leading-tight shrink-0`}>
                      {cParts.hhmm}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    if (wid === "clock-timer") {
      const isCounting =
        Boolean(clockTimer?.isRunning) ||
        (Boolean(clockTimer) &&
          clockTimerRemainingMs > 0 &&
          clockTimerRemainingMs < (clockTimer?.totalDurationMs || 0));
      return (
        <div
          onClick={() => {
            if (isEditingGrid || performance.now() < suppressClickUntilRef.current) return;
            onOpenApp("clock");
          }}
          className={`w-full h-full rounded-[28px] ${widgetSurface} p-3.5 flex flex-col justify-between relative overflow-hidden ${
            isEditingGrid ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#FF9F0A] flex items-center gap-1.5">
              <TimerIcon className="w-3.5 h-3.5" />
              <span>{isThai ? "จับเวลา" : "Timer"}</span>
            </span>
            <span className={`text-sm font-semibold ${titleTextClass} tabular-nums`}>
              {isCounting
                ? formatTimerRemaining(clockTimerRemainingMs)
                : "05:00"}
            </span>
          </div>

          <div
            className="flex items-center justify-between gap-2 pt-2"
            data-widget-action="true"
          >
            {isCounting ? (
              <>
                <button
                  type="button"
                  disabled={isEditingGrid}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCancelTimer?.();
                  }}
                  aria-label="Cancel timer"
                  className={`w-9 h-9 rounded-full border flex items-center justify-center transition-transform active:scale-92 cursor-pointer disabled:pointer-events-none ${widgetBtnClass}`}
                >
                  <X className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={isEditingGrid}
                  onClick={(e) => {
                    e.stopPropagation();
                    onPauseOrResumeTimer?.();
                  }}
                  aria-label={clockTimer?.isRunning ? "Pause timer" : "Resume timer"}
                  className="w-9 h-9 rounded-full bg-[#FF9F0A] text-black flex items-center justify-center shadow-sm transition-transform active:scale-92 cursor-pointer disabled:pointer-events-none"
                >
                  {clockTimer?.isRunning ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 ml-0.5 fill-current" />
                  )}
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={isEditingGrid}
                onClick={(e) => {
                  e.stopPropagation();
                  onStartQuickTimer?.(0, 5, 0);
                }}
                className="w-full h-9 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-black text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm transition-transform active:scale-95 cursor-pointer disabled:pointer-events-none"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{isThai ? "เริ่ม 5 น." : "Start 5m"}</span>
              </button>
            )}
          </div>
        </div>
      );
    }

    // settings-engine
    const isLiveEngine = selectedEngine === "gemini-live";
    return (
      <div
        onClick={() => {
          if (isEditingGrid || performance.now() < suppressClickUntilRef.current) return;
          onOpenApp("settings");
        }}
        className={`w-full h-full rounded-[28px] ${widgetSurface} p-3.5 sm:p-4 flex flex-col justify-between relative overflow-hidden ${
          isEditingGrid ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#5856D6] to-[#007AFF] text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <span className={`text-xs font-semibold ${titleTextClass} truncate`}>
              {isLiveEngine ? "Gemini Live" : "Local Voice"}
            </span>
          </div>
          <span className={`text-[11px] ${mutedTextClass} shrink-0`}>Nolan</span>
        </div>

        <div
          className="flex items-center justify-between gap-2 pt-2"
          data-widget-action="true"
        >
          <button
            type="button"
            disabled={isEditingGrid}
            onClick={(e) => {
              e.stopPropagation();
              onChangeEngine(isLiveEngine ? "gemma-open" : "gemini-live");
            }}
            className={`h-10 px-4 rounded-full text-xs font-medium border inline-flex items-center gap-1.5 shadow-xs transition-transform active:scale-95 cursor-pointer disabled:pointer-events-none ${widgetBtnClass}`}
          >
            <Cpu className="w-3.5 h-3.5 text-[#007AFF]" />
            <span>{isLiveEngine ? "Live" : "Local"}</span>
          </button>

          {isWide && (
            <button
              type="button"
              disabled={isEditingGrid}
              onClick={(e) => {
                e.stopPropagation();
                onToggleAutoGreeting(!autoGreeting);
              }}
              className={`h-10 px-4 rounded-full text-xs font-medium border transition-transform active:scale-95 cursor-pointer disabled:pointer-events-none ${
                autoGreeting
                  ? isDarkTheme
                    ? "bg-white text-black border-white"
                    : "bg-zinc-900 text-white border-zinc-900"
                  : widgetBtnClass
              }`}
            >
              {isThai ? "ทักทาย" : "Greet"}
            </button>
          )}
        </div>
      </div>
    );
  };

  const draggedItem = dragState
    ? items.find((it) => it.id === dragState.itemId) || null
    : null;

  return (
    <motion.section
      aria-label={isThai ? "หน้าจอแอปพลิเคชันและวิดเจ็ต" : "Home Screen Grid"}
      initial={{ opacity: 0, scale: prefersReducedMotion ? 1 : 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: prefersReducedMotion ? 0.1 : 0.26, ease: [0.16, 1, 0.3, 1] }}
      className="w-full max-w-3xl md:max-w-4xl mx-auto px-2 sm:px-5 md:px-6 space-y-4"
    >
      {/* Unified Home & Widget Customize Mode Toolbar (Organized 1-row capsule + Icon Appearance Drawer) */}
      <AnimatePresence>
        {isEditingGrid && (
          <motion.div
            key="home-grid-edit-bar"
            initial={{ opacity: 0, y: -10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className="flex flex-col items-center gap-3"
          >
            <div className="inline-flex flex-wrap items-center justify-center gap-1.5 p-1.5 rounded-full liquid-glass shadow-xl">
              <button
                type="button"
                onClick={() => {
                  setShowIconCustomizer(false);
                  onSetShowWidgetPicker(true);
                }}
                className="h-10 px-4 rounded-full liquid-glass-button text-zinc-900 hover:bg-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-transform active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>{isThai ? "วิดเจ็ต" : "Widgets"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowIconCustomizer(false);
                  onOpenWallpaperCustomize();
                }}
                className="h-10 px-4 rounded-full liquid-glass-button text-zinc-900 hover:bg-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-transform active:scale-95 cursor-pointer whitespace-nowrap"
              >
                <ImagePlus className="w-4 h-4" />
                <span>{isThai ? "พื้นหลัง" : "Wallpaper"}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowIconCustomizer((v) => !v)}
                aria-pressed={showIconCustomizer}
                className={`h-10 px-4 rounded-full text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-transform active:scale-95 cursor-pointer whitespace-nowrap ${
                  showIconCustomizer
                    ? "bg-zinc-900 text-white shadow-sm"
                    : "liquid-glass-button text-zinc-900 hover:bg-white"
                }`}
              >
                <Palette className="w-4 h-4" />
                <span>{isThai ? "ไอคอน" : "Icons"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  pulse(10);
                  onResetGrid();
                }}
                aria-label={isThai ? "รีเซ็ตเลย์เอาต์" : "Reset layout"}
                title={isThai ? "รีเซ็ตเลย์เอาต์" : "Reset layout"}
                className="w-10 h-10 rounded-full liquid-glass-button text-zinc-700 hover:text-zinc-950 flex items-center justify-center transition-transform active:scale-95 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  pulse(12);
                  onSetEditingGrid(false);
                }}
                className="h-10 px-5 rounded-full bg-[#007AFF] hover:bg-[#0066D6] text-white text-xs sm:text-sm font-medium inline-flex items-center justify-center shadow-md transition-transform active:scale-95 cursor-pointer whitespace-nowrap"
              >
                {isThai ? "เสร็จสิ้น" : "Done"}
              </button>
            </div>

            {/* Live Icon Appearance Customizer (Default / Dark / Liquid Glass + Regular / Large No-Label) */}
            <AnimatePresence>
              {showIconCustomizer && (
                <motion.div
                  initial={{ opacity: 0, y: -8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.96 }}
                  transition={{ type: "spring", stiffness: 420, damping: 32 }}
                  className="w-full max-w-md rounded-[26px] liquid-glass p-4 shadow-xl space-y-3"
                >
                  {/* Style Options */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-700 shrink-0">
                      {isThai ? "สไตล์ไอคอน" : "Style"}
                    </span>
                    <div className="flex items-center gap-1 p-1 rounded-full bg-zinc-200/70">
                      {(
                        [
                          { id: "default", label: isThai ? "ปกติ" : "Default" },
                          { id: "dark", label: isThai ? "โหมดมืด" : "Dark" },
                          { id: "liquid-glass", label: "Liquid Glass" },
                        ] as const
                      ).map((opt) => {
                        const selected = iconPreferences.theme === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              pulse(8);
                              onUpdateIconPreferences({ theme: opt.id });
                            }}
                            className={`h-8 px-3 rounded-full text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                              selected
                                ? "bg-white text-zinc-950 shadow-xs"
                                : "text-zinc-600 hover:text-zinc-900"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Size & Label Visibility Options */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-700 shrink-0">
                      {isThai ? "ขนาดไอคอน" : "Size"}
                    </span>
                    <div className="flex items-center gap-1 p-1 rounded-full bg-zinc-200/70">
                      <button
                        type="button"
                        onClick={() => {
                          pulse(8);
                          onUpdateIconPreferences({ size: "regular" });
                        }}
                        className={`h-8 px-3.5 rounded-full text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                          iconPreferences.size === "regular"
                            ? "bg-white text-zinc-950 shadow-xs"
                            : "text-zinc-600 hover:text-zinc-900"
                        }`}
                      >
                        {isThai ? "ปกติ + ชื่อ" : "Regular"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          pulse(8);
                          onUpdateIconPreferences({ size: "large" });
                        }}
                        className={`h-8 px-3.5 rounded-full text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                          iconPreferences.size === "large"
                            ? "bg-white text-zinc-950 shadow-xs"
                            : "text-zinc-600 hover:text-zinc-900"
                        }`}
                      >
                        {isThai ? "ใหญ่ · ซ่อนชื่อ" : "Large · No Name"}
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Flexible Drag-and-Drop Grid (Supports 1x1 App Icons + 1x1 / 2x1 Liquid Glass Widgets, responsive for Mobile & iPad) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-5 md:gap-6 auto-rows-[146px] sm:auto-rows-[154px] md:auto-rows-[168px]">
        {items.map((item) => {
          const isBeingDragged = dragState?.itemId === item.id;
          const catalogEntry =
            item.kind === "widget"
              ? HOME_WIDGET_CATALOG.find((c) => c.id === item.widgetId)
              : null;

          return (
            <motion.div
              key={item.id}
              layout
              transition={{ type: "spring", stiffness: 420, damping: 34, mass: 0.78 }}
              ref={(el) => {
                if (el) {
                  tileRefs.current.set(item.id, el);
                } else {
                  tileRefs.current.delete(item.id);
                }
              }}
              data-grid-item-id={item.id}
              onPointerDown={(e) => handleTilePointerDown(e, item)}
              style={{ WebkitTouchCallout: "none" }}
              className={`relative select-none ${
                isEditingGrid ? "touch-none" : "touch-manipulation"
              } ${
                item.span === 2 ? "col-span-2" : "col-span-1"
              } ${
                isEditingGrid && !isBeingDragged && !prefersReducedMotion
                  ? "home-tile-jiggle"
                  : ""
              }`}
            >
              <div
                className={`w-full h-full transition-opacity duration-150 ${
                  isBeingDragged
                    ? "opacity-30 scale-[0.97] rounded-[28px] border-2 border-dashed border-zinc-400/50"
                    : "opacity-100"
                }`}
              >
                {renderWidgetContent(item)}
              </div>

              {isEditingGrid && !isBeingDragged && item.kind === "widget" && (
                <>
                  <button
                    type="button"
                    data-tile-control="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      pulse(10);
                      onRemoveWidget(item.id);
                    }}
                    aria-label={isThai ? "ลบวิดเจ็ต" : "Remove widget"}
                    className="absolute -top-2 -left-2 z-20 w-7 h-7 rounded-full bg-zinc-200/95 hover:bg-red-500 hover:text-white text-zinc-800 border border-white shadow-md flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <Minus className="w-3.5 h-3.5 stroke-[2.8]" />
                  </button>

                  {catalogEntry?.canResize && (
                    <button
                      type="button"
                      data-tile-control="true"
                      onClick={(e) => {
                        e.stopPropagation();
                        pulse(10);
                        onToggleWidgetSpan(item.id);
                      }}
                      aria-label={isThai ? "ปรับขนาดวิดเจ็ต" : "Resize widget"}
                      title={isThai ? "ปรับขนาด 1×1 / 2×1" : "Toggle 1×1 / 2×1"}
                      className="absolute -top-2 -right-2 z-20 w-7 h-7 rounded-full bg-white/95 hover:bg-[#007AFF] hover:text-white text-zinc-700 border border-white shadow-md flex items-center justify-center cursor-pointer transition-colors"
                    >
                      {item.span === 2 ? (
                        <Minimize2 className="w-3.5 h-3.5" />
                      ) : (
                        <Maximize2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </>
              )}
            </motion.div>
          );
        })}
      </div>

      {/* Floating Fixed Drag Proxy */}
      {dragState && draggedItem && (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            left: 0,
            top: 0,
            width: dragState.width,
            height: dragState.height,
            transform: `translate3d(${
              dragState.originLeft + (dragState.currentX - dragState.startX)
            }px, ${
              dragState.originTop + (dragState.currentY - dragState.startY)
            }px, 0) scale(1.04)`,
            zIndex: 90,
          }}
          className="pointer-events-none drop-shadow-[0_16px_32px_rgba(0,0,0,0.18)] gpu-layer"
        >
          {renderWidgetContent(draggedItem)}
        </div>
      )}

      {/* 2-Step Liquid Glass Widget Picker Modal */}
      <AnimatePresence>
        {showWidgetPicker && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={isThai ? "เพิ่มวิดเจ็ตหน้าโฮม" : "Add Home Widget"}
            onClick={() => onSetShowWidgetPicker(false)}
            className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center p-4 bg-black/35 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 20, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 400, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-[28px] liquid-glass p-5 text-zinc-900 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                {pickerApp ? (
                  <button
                    type="button"
                    onClick={() => setPickerApp(null)}
                    aria-label="Back to apps"
                    className="w-10 h-10 rounded-full liquid-glass-button text-zinc-800 hover:text-black flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                ) : (
                  <div className="w-10 h-10" />
                )}

                <h3 className="text-base font-semibold text-zinc-900 capitalize">
                  {pickerApp
                    ? pickerApp
                    : isThai
                      ? "เลือกวิดเจ็ต"
                      : "Widgets"}
                </h3>

                <button
                  type="button"
                  onClick={() => onSetShowWidgetPicker(false)}
                  aria-label="Close widget picker"
                  className="w-10 h-10 rounded-full liquid-glass-button text-zinc-800 hover:text-black flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {!pickerApp ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-2">
                  <button
                    type="button"
                    onClick={() => setPickerApp("spotify")}
                    className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-white/60 transition-colors cursor-pointer"
                  >
                    <SpotifyLiquidGlassIcon
                      size="sm"
                      appearance={iconPreferences.theme}
                    />
                    <span className="text-xs font-medium text-zinc-900">Spotify</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPickerApp("calendar")}
                    className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-white/60 transition-colors cursor-pointer"
                  >
                    <CalendarLiquidGlassIcon
                      size="sm"
                      appearance={iconPreferences.theme}
                    />
                    <span className="text-xs font-medium text-zinc-900">
                      {isThai ? "ปฏิทิน" : "Calendar"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPickerApp("clock")}
                    className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-white/60 transition-colors cursor-pointer"
                  >
                    <ClockLiquidGlassIcon
                      size="sm"
                      appearance={iconPreferences.theme}
                      timeZone={clockRegion?.timeZone}
                      date={currentDate}
                    />
                    <span className="text-xs font-medium text-zinc-900">
                      {isThai ? "นาฬิกา" : "Clock"}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setPickerApp("settings")}
                    className="flex flex-col items-center gap-2 p-3 rounded-2xl hover:bg-white/60 transition-colors cursor-pointer"
                  >
                    <AppleSettingsLiquidGlassIcon
                      size="sm"
                      appearance={iconPreferences.theme}
                    />
                    <span className="text-xs font-medium text-zinc-900">
                      {isThai ? "การตั้งค่า" : "Settings"}
                    </span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 py-2">
                  {HOME_WIDGET_CATALOG.filter((w) => w.appId === pickerApp).map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => {
                        pulse(14);
                        onAddWidget(entry.appId, entry.id, entry.defaultSpan);
                        onSetShowWidgetPicker(false);
                      }}
                      className="flex flex-col items-start gap-2 p-3.5 rounded-2xl liquid-glass-card hover:bg-white/95 transition-all cursor-pointer active:scale-96 text-left"
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className="text-xs font-semibold text-zinc-900 truncate">
                          {isThai ? entry.titleTh : entry.titleEn}
                        </span>
                        <Plus className="w-4 h-4 text-[#007AFF] shrink-0" />
                      </div>
                      <span className="text-[11px] text-zinc-500 tabular-nums">
                        {entry.defaultSpan === 2 ? "2×1" : "1×1"} ·{" "}
                        {isDarkTheme ? "Dark Glass" : "Liquid Glass"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
