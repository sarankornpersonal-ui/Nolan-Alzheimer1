import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { AlarmClock, AlertCircle, BookOpen, Cpu, ExternalLink, ImagePlus, Lock, LogIn, MicOff, RefreshCw, Send, Timer as TimerIcon, Watch, X } from "lucide-react";
import { AppGridWorkspace, SpotifyLiquidGlassIcon } from "./components/AppGridWorkspace";
import { BottomAiAura } from "./components/BottomAiAura";
import { CalendarAppPopup } from "./components/CalendarAppPopup";
import { CameraPopup } from "./components/CameraPopup";
import { ClockAppPopup } from "./components/ClockAppPopup";
import { HomeCustomizeModal } from "./components/HomeCustomizeModal";
import { LiquidSegmentedControl } from "./components/LiquidToggle";
import { LockScreenOverlay } from "./components/LockScreenOverlay";
import { NowPlayingCard } from "./components/NowPlayingCard";
import { SettingsAppPopup } from "./components/SettingsAppPopup";
import { SpotifyAppPopup } from "./components/SpotifyAppPopup";
import { StepSlideshowPopup } from "./components/StepSlideshowPopup";
import { TopBar } from "./components/TopBar";
import { VoiceControlDock } from "./components/VoiceControlDock";
import { useCalendar } from "./hooks/useCalendar";
import {
  findCityInCatalog,
  formatStopwatchMs,
  formatTimerRemaining,
  useClock,
} from "./hooks/useClock";
import { useHomeGrid } from "./hooks/useHomeGrid";
import { useLiveVoiceSession } from "./hooks/useLiveVoiceSession";
import { useLockScreen } from "./hooks/useLockScreen";
import { useSpotify } from "./hooks/useSpotify";
import {
  SAMPLE_PROMPTS_BY_LANGUAGE,
  type AppSettingsCommandPayload,
  type ClockCommandPayload,
  type ClockTabId,
  type NolanClientContext,
  type NolanEngineMode,
  type SpokenLanguage,
  type WorkspaceAppId,
} from "./types/assistant";

function formatMovieSubtitle(text: string): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= 200) return normalized;

  const tail = normalized.slice(-200);
  const sentenceBreak = tail.search(/[.!?]\s+/);
  if (sentenceBreak > 0 && sentenceBreak < 105) {
    return tail.slice(sentenceBreak + 2).trim();
  }
  const firstSpace = tail.indexOf(" ");
  if (firstSpace > 0 && firstSpace < 30) {
    return `…${tail.slice(firstSpace + 1).trim()}`;
  }
  return `…${tail.trim()}`;
}

export default function App() {
  const prefersReducedMotion = useReducedMotion();
  const [language, setLanguage] = useState<SpokenLanguage>(() => {
    try {
      return localStorage.getItem("nolan_language") === "en" ? "en" : "th";
    } catch {
      return "th";
    }
  });
  const [selectedEngine, setSelectedEngine] = useState<NolanEngineMode>(() => {
    try {
      return localStorage.getItem("nolan_engine_mode") === "gemma-open"
        ? "gemma-open"
        : "gemini-live";
    } catch {
      return "gemini-live";
    }
  });
  const [autoGreeting, setAutoGreeting] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("nolan_auto_greeting");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [bottomAuraEnabled, setBottomAuraEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("nolan_bottom_aura");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [hapticEnabled, setHapticEnabled] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    try {
      const saved = localStorage.getItem("nolan_haptic_feedback");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("nolan_is_locked");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });
  const [openModalApp, setOpenModalApp] = useState<WorkspaceAppId | null>(() => {
    try {
      const saved = localStorage.getItem("nolan_open_modal_app");
      return saved === "spotify" ||
        saved === "calendar" ||
        saved === "settings" ||
        saved === "clock"
        ? saved
        : null;
    } catch {
      return null;
    }
  });
  const [showHomeCustomize, setShowHomeCustomize] = useState(false);
  const [isEditingGrid, setIsEditingGrid] = useState(false);
  const [showWidgetPicker, setShowWidgetPicker] = useState(false);
  const [draft, setDraft] = useState("");
  const [showExtras, setShowExtras] = useState(false);
  const [attachedNotice, setAttachedNotice] = useState<string | null>(null);
  const [commandNotice, setCommandNotice] = useState<string | null>(null);
  const [requestedClockTab, setRequestedClockTab] = useState<{
    tab: ClockTabId;
    seq: number;
  } | null>(null);
  const [requestedSettingsPage, setRequestedSettingsPage] = useState<{
    page: "general" | "nolan" | "apps" | "clock-region" | null;
    seq: number;
  } | null>(null);
  const [requestedSpotifyTab, setRequestedSpotifyTab] = useState<{
    tab: "All" | "Music" | "Podcats" | "Audiobooks";
    seq: number;
  } | null>(null);
  const [requestedCalendarView, setRequestedCalendarView] = useState<{
    view: "year" | "month";
    seq: number;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const homeHoldTimerRef = useRef<number | null>(null);
  const pointerStartYRef = useRef<number | null>(null);
  const commandNoticeTimerRef = useRef<number | null>(null);
  const languageRef = useRef<SpokenLanguage>(language);
  useEffect(() => {
    languageRef.current = language;
  }, [language]);

  const showCommandToast = useCallback((msg: string) => {
    if (!msg.trim()) return;
    setCommandNotice(msg);
    if (commandNoticeTimerRef.current !== null) {
      window.clearTimeout(commandNoticeTimerRef.current);
    }
    commandNoticeTimerRef.current = window.setTimeout(() => {
      setCommandNotice(null);
      commandNoticeTimerRef.current = null;
    }, 3400);
  }, []);

  const handleToggleHaptic = useCallback((enabled: boolean) => {
    setHapticEnabled(enabled);
    try {
      localStorage.setItem("nolan_haptic_feedback", String(enabled));
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleLockScreen = useCallback(() => {
    if (hapticEnabled && typeof window !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate?.(14);
      } catch {
        // ignore
      }
    }
    setShowExtras(false);
    setIsEditingGrid(false);
    setIsLocked(true);
  }, [hapticEnabled]);

  useEffect(() => {
    try {
      localStorage.setItem("nolan_language", language);
      localStorage.setItem("nolan_engine_mode", selectedEngine);
      localStorage.setItem("nolan_auto_greeting", String(autoGreeting));
      localStorage.setItem("nolan_bottom_aura", String(bottomAuraEnabled));
      localStorage.setItem("nolan_is_locked", String(isLocked));
      if (openModalApp) {
        localStorage.setItem("nolan_open_modal_app", openModalApp);
      } else {
        localStorage.removeItem("nolan_open_modal_app");
      }
    } catch {
      // ignore storage errors
    }
  }, [language, selectedEngine, autoGreeting, bottomAuraEnabled, isLocked, openModalApp]);

  const {
    items: homeGridItems,
    iconPreferences: homeIconPreferences,
    reorderItem: reorderHomeGridItem,
    addWidget: addHomeWidget,
    removeWidget: removeHomeWidget,
    toggleWidgetSpan: toggleHomeWidgetSpan,
    updateIconPreferences: updateHomeIconPreferences,
    resetGrid: resetHomeGrid,
  } = useHomeGrid();

  const {
    wallpapers,
    activeWallpaper,
    selectWallpaper,
    updateWallpaper,
    addWallpaper,
    deleteWallpaper,
    homeTemplates,
    activeHomeTemplateId,
    activeHomeTemplate,
    selectHomeTemplate,
    addHomeTemplate,
    updateHomeTemplate,
    deleteHomeTemplate,
  } = useLockScreen();

  // Eagerly decode critical static & custom images on startup so every UI switches without flash
  useEffect(() => {
    if (typeof window === "undefined") return;
    const urls = [
      "/assets/aistudio/2_735ef0f5.png",
      "/assets/aistudio/spotify-ios-app-icon-uw6p061459_17645e08.webp",
      "/assets/aistudio/file-13qNomXqTB_cfca56f3.png",
      activeWallpaper.imageUrl,
      activeHomeTemplate?.imageUrl,
    ].filter((u): u is string => Boolean(u));

    urls.forEach((src) => {
      const img = new Image();
      img.src = src;
      if (typeof img.decode === "function") {
        void img.decode().catch(() => {});
      }
    });
  }, [activeWallpaper.imageUrl, activeHomeTemplate?.imageUrl]);

  useEffect(() => {
    return () => {
      if (homeHoldTimerRef.current !== null) {
        window.clearTimeout(homeHoldTimerRef.current);
      }
      if (commandNoticeTimerRef.current !== null) {
        window.clearTimeout(commandNoticeTimerRef.current);
      }
    };
  }, []);

  // Clock Ecosystem hook (Region, World Clock, Alarms, Stopwatch, Timers)
  const clock = useClock(hapticEnabled);

  // Smart Calendar Ecosystem hook
  const {
    events: calendarEvents,
    calendars,
    isLoading: isCalendarLoading,
    calendarNotice,
    highlightedEventId,
    notificationPermission,
    createEvent: createCalendarEvent,
    deleteEvent: deleteCalendarEvent,
    createCalendar,
    updateCalendar,
    deleteCalendar,
    handleCalendarStateFromWs,
    requestNotificationPermission,
    testVoiceReminder,
  } = useCalendar(language);

  // Spotify voice, search, OAuth, and Web Playback hook
  const {
    authState: spotifyAuth,
    playback: spotifyPlayback,
    playerNotice: spotifyNotice,
    authError: spotifyAuthError,
    searchError: spotifySearchError,
    isConnecting: isSpotifyConnecting,
    deviceId: spotifyDeviceId,
    spotifySessionId,
    persistentToken,
    connectSpotify,
    disconnectSpotify,
    saveRedirectUri,
    togglePlayPause: toggleSpotifyPlay,
    nextTrack: nextSpotifyTrack,
    previousTrack: prevSpotifyTrack,
    toggleShuffle: toggleSpotifyShuffle,
    transferDevice: transferSpotifyDevice,
    searchTracks: searchSpotifyTracks,
    playTrack: playSpotifyTrack,
    seekTrack: seekSpotifyTrack,
    setVolume: setSpotifyVolume,
    handleSpotifyStateFromWs,
    stopAndClosePlayback,
    clearAuthError: clearSpotifyAuthError,
    clearSearchError: clearSpotifySearchError,
    refreshStatus: refreshSpotifyStatus,
  } = useSpotify();

  const setMicMutedRef = useRef<((muted: boolean) => void) | null>(null);
  const setCameraEnabledRef = useRef<((enabled: boolean) => Promise<void>) | null>(null);
  const switchLanguageRef = useRef<((nextLang: SpokenLanguage) => void) | null>(null);

  const handleClientCommand = useCallback(
    async (
      tool: "controlClock" | "controlAppAndSettings",
      args: ClockCommandPayload | AppSettingsCommandPayload
    ): Promise<Record<string, unknown>> => {
      const lang = languageRef.current;
      const isThai = lang === "th";

      if (tool === "controlClock") {
        const clockArgs = args as ClockCommandPayload;
        const result = clock.executeClockCommand(clockArgs, lang);
        if (clockArgs.openClockUi) {
          setIsLocked(false);
          setShowHomeCustomize(false);
          setIsEditingGrid(false);
          setRequestedClockTab({ tab: result.recommendedTab, seq: Date.now() });
          setOpenModalApp("clock");
        }
        showCommandToast(result.message);
        return result;
      }

      const appArgs = args as AppSettingsCommandPayload;
      const seq = Date.now();

      switch (appArgs.action) {
        case "open_app": {
          const targetApp = appArgs.appId || "clock";
          setIsLocked(false);
          setShowHomeCustomize(false);
          setIsEditingGrid(false);
          setShowExtras(false);
          if (targetApp === "clock" && appArgs.clockTab) {
            setRequestedClockTab({ tab: appArgs.clockTab, seq });
          } else if (targetApp === "settings" && appArgs.settingsPage) {
            setRequestedSettingsPage({ page: appArgs.settingsPage, seq });
          } else if (targetApp === "spotify" && appArgs.spotifyTab) {
            setRequestedSpotifyTab({ tab: appArgs.spotifyTab, seq });
          } else if (targetApp === "calendar" && appArgs.calendarView) {
            setRequestedCalendarView({ view: appArgs.calendarView, seq });
          }
          setOpenModalApp(targetApp);
          const msg = isThai ? `เปิดแอป ${targetApp} แล้วครับ` : `Opened ${targetApp}.`;
          showCommandToast(msg);
          return { success: true, appId: targetApp, message: msg };
        }

        case "close_app": {
          setOpenModalApp(null);
          setShowHomeCustomize(false);
          setIsEditingGrid(false);
          const msg = isThai ? "กลับหน้าโฮมแล้วครับ" : "Returned to Home.";
          showCommandToast(msg);
          return { success: true, message: msg };
        }

        case "lock_screen": {
          handleLockScreen();
          return {
            success: true,
            message: isThai ? "ล็อกหน้าจอแล้วครับ" : "Screen locked.",
          };
        }

        case "unlock_screen": {
          setIsLocked(false);
          const msg = isThai ? "ปลดล็อกหน้าจอแล้วครับ" : "Screen unlocked.";
          showCommandToast(msg);
          return { success: true, message: msg };
        }

        case "set_language": {
          const nextLang: SpokenLanguage = appArgs.language === "en" ? "en" : "th";
          switchLanguageRef.current?.(nextLang);
          const msg =
            nextLang === "en"
              ? "Switched language to English."
              : "เปลี่ยนเป็นภาษาไทยแล้วครับ";
          showCommandToast(msg);
          return { success: true, language: nextLang, message: msg };
        }

        case "set_haptic": {
          const nextVal = typeof appArgs.enabled === "boolean" ? appArgs.enabled : !hapticEnabled;
          handleToggleHaptic(nextVal);
          const msg = isThai
            ? nextVal
              ? "เปิดโหมดสั่นแล้วครับ"
              : "ปิดโหมดสั่นแล้วครับ"
            : nextVal
              ? "Haptic feedback enabled."
              : "Haptic feedback disabled.";
          showCommandToast(msg);
          return { success: true, hapticEnabled: nextVal, message: msg };
        }

        case "set_auto_greeting": {
          const nextVal = typeof appArgs.enabled === "boolean" ? appArgs.enabled : !autoGreeting;
          setAutoGreeting(nextVal);
          const msg = isThai
            ? nextVal
              ? "เปิดการทักทายอัตโนมัติแล้วครับ"
              : "ปิดการทักทายอัตโนมัติแล้วครับ"
            : nextVal
              ? "Auto-greeting enabled."
              : "Auto-greeting disabled.";
          showCommandToast(msg);
          return { success: true, autoGreeting: nextVal, message: msg };
        }

        case "set_bottom_aura": {
          const nextVal = typeof appArgs.enabled === "boolean" ? appArgs.enabled : !bottomAuraEnabled;
          setBottomAuraEnabled(nextVal);
          const msg = isThai
            ? nextVal
              ? "เปิดแสงออร่าด้านล่างแล้วครับ"
              : "ปิดแสงออร่าด้านล่างแล้วครับ"
            : nextVal
              ? "Bottom AI aura enabled."
              : "Bottom AI aura disabled.";
          showCommandToast(msg);
          return { success: true, bottomAuraEnabled: nextVal, message: msg };
        }

        case "set_clock_region": {
          if (appArgs.regionMode === "auto") {
            clock.setClockRegionAuto();
            const msg = isThai
              ? "ตั้งภูมิภาคนาฬิกาเป็นอัตโนมัติแล้วครับ"
              : "Set Clock region to Automatic.";
            showCommandToast(msg);
            return { success: true, mode: "auto", message: msg };
          }
          const cityOpt = findCityInCatalog(appArgs.city || appArgs.timeZone || "");
          if (cityOpt) {
            clock.setClockRegionManual(cityOpt.timeZone, cityOpt.city);
            const msg = isThai
              ? `ตั้งภูมิภาคนาฬิกาเป็น ${cityOpt.city} แล้วครับ`
              : `Clock region set to ${cityOpt.city}.`;
            showCommandToast(msg);
            return { success: true, mode: "manual", city: cityOpt.city, message: msg };
          }
          if (appArgs.timeZone) {
            clock.setClockRegionManual(appArgs.timeZone, appArgs.city);
            const msg = isThai
              ? `ตั้งเขตเวลาเป็น ${appArgs.timeZone} แล้วครับ`
              : `Time zone set to ${appArgs.timeZone}.`;
            showCommandToast(msg);
            return { success: true, mode: "manual", timeZone: appArgs.timeZone, message: msg };
          }
          setIsLocked(false);
          setRequestedSettingsPage({ page: "clock-region", seq });
          setOpenModalApp("settings");
          return {
            success: true,
            message: isThai
              ? "เปิดหน้าตั้งค่าภูมิภาคนาฬิกาให้แล้วครับ"
              : "Opened Clock Region settings.",
          };
        }

        case "set_camera": {
          const nextCamera = Boolean(appArgs.enabled ?? true);
          if (nextCamera) {
            setIsLocked(false);
            setOpenModalApp(null);
          }
          await setCameraEnabledRef.current?.(nextCamera);
          const msg = isThai
            ? nextCamera
              ? "เปิดกล้องให้แล้วครับ"
              : "ปิดกล้องให้แล้วครับ"
            : nextCamera
              ? "Camera turned on."
              : "Camera turned off.";
          showCommandToast(msg);
          return { success: true, cameraOn: nextCamera, message: msg };
        }

        case "set_mute": {
          const nextMuted = Boolean(appArgs.enabled ?? true);
          setMicMutedRef.current?.(nextMuted);
          const msg = isThai
            ? nextMuted
              ? "ปิดไมโครโฟนให้แล้วครับ"
              : "เปิดไมโครโฟนให้แล้วครับ"
            : nextMuted
              ? "Microphone muted."
              : "Microphone unmuted.";
          showCommandToast(msg);
          return { success: true, muted: nextMuted, message: msg };
        }

        case "set_home_edit": {
          const nextEdit = Boolean(appArgs.enabled ?? true);
          setIsLocked(false);
          setOpenModalApp(null);
          setIsEditingGrid(nextEdit);
          const msg = isThai
            ? nextEdit
              ? "เปิดโหมดแก้ไขหน้าโฮมแล้วครับ"
              : "ออกจากโหมดแก้ไขหน้าโฮมแล้วครับ"
            : nextEdit
              ? "Home edit mode enabled."
              : "Home edit mode closed.";
          showCommandToast(msg);
          return { success: true, editing: nextEdit, message: msg };
        }

        case "reset_home_grid": {
          resetHomeGrid();
          const msg = isThai ? "รีเซ็ตเลย์เอาต์หน้าโฮมแล้วครับ" : "Home layout reset.";
          showCommandToast(msg);
          return { success: true, message: msg };
        }

        case "open_home_customize": {
          setIsLocked(false);
          setOpenModalApp(null);
          setShowHomeCustomize(true);
          const msg = isThai
            ? "เปิดหน้าปรับแต่งพื้นหลังหน้าโฮมแล้วครับ"
            : "Opened Home customization.";
          showCommandToast(msg);
          return { success: true, message: msg };
        }

        default:
          return {
            success: false,
            message: isThai ? "ไม่รองรับคำสั่งนี้ครับ" : "Unsupported system action.",
          };
      }
    },
    [
      autoGreeting,
      bottomAuraEnabled,
      clock,
      handleLockScreen,
      handleToggleHaptic,
      hapticEnabled,
      resetHomeGrid,
      showCommandToast,
    ]
  );

  // Quantize running timer/stopwatch to 1-second buckets so client_context sync stays lightweight
  const timerRemainingSecBucket = Math.ceil(clock.effectiveTimerRemainingMs / 1000) * 1000;
  const stopwatchElapsedSecBucket = Math.floor(clock.currentStopwatchMs / 1000) * 1000;
  const worldClockNamesKey = clock.worldClocks.map((c) => c.city).join("|");

  const clientContext: NolanClientContext = useMemo(
    () => ({
      activeApp: openModalApp,
      isLocked,
      hapticEnabled,
      autoGreeting,
      bottomAuraEnabled,
      isCameraOn: false,
      isMuted: false,
      clockRegion: clock.regionConfig,
      timerRunning: clock.timer.isRunning,
      timerRemainingMs: timerRemainingSecBucket,
      stopwatchRunning: clock.stopwatch.isRunning,
      stopwatchElapsedMs: stopwatchElapsedSecBucket,
      stopwatchLapsCount: clock.stopwatch.laps.length,
      alarmsCount: clock.alarms.length,
      worldClocks: worldClockNamesKey ? worldClockNamesKey.split("|") : [],
      hasActiveAlert: Boolean(clock.activeAlert),
    }),
    [
      openModalApp,
      isLocked,
      hapticEnabled,
      autoGreeting,
      bottomAuraEnabled,
      clock.regionConfig,
      clock.timer.isRunning,
      timerRemainingSecBucket,
      clock.stopwatch.isRunning,
      stopwatchElapsedSecBucket,
      clock.stopwatch.laps.length,
      clock.alarms.length,
      worldClockNamesKey,
      clock.activeAlert,
    ]
  );

  // Live Voice & Nolan Session hook
  const {
    status,
    engineMode,
    isThinking,
    errorMessage,
    fallbackNotice,
    isAuthError,
    isQuotaError,
    micWarning,
    cameraError,
    isMuted,
    hasMic,
    isCameraOn,
    cameraStream,
    elapsedSeconds,
    transcript,
    stepGuide,
    academicSources,
    inputAnalyserRef,
    outputAnalyserRef,
    startSession,
    retrySession,
    stopSession,
    toggleMute,
    setMicMuted,
    toggleCamera,
    setCameraEnabled,
    sendTextMessage,
    sendImageFrame,
    dismissFallbackNotice,
    dismissStepGuide,
    dismissAcademicSources,
  } = useLiveVoiceSession({
    spotifySessionId,
    spotifyPersistentToken: persistentToken,
    spotifyDeviceId,
    clientContext,
    onSpotifyState: handleSpotifyStateFromWs,
    onCalendarState: handleCalendarStateFromWs,
    onClientCommand: handleClientCommand,
  });

  useEffect(() => {
    setMicMutedRef.current = setMicMuted;
    setCameraEnabledRef.current = setCameraEnabled;
  }, [setMicMuted, setCameraEnabled]);

  useEffect(() => {
    setSelectedEngine(engineMode);
  }, [engineMode]);

  const isActive =
    status === "connecting" || status === "listening" || status === "speaking";
  const isLive = status === "listening" || status === "speaking";

  // Automatically close Spotify popup? No — keep it open until user dismisses,
  // unless user opens camera/guide/settings.
  const hasAnyOpenWindow = Boolean(
    openModalApp || isCameraOn || stepGuide || spotifyPlayback?.track
  );
  const isInApp = Boolean(openModalApp);

  // Close openModalApp with Escape key for snappy keyboard accessibility
  useEffect(() => {
    if (!openModalApp) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenModalApp(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openModalApp]);

  const handleSelectLanguageAndTalk = useCallback(
    (nextLang: SpokenLanguage) => {
      setLanguage(nextLang);
      if (isActive && nextLang !== language) {
        stopSession();
        window.setTimeout(() => {
          void startSession(nextLang, selectedEngine, autoGreeting);
        }, 120);
      }
    },
    [autoGreeting, isActive, language, selectedEngine, startSession, stopSession]
  );

  useEffect(() => {
    switchLanguageRef.current = handleSelectLanguageAndTalk;
  }, [handleSelectLanguageAndTalk]);

  const handleSwitchEngine = (nextEngine: NolanEngineMode) => {
    setSelectedEngine(nextEngine);
    if (isActive) {
      stopSession();
      window.setTimeout(() => {
        void startSession(language, nextEngine, autoGreeting);
      }, 120);
    }
  };

  const handleOpenWorkspaceApp = (appId: WorkspaceAppId) => {
    setOpenModalApp(appId);
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || !isLive) return;
    sendTextMessage(draft);
    setDraft("");
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") return;
      const [header, base64] = result.split(",");
      if (!base64) return;
      const mimeMatch = header.match(/data:([^;]+);/);
      const mimeType = mimeMatch ? mimeMatch[1] : "image/jpeg";
      sendImageFrame(base64, mimeType);
      setAttachedNotice(
        language === "th"
          ? `ส่งรูป "${file.name}" ให้โนแลนดูแล้ว พูดถามได้เลยครับ`
          : `Sent "${file.name}" to Nolan — ask anything about it.`
      );
      window.setTimeout(() => setAttachedNotice(null), 4000);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const activeSubtitle =
    transcript.length > 0 ? transcript[transcript.length - 1] : null;

  const subtitleText = useMemo(() => {
    if (!activeSubtitle?.text) return "";
    return formatMovieSubtitle(activeSubtitle.text);
  }, [activeSubtitle]);

  const samplePrompts = SAMPLE_PROMPTS_BY_LANGUAGE[language];

  const embedHostRef = useRef<HTMLDivElement | null>(null);
  const persistentEmbedSrc = useMemo(() => {
    if (!spotifyPlayback?.useEmbed) return null;
    if (spotifyPlayback.embedUrl) return spotifyPlayback.embedUrl;
    if (spotifyPlayback.track?.id) {
      return `https://open.spotify.com/embed/track/${encodeURIComponent(
        spotifyPlayback.track.id
      )}?utm_source=generator&theme=0`;
    }
    return null;
  }, [spotifyPlayback?.useEmbed, spotifyPlayback?.embedUrl, spotifyPlayback?.track?.id]);

  const syncPersistentEmbedPosition = useCallback(() => {
    const host = embedHostRef.current;
    if (!host) return;
    if (isLocked) {
      host.style.top = "auto";
      host.style.left = "auto";
      host.style.bottom = "4px";
      host.style.right = "4px";
      host.style.width = "300px";
      host.style.height = "80px";
      host.style.opacity = "0.001";
      host.style.pointerEvents = "none";
      host.style.zIndex = "-1";
      return;
    }
    const slot = document.querySelector<HTMLElement>('[data-spotify-embed-slot="true"]');
    if (!slot) {
      host.style.top = "auto";
      host.style.left = "auto";
      host.style.bottom = "4px";
      host.style.right = "4px";
      host.style.width = "300px";
      host.style.height = "80px";
      host.style.opacity = "0.001";
      host.style.pointerEvents = "none";
      host.style.zIndex = "-1";
      return;
    }

    const rect = slot.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      host.style.opacity = "0.001";
      host.style.pointerEvents = "none";
      host.style.zIndex = "-1";
      return;
    }

    const computedRadius = window.getComputedStyle(slot).borderRadius || "16px";
    host.style.top = `${rect.top}px`;
    host.style.left = `${rect.left}px`;
    host.style.bottom = "auto";
    host.style.right = "auto";
    host.style.width = `${rect.width}px`;
    host.style.height = `${rect.height}px`;
    host.style.borderRadius = computedRadius;
    host.style.opacity = "1";
    host.style.pointerEvents = "auto";
    host.style.zIndex = "35";
  }, []);

  useLayoutEffect(() => {
    if (!persistentEmbedSrc) return;
    syncPersistentEmbedPosition();

    let rafId = 0;
    let resizeObserver: ResizeObserver | null = null;
    const endTime = performance.now() + 720;

    const attachSlotObserver = () => {
      resizeObserver?.disconnect();
      const slot = document.querySelector<HTMLElement>('[data-spotify-embed-slot="true"]');
      if (slot && typeof ResizeObserver !== "undefined") {
        resizeObserver = new ResizeObserver(() => {
          syncPersistentEmbedPosition();
        });
        resizeObserver.observe(slot);
      }
    };

    attachSlotObserver();

    const tick = () => {
      syncPersistentEmbedPosition();
      if (performance.now() < endTime) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);

    const mutationObserver = new MutationObserver(() => {
      attachSlotObserver();
      syncPersistentEmbedPosition();
    });
    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-spotify-embed-slot"],
    });

    window.addEventListener("resize", syncPersistentEmbedPosition);
    window.addEventListener("scroll", syncPersistentEmbedPosition, true);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener("resize", syncPersistentEmbedPosition);
      window.removeEventListener("scroll", syncPersistentEmbedPosition, true);
    };
  }, [
    persistentEmbedSrc,
    isLocked,
    openModalApp,
    isCameraOn,
    stepGuide,
    spotifyPlayback?.track?.id,
    syncPersistentEmbedPosition,
  ]);

  return (
    <MotionConfig reducedMotion="user">
    <div
      onPointerDown={(e) => {
        if (isLocked || isInApp || showHomeCustomize || showWidgetPicker) return;
        if ((e.target as HTMLElement).closest("button, input, a, select, [role='dialog'], [data-grid-item-id], [data-tile-control], [data-widget-action]")) {
          return;
        }
        pointerStartYRef.current = e.clientY;
        if (homeHoldTimerRef.current !== null) {
          window.clearTimeout(homeHoldTimerRef.current);
        }
        homeHoldTimerRef.current = window.setTimeout(() => {
          setIsEditingGrid(true);
        }, 520);
      }}
      onPointerMove={(e) => {
        if (pointerStartYRef.current !== null) {
          const deltaY = e.clientY - pointerStartYRef.current;
          // Downward swipe of more than 50px pulls down the lock screen
          if (deltaY > 50) {
            pointerStartYRef.current = null;
            if (homeHoldTimerRef.current !== null) {
              window.clearTimeout(homeHoldTimerRef.current);
              homeHoldTimerRef.current = null;
            }
            handleLockScreen();
            return;
          }
          if (Math.abs(deltaY) > 12) {
            if (homeHoldTimerRef.current !== null) {
              window.clearTimeout(homeHoldTimerRef.current);
              homeHoldTimerRef.current = null;
            }
          }
        }
      }}
      onPointerUp={() => {
        pointerStartYRef.current = null;
        if (homeHoldTimerRef.current !== null) {
          window.clearTimeout(homeHoldTimerRef.current);
          homeHoldTimerRef.current = null;
        }
      }}
      onPointerLeave={() => {
        pointerStartYRef.current = null;
        if (homeHoldTimerRef.current !== null) {
          window.clearTimeout(homeHoldTimerRef.current);
          homeHoldTimerRef.current = null;
        }
      }}
      onPointerCancel={() => {
        pointerStartYRef.current = null;
        if (homeHoldTimerRef.current !== null) {
          window.clearTimeout(homeHoldTimerRef.current);
          homeHoldTimerRef.current = null;
        }
      }}
      className="min-h-[100dvh] flex flex-col bg-white text-zinc-900 relative overflow-x-hidden touch-manipulation"
    >
      {/* Home Background Layer: Blank pure white canvas if user hasn't added one, or selected custom Home template */}
      {activeHomeTemplate ? (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-slate-900 gpu-layer">
          {activeHomeTemplate.imageUrl ? (
            <img
              src={activeHomeTemplate.imageUrl}
              alt={activeHomeTemplate.name}
              referrerPolicy="no-referrer"
              loading="eager"
              decoding="sync"
              style={{ transform: `scale(${activeHomeTemplate.zoom || 1}) translateZ(0)` }}
              className="w-full h-full object-cover transition-transform duration-200 gpu-layer"
            />
          ) : (
            <div
              style={{
                background: activeHomeTemplate.gradientCss || "#FFFFFF",
                transform: `scale(${activeHomeTemplate.zoom || 1}) translateZ(0)`,
              }}
              className="w-full h-full transition-transform duration-200 gpu-layer"
            />
          )}
          {activeHomeTemplate.dimOpacity > 0 && (
            <div
              style={{ opacity: activeHomeTemplate.dimOpacity }}
              className="absolute inset-0 bg-black"
            />
          )}
        </div>
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 opacity-[0.45]"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(148, 163, 184, 0.22) 1px, transparent 0)",
            backgroundSize: "28px 28px",
          }}
        />
      )}

      {/* Top Bar: Appears smoothly when user starts Nolan AI */}
      <AnimatePresence>
        {isActive && (
          <motion.div
            key="nolan-topbar"
            initial={{ opacity: 0, y: prefersReducedMotion ? 0 : -14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -14 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
            className="relative z-30 gpu-layer"
          >
            <TopBar
              language={language}
              status={status}
              isMuted={isMuted}
              elapsedSeconds={elapsedSeconds}
              onSelectLanguage={handleSelectLanguageAndTalk}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top-Left Home Clock (Small compact time synced with Clock Settings) */}
      {!isLocked && !isInApp && (
        <button
          type="button"
          onClick={() => handleOpenWorkspaceApp("clock")}
          aria-label={language === "th" ? "เปิดแอปนาฬิกา" : "Open Clock app"}
          className={`fixed ${
            isActive ? "top-[calc(env(safe-area-inset-top)+5rem)]" : "top-[max(1rem,env(safe-area-inset-top))]"
          } left-4 sm:left-6 z-40 h-10 px-1 inline-flex items-center text-left cursor-pointer transition-transform active:scale-95 select-none`}
        >
          <span
            className={`text-sm sm:text-[15px] font-semibold leading-none tabular-nums tracking-tight ${
              activeHomeTemplate
                ? "text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.55)]"
                : "text-zinc-900"
            }`}
          >
            {clock.zonedNow.hhmm}
          </span>
        </button>
      )}

      {/* Top Cover Sheet Pull Handle: Slide up-to-down to open Lock Screen */}
      {!isLocked && !isInApp && (
        <motion.div
          drag="y"
          dragConstraints={{ top: 0, bottom: 90 }}
          dragElastic={0.4}
          dragSnapToOrigin
          onDragEnd={(_e, info) => {
            if (info.offset.y > 35 || info.velocity.y > 200) {
              handleLockScreen();
            }
          }}
          className={`fixed ${
            isActive ? "top-[calc(env(safe-area-inset-top)+5rem)]" : "top-[max(0.5rem,env(safe-area-inset-top))]"
          } left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-1 cursor-grab active:cursor-grabbing select-none touch-none group py-3 px-12`}
          aria-label={language === "th" ? "เลื่อนลงเพื่อล็อกหน้าจอ" : "Slide down to lock screen"}
          title={language === "th" ? "เลื่อนลงเพื่อล็อกหน้าจอ" : "Slide down to lock screen"}
        >
          <span
            className={`block w-14 sm:w-16 h-1 rounded-full transition-colors ${
              activeHomeTemplate
                ? "bg-white/60 group-hover:bg-white/90 shadow-sm"
                : "bg-zinc-300 group-hover:bg-zinc-400"
            }`}
          />
        </motion.div>
      )}

      {/* Top-Right Home Control: Lock Only (Home Edit entered via Long-Press) */}
      {!isLocked && !isInApp && (
        <div
          className={`fixed ${
            isActive ? "top-[calc(env(safe-area-inset-top)+5rem)]" : "top-[max(1rem,env(safe-area-inset-top))]"
          } right-4 sm:right-6 z-40 flex items-center gap-2`}
        >
          <button
            type="button"
            onClick={handleLockScreen}
            aria-label={language === "th" ? "ล็อกหน้าจอ" : "Lock screen"}
            title={language === "th" ? "ล็อกหน้าจอ" : "Lock screen"}
            className="w-10 h-10 rounded-full liquid-glass-button text-zinc-700 hover:text-black flex items-center justify-center shadow-xs transition-all active:scale-90 cursor-pointer"
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Main Workspace: App Grid + Full-Screen Zoom App Transitions */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 pb-[max(12rem,calc(env(safe-area-inset-bottom)+11rem))] pt-[max(4rem,calc(env(safe-area-inset-top)+3.25rem))] sm:pt-[max(3.5rem,calc(env(safe-area-inset-top)+2.75rem))] gap-6">
        <AnimatePresence mode="popLayout">
          {openModalApp === "spotify" ? (
            <SpotifyAppPopup
              key="app-popup-spotify"
              language={language}
              authState={spotifyAuth}
              playback={spotifyPlayback}
              authError={spotifyAuthError}
              searchError={spotifySearchError}
              isConnecting={isSpotifyConnecting}
              onConnect={() => void connectSpotify()}
              onDisconnect={() => void disconnectSpotify()}
              onTogglePlay={() => void toggleSpotifyPlay()}
              onNext={() => void nextSpotifyTrack()}
              onPrevious={() => void prevSpotifyTrack()}
              onSeek={(pos) => void seekSpotifyTrack(pos)}
              onToggleShuffle={() => void toggleSpotifyShuffle()}
              onTransferDevice={(id) => void transferSpotifyDevice(id)}
              onSearchTracks={searchSpotifyTracks}
              onPlayTrack={playSpotifyTrack}
              onStopAndClose={() => void stopAndClosePlayback()}
              onSetVolume={(v) => void setSpotifyVolume(v)}
              onSaveRedirectUri={saveRedirectUri}
              onClearAuthError={clearSpotifyAuthError}
              onClearSearchError={clearSpotifySearchError}
              onRefreshStatus={() => void refreshSpotifyStatus()}
              hapticEnabled={hapticEnabled}
              onToggleHaptic={handleToggleHaptic}
              requestedTab={requestedSpotifyTab}
              onClose={() => setOpenModalApp(null)}
            />
          ) : openModalApp === "calendar" ? (
            <CalendarAppPopup
              key="app-popup-calendar"
              language={language}
              events={calendarEvents}
              calendars={calendars}
              isLoading={isCalendarLoading}
              highlightedEventId={highlightedEventId}
              notificationPermission={notificationPermission}
              onCreateEvent={createCalendarEvent}
              onDeleteEvent={deleteCalendarEvent}
              onCreateCalendar={createCalendar}
              onToggleCalendar={(id, visible) => updateCalendar(id, { visible })}
              onDeleteCalendar={deleteCalendar}
              onRequestNotifications={requestNotificationPermission}
              onTestVoiceReminder={testVoiceReminder}
              hapticEnabled={hapticEnabled}
              onToggleHaptic={handleToggleHaptic}
              requestedView={requestedCalendarView}
              onClose={() => setOpenModalApp(null)}
            />
          ) : openModalApp === "clock" ? (
            <ClockAppPopup
              key="app-popup-clock"
              language={language}
              hapticEnabled={hapticEnabled}
              onToggleHaptic={handleToggleHaptic}
              regionConfig={clock.regionConfig}
              currentDate={clock.currentDate}
              worldClocks={clock.worldClocks}
              alarms={clock.alarms}
              stopwatch={clock.stopwatch}
              currentStopwatchMs={clock.currentStopwatchMs}
              timer={clock.timer}
              effectiveTimerRemainingMs={clock.effectiveTimerRemainingMs}
              requestedTab={requestedClockTab}
              onAddWorldClock={clock.addWorldClock}
              onRemoveWorldClock={clock.removeWorldClock}
              onAddAlarm={clock.addAlarm}
              onUpdateAlarm={clock.updateAlarm}
              onToggleAlarm={clock.toggleAlarm}
              onDeleteAlarm={clock.deleteAlarm}
              onToggleStopwatch={clock.toggleStopwatch}
              onLapOrResetStopwatch={clock.lapOrResetStopwatch}
              onSetTimerPickerDuration={clock.setTimerPickerDuration}
              onStartTimer={clock.startTimer}
              onPauseOrResumeTimer={clock.pauseOrResumeTimer}
              onCancelTimer={clock.cancelTimer}
              onSetTimerSound={clock.setTimerSound}
              onClose={() => setOpenModalApp(null)}
            />
          ) : openModalApp === "settings" ? (
            <SettingsAppPopup
              key="app-popup-settings"
              language={language}
              engineMode={selectedEngine}
              autoGreeting={autoGreeting}
              bottomAuraEnabled={bottomAuraEnabled}
              clockRegion={clock.regionConfig}
              currentDate={clock.currentDate}
              onSetClockRegionAuto={clock.setClockRegionAuto}
              onSetClockRegionManual={clock.setClockRegionManual}
              spotifyCallbackUrl={spotifyAuth.callbackUrl}
              spotifySavedRedirectUri={spotifyAuth.savedRedirectUri}
              spotifyDefaultCallbackUrl={spotifyAuth.defaultCallbackUrl}
              spotifyConnected={spotifyAuth.connected}
              spotifyDisplayName={spotifyAuth.displayName}
              spotifyAvatarUrl={spotifyAuth.avatarUrl}
              spotifyProduct={spotifyAuth.product}
              isSpotifyConnecting={isSpotifyConnecting}
              onChangeLanguage={handleSelectLanguageAndTalk}
              onChangeEngine={handleSwitchEngine}
              onToggleAutoGreeting={setAutoGreeting}
              onToggleBottomAura={setBottomAuraEnabled}
              onSaveSpotifyRedirectUri={saveRedirectUri}
              onConnectSpotify={() => void connectSpotify()}
              onDisconnectSpotify={() => void disconnectSpotify()}
              hapticEnabled={hapticEnabled}
              onToggleHaptic={handleToggleHaptic}
              requestedPage={requestedSettingsPage}
              onClose={() => setOpenModalApp(null)}
            />
          ) : isCameraOn || stepGuide ? (
            <motion.div
              key="app-popup-media-guide"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="w-full max-w-5xl flex flex-col lg:flex-row items-center justify-center gap-6"
            >
              <AnimatePresence>
                {isCameraOn && (
                  <CameraPopup
                    key="camera-popup"
                    language={language}
                    cameraStream={cameraStream}
                    onClose={() => void toggleCamera()}
                  />
                )}
              </AnimatePresence>
              <AnimatePresence>
                {stepGuide && (
                  <StepSlideshowPopup
                    key="guide-popup"
                    guide={stepGuide}
                    language={language}
                    onClose={dismissStepGuide}
                  />
                )}
              </AnimatePresence>
            </motion.div>
          ) : (
            <div key="app-grid-home" className="w-full flex flex-col items-center gap-8">
              <AppGridWorkspace
                language={language}
                items={homeGridItems}
                iconPreferences={homeIconPreferences}
                isEditingGrid={isEditingGrid}
                showWidgetPicker={showWidgetPicker}
                hasCustomBackground={Boolean(activeHomeTemplate)}
                spotifyConnected={spotifyAuth.connected}
                spotifyPlayback={spotifyPlayback}
                calendarEvents={calendarEvents}
                clockRegion={clock.regionConfig}
                currentDate={clock.currentDate}
                worldClocks={clock.worldClocks}
                clockTimer={clock.timer}
                clockTimerRemainingMs={clock.effectiveTimerRemainingMs}
                hapticEnabled={hapticEnabled}
                selectedEngine={selectedEngine}
                autoGreeting={autoGreeting}
                onOpenApp={handleOpenWorkspaceApp}
                onReorderItem={reorderHomeGridItem}
                onAddWidget={addHomeWidget}
                onRemoveWidget={removeHomeWidget}
                onToggleWidgetSpan={toggleHomeWidgetSpan}
                onUpdateIconPreferences={updateHomeIconPreferences}
                onOpenWallpaperCustomize={() => setShowHomeCustomize(true)}
                onResetGrid={resetHomeGrid}
                onSetEditingGrid={setIsEditingGrid}
                onSetShowWidgetPicker={setShowWidgetPicker}
                onToggleSpotifyPlay={() => void toggleSpotifyPlay()}
                onNextSpotifyTrack={() => void nextSpotifyTrack()}
                onPrevSpotifyTrack={() => void prevSpotifyTrack()}
                onToggleSpotifyShuffle={() => void toggleSpotifyShuffle()}
                onTestCalendarAlert={(ev) => void testVoiceReminder(ev)}
                onPauseOrResumeTimer={clock.pauseOrResumeTimer}
                onStartQuickTimer={clock.startTimer}
                onCancelTimer={clock.cancelTimer}
                onToggleHaptic={handleToggleHaptic}
                onChangeLanguage={handleSelectLanguageAndTalk}
                onChangeEngine={handleSwitchEngine}
                onToggleAutoGreeting={setAutoGreeting}
              />

              {/* Floating Spotify Now Playing Card on Grid Home when playing & no dedicated Spotify player widget is placed */}
              <AnimatePresence>
                {spotifyPlayback?.track &&
                  !homeGridItems.some(
                    (it) => it.kind === "widget" && it.widgetId === "spotify-player"
                  ) && (
                    <motion.div
                      key="home-now-playing"
                      initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 12, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: prefersReducedMotion ? 0 : 10, scale: 0.96 }}
                      transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
                      className="w-full flex justify-center"
                    >
                      <NowPlayingCard
                        playback={spotifyPlayback}
                        language={language}
                        onTogglePlay={toggleSpotifyPlay}
                        onNext={nextSpotifyTrack}
                        onPrevious={prevSpotifyTrack}
                        onSeek={(pos) => void seekSpotifyTrack(pos)}
                        onTransferDevice={transferSpotifyDevice}
                      />
                    </motion.div>
                  )}
              </AnimatePresence>
            </div>
          )}
        </AnimatePresence>
      </main>

      {/* Bottom AI Gradient Glow Animation (active when Nolan is running, enhanced over open apps) */}
      <BottomAiAura
        visible={bottomAuraEnabled && isActive}
        status={status}
        hasOpenApp={hasAnyOpenWindow}
      />

      {/* Floating Active Timer / Stopwatch Pill (when outside Clock app) */}
      <AnimatePresence>
        {!isLocked &&
          openModalApp !== "clock" &&
          (clock.timer.isRunning || clock.stopwatch.isRunning) && (
            <motion.button
              key="floating-clock-activity-pill"
              type="button"
              onClick={() => {
                setRequestedClockTab({
                  tab: clock.timer.isRunning ? "timers" : "stopwatch",
                  seq: Date.now(),
                });
                setOpenModalApp("clock");
              }}
              initial={{ opacity: 0, y: -10, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.94 }}
              transition={{ duration: 0.2 }}
              className={`fixed ${
                isInApp
                  ? "top-[max(1.2rem,env(safe-area-inset-top))]"
                  : isActive
                    ? "top-[calc(env(safe-area-inset-top)+5.15rem)]"
                    : "top-[max(1.05rem,env(safe-area-inset-top))]"
              } left-[4.4rem] sm:left-24 z-40 h-9 px-3 rounded-full bg-[#1C1C1E]/90 backdrop-blur-xl border border-white/15 text-[#FF9F0A] shadow-lg inline-flex items-center gap-1.5 text-xs font-semibold tabular-nums cursor-pointer active:scale-95 transition-transform`}
            >
              {clock.timer.isRunning ? (
                <>
                  <TimerIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{formatTimerRemaining(clock.effectiveTimerRemainingMs)}</span>
                </>
              ) : (
                <>
                  <Watch className="w-3.5 h-3.5 shrink-0" />
                  <span>{formatStopwatchMs(clock.currentStopwatchMs)}</span>
                </>
              )}
            </motion.button>
          )}
      </AnimatePresence>

      {/* Floating In-App Spotify / Calendar / Command Notice */}
      <AnimatePresence>
        {isInApp && (spotifyNotice || calendarNotice || commandNotice) && (
          <motion.div
            key="in-app-floating-notice"
            role="status"
            aria-live="polite"
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className={`fixed top-[max(1.25rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-full border shadow-xl text-xs sm:text-sm font-medium pointer-events-auto whitespace-nowrap ${
              commandNotice
                ? "bg-zinc-900/95 text-[#FF9F0A] border-white/15"
                : calendarNotice && openModalApp === "calendar"
                  ? "bg-[#007AFF] text-white border-white/25"
                  : "bg-zinc-900/95 text-[#1ed760] border-white/15"
            }`}
          >
            {commandNotice ||
              (openModalApp === "calendar" && calendarNotice
                ? calendarNotice
                : spotifyNotice || calendarNotice)}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Minimized Bottom-Left Nolan Dock (Shown when an app like Spotify or Settings is open) */}
      <AnimatePresence>
        {isInApp && (
          <motion.div
            key="nolan-in-app-dock"
            initial={{ opacity: 0, y: 20, scale: 0.88 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.88 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] sm:bottom-[max(1.25rem,env(safe-area-inset-bottom))] sm:left-6 z-[60] flex flex-col items-start gap-2 pointer-events-none"
          >
            {/* In-app compact subtitle speech bubble if Nolan or user is speaking */}
            {isActive && (subtitleText || isThinking || academicSources.length > 0) && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.92 }}
                className="liquid-glass rounded-2xl px-3.5 py-2 text-xs text-zinc-900 max-w-[290px] sm:max-w-xs shadow-xl pointer-events-auto border border-white/60 space-y-1.5"
              >
                {(subtitleText || isThinking) && (
                  <div>
                    <span className="font-semibold text-blue-700 mr-1.5">Nolan:</span>
                    <span>{subtitleText || (isThinking ? (language === "th" ? "กำลังคิด..." : "Thinking...") : "")}</span>
                  </div>
                )}
                {academicSources.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-zinc-200/60">
                    {academicSources.slice(0, 2).map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white/80 text-[11px] text-blue-700 hover:underline max-w-full"
                      >
                        <BookOpen className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span className="truncate max-w-[160px]">{src.title}</span>
                        <ExternalLink className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                )}
              </motion.div>
            )}

            <div className="pointer-events-auto">
              <VoiceControlDock
                language={language}
                status={status}
                isMuted={isMuted}
                isCameraOn={isCameraOn}
                hasMic={hasMic}
                showExtras={false}
                isCompact={true}
                inputAnalyserRef={inputAnalyserRef}
                outputAnalyserRef={outputAnalyserRef}
                onStartSession={() => void startSession(language, selectedEngine, autoGreeting)}
                onEndSession={stopSession}
                onToggleMute={toggleMute}
                onToggleCamera={toggleCamera}
                onToggleExtras={() => setShowExtras((prev) => !prev)}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Persistent Bottom Stack: Movie Subtitles + Extras Drawer + Liquid Glass AI Dock (Returns when app swiped away) */}
      <AnimatePresence>
        {!isInApp && (
          <motion.div
            key="nolan-home-stack"
            initial={{ opacity: 0, y: 24, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.95 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-2.5 w-full max-w-xl px-4 pointer-events-none"
          >
            {/* Subtitle Strip */}
            <AnimatePresence>
          {isActive && (subtitleText || status === "connecting" || isThinking) && (
            <motion.div
              key="nolan-subtitle"
              aria-live="polite"
              initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: prefersReducedMotion ? 0 : 8, scale: 0.97 }}
              transition={{ duration: prefersReducedMotion ? 0.08 : 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="w-full liquid-glass rounded-2xl px-5 py-3 text-center pointer-events-auto"
            >
              {isThinking ? (
                <p
                  className={`text-sm sm:text-base text-zinc-500 ${
                    language === "th" ? "font-light" : "font-medium"
                  }`}
                >
                  {language === "th"
                    ? "โนแลนกำลังคิดคำตอบ..."
                    : "Nolan is thinking..."}
                </p>
              ) : subtitleText ? (
                <p
                  className={`text-base sm:text-lg leading-relaxed text-zinc-900 text-balance ${
                    language === "th" ? "font-light" : "font-medium"
                  }`}
                >
                  <span
                    className={
                      activeSubtitle?.role === "user"
                        ? `text-sky-700 mr-2 ${language === "th" ? "font-light" : "font-semibold"}`
                        : "text-blue-700 font-semibold mr-2"
                    }
                  >
                    {activeSubtitle?.role === "user"
                      ? language === "th"
                        ? "คุณ:"
                        : "You:"
                      : "Nolan:"}
                  </span>
                  <span>{subtitleText}</span>
                </p>
              ) : (
                <p
                  className={`text-sm sm:text-base text-zinc-500 ${
                    language === "th" ? "font-light" : "font-medium"
                  }`}
                >
                  {language === "th"
                    ? "กำลังเชื่อมต่อกับโนแลน..."
                    : "Connecting to Nolan..."}
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Academic Citations Strip (Wikipedia & Internet References) */}
        <AnimatePresence>
          {isActive && academicSources.length > 0 && (
            <motion.div
              key="nolan-academic-sources"
              initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: prefersReducedMotion ? 0 : 6, scale: 0.97 }}
              transition={{ duration: prefersReducedMotion ? 0.08 : 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="w-full liquid-glass rounded-2xl px-3.5 py-2.5 pointer-events-auto"
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-700">
                  <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{language === "th" ? "แหล่งอ้างอิง" : "Sources"}</span>
                </div>
                <button
                  type="button"
                  onClick={dismissAcademicSources}
                  aria-label={language === "th" ? "ปิดแหล่งอ้างอิง" : "Dismiss sources"}
                  className="text-zinc-500 hover:text-zinc-800 p-0.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {academicSources.map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 max-w-full px-2.5 py-1 rounded-xl liquid-glass-button text-xs text-zinc-800 hover:text-blue-700 transition-colors"
                  >
                    <span className="font-medium truncate max-w-[180px]">{src.title}</span>
                    <span className="text-[10px] text-zinc-500 shrink-0">· {src.publisher}</span>
                    <ExternalLink className="w-3 h-3 text-zinc-500 shrink-0" aria-hidden="true" />
                  </a>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Notices & Error Banners */}
        {(errorMessage || fallbackNotice || cameraError || micWarning || attachedNotice || spotifyNotice || calendarNotice || commandNotice) && (
          <div className="w-full space-y-2 pointer-events-auto">
            {fallbackNotice && !errorMessage && (
              <div
                role="status"
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs sm:text-sm text-amber-950 liquid-glass rounded-2xl border border-amber-200/80"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertCircle
                    className="w-4 h-4 shrink-0 text-amber-600"
                    aria-hidden="true"
                  />
                  <span className="leading-snug">{fallbackNotice}</span>
                </div>
                <button
                  type="button"
                  onClick={dismissFallbackNotice}
                  aria-label="Dismiss notice"
                  className="text-amber-700 hover:text-amber-950 shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
            {errorMessage && (
              <div
                role="alert"
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 text-xs sm:text-sm text-red-950 bg-red-50/90 backdrop-blur-xl border border-red-200/80 rounded-2xl shadow-md"
              >
                <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                  <AlertCircle
                    className="w-4 h-4 shrink-0 text-red-600 mt-0.5 sm:mt-0"
                    aria-hidden="true"
                  />
                  <div className="space-y-0.5 min-w-0">
                    <p className={`text-red-900 ${language === "th" ? "font-light" : "font-semibold"}`}>
                      {isQuotaError
                        ? language === "th"
                          ? "เครดิตของโปรเจกต์หมดลง (Credits Depleted)"
                          : "Gemini Prepayment Credits Depleted"
                        : isAuthError
                          ? language === "th"
                            ? "คีย์ API ไม่ถูกต้อง (Invalid API Key)"
                            : "API Key Not Valid"
                          : language === "th"
                            ? "การเชื่อมต่อขัดข้อง"
                            : "Connection Error"}
                    </p>
                    <p className={`text-xs text-red-800 leading-relaxed ${language === "th" ? "font-light" : ""}`}>
                      {isQuotaError ? (
                        <>
                          {language === "th"
                            ? "กรุณาตรวจสอบ Billing ที่ "
                            : "Please check billing at "}
                          <a
                            href="https://ai.studio/projects"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline font-semibold hover:text-red-950 inline-flex items-center gap-0.5"
                          >
                            ai.studio/projects
                            <ExternalLink className="w-3 h-3 inline" />
                          </a>
                          {language === "th"
                            ? " หรือใช้โหมดเสียงปกติได้ทันทีครับ"
                            : " or switch to standard mode immediately."}
                        </>
                      ) : isAuthError ? (
                        language === "th"
                          ? "กรุณาตรวจสอบ GEMINI_API_KEY หรือใช้โหมดเสียงปกติได้ทันทีครับ"
                          : "Please verify your GEMINI_API_KEY or switch to standard mode."
                      ) : (
                        errorMessage
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  {(isQuotaError || isAuthError) && engineMode !== "gemma-open" && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEngine("gemma-open");
                        void retrySession("gemma-open");
                      }}
                      className={`inline-flex items-center gap-1.5 h-10 px-4 text-xs text-white bg-blue-600 hover:bg-blue-700 rounded-full transition-transform active:scale-95 shrink-0 cursor-pointer shadow-sm ${
                        language === "th" ? "font-light" : "font-medium"
                      }`}
                    >
                      <span>{language === "th" ? "ใช้โหมดปกติ" : "Use Standard Mode"}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void retrySession()}
                    className={`inline-flex items-center gap-1.5 h-10 px-4 text-xs text-white bg-red-600 hover:bg-red-700 rounded-full transition-transform active:scale-95 shrink-0 cursor-pointer shadow-sm ${
                      language === "th" ? "font-light" : "font-medium"
                    }`}
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{language === "th" ? "ลองใหม่" : "Retry"}</span>
                  </button>
                </div>
              </div>
            )}

            {cameraError && !errorMessage && (
              <div
                role="alert"
                className="flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm text-red-800 liquid-glass rounded-xl"
              >
                <AlertCircle
                  className="w-4 h-4 shrink-0 text-red-600"
                  aria-hidden="true"
                />
                <span>{cameraError}</span>
              </div>
            )}

            {micWarning && !errorMessage && (
              <div
                role="status"
                className="flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm text-amber-900 liquid-glass rounded-xl"
              >
                <MicOff
                  className="w-4 h-4 shrink-0 text-amber-700"
                  aria-hidden="true"
                />
                <span>{micWarning}</span>
              </div>
            )}

            {attachedNotice && (
              <div
                role="status"
                className="px-4 py-2 text-xs font-medium text-blue-900 liquid-glass rounded-xl text-center"
              >
                {attachedNotice}
              </div>
            )}

            {spotifyNotice && (
              <div
                role="status"
                className="px-4 py-2 text-xs font-medium text-emerald-900 liquid-glass rounded-xl text-center"
              >
                {spotifyNotice}
              </div>
            )}

            {calendarNotice && (
              <div
                role="status"
                className="px-4 py-2 text-xs font-medium text-blue-900 liquid-glass rounded-xl text-center"
              >
                {calendarNotice}
              </div>
            )}

            {commandNotice && (
              <div
                role="status"
                className="px-4 py-2 text-xs font-medium text-zinc-900 liquid-glass rounded-xl text-center"
              >
                {commandNotice}
              </div>
            )}
          </div>
        )}

        {/* Extras Drawer: Liquid Glass Animated Panel */}
        <AnimatePresence>
          {showExtras && (
            <motion.div
              key="nolan-extras-drawer"
              initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: prefersReducedMotion ? 0 : 12, scale: 0.96 }}
              transition={{ duration: prefersReducedMotion ? 0.08 : 0.24, ease: [0.16, 1, 0.3, 1] }}
              className="w-full liquid-glass rounded-[28px] p-4 space-y-3 pointer-events-auto"
            >
              {/* Voice Engine Switcher */}
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-2xl liquid-glass-card">
                <div className="flex items-center gap-2 min-w-0">
                  <Cpu className="w-4 h-4 text-zinc-600 shrink-0" aria-hidden="true" />
                  <p className={`text-xs text-zinc-900 truncate ${language === "th" ? "font-light" : "font-semibold"}`}>
                    Nolan
                  </p>
                </div>
                <LiquidSegmentedControl
                  layoutId="extras-engine-pill"
                  ariaLabel="Voice engine mode"
                  size="sm"
                  value={selectedEngine}
                  isThai={language === "th"}
                  onChange={handleSwitchEngine}
                  options={[
                    { value: "gemini-live", label: "Live" },
                    { value: "gemma-open", label: "Local" },
                  ]}
                />
              </div>

              {/* Spotify Quick Card */}
              <div className="flex items-center justify-between gap-3 p-2.5 rounded-2xl liquid-glass-card">
                <div className="flex items-center gap-2.5 min-w-0">
                  <SpotifyLiquidGlassIcon size="sm" />
                  <p className="text-xs font-semibold text-zinc-900 truncate">
                    {spotifyAuth.connected
                      ? spotifyAuth.displayName || "Spotify"
                      : "Spotify"}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setOpenModalApp("spotify");
                    setShowExtras(false);
                  }}
                  aria-label={
                    spotifyAuth.connected
                      ? language === "th"
                        ? "เปิดแอป Spotify"
                        : "Open Spotify"
                      : language === "th"
                        ? "เชื่อมต่อ Spotify"
                        : "Connect Spotify"
                  }
                  title={
                    spotifyAuth.connected
                      ? language === "th"
                        ? "เปิดแอป Spotify"
                        : "Open Spotify"
                      : language === "th"
                        ? "เชื่อมต่อ Spotify"
                        : "Connect Spotify"
                  }
                  className="w-10 h-10 rounded-full inline-flex items-center justify-center liquid-glass-button text-zinc-800 hover:text-emerald-700 shrink-0 cursor-pointer transition-colors"
                >
                  {spotifyAuth.connected ? (
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <LogIn className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              {/* Sample Prompts */}
              {isLive && samplePrompts.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {samplePrompts.map((promptText) => (
                    <button
                      key={promptText}
                      type="button"
                      onClick={() => sendTextMessage(promptText)}
                      className={`text-xs text-zinc-700 liquid-glass-button hover:bg-white/90 px-3 py-1.5 rounded-full transition-colors cursor-pointer text-left ${
                        language === "th" ? "font-light" : ""
                      }`}
                    >
                      {promptText}
                    </button>
                  ))}
                </div>
              )}

              {/* Input Form */}
              <form onSubmit={handleSendText} className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleImageUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={!isLive}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label={
                    language === "th"
                      ? "ส่งรูปภาพให้โนแลนดู"
                      : "Send image for Nolan to see"
                  }
                  title={
                    language === "th"
                      ? "ส่งรูปภาพให้โนแลนดู"
                      : "Send image for Nolan to see"
                  }
                  className="w-10 h-10 rounded-full inline-flex items-center justify-center text-zinc-800 liquid-glass-button hover:bg-white/90 disabled:opacity-40 disabled:pointer-events-none transition-colors shrink-0 cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" aria-hidden="true" />
                </button>

                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={!isLive}
                  placeholder={
                    isLive
                      ? language === "th"
                        ? "พิมพ์ข้อความ..."
                        : "Message..."
                      : "..."
                  }
                  className="flex-1 min-w-0 px-3.5 py-2 min-h-[40px] text-sm liquid-glass-input rounded-full text-zinc-900 placeholder:text-zinc-500 focus:bg-white focus:outline-none focus:border-blue-500 disabled:opacity-50"
                />
                <button
                  type="submit"
                  disabled={!isLive || !draft.trim()}
                  aria-label={language === "th" ? "ส่ง" : "Send"}
                  title={language === "th" ? "ส่ง" : "Send"}
                  className="w-10 h-10 rounded-full inline-flex items-center justify-center bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:pointer-events-none transition-colors shrink-0 cursor-pointer shadow-sm"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                </button>
              </form>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Liquid Glass Bottom AI Dock (Always Present) */}
        <div className="pointer-events-auto">
          <VoiceControlDock
            language={language}
            status={status}
            isMuted={isMuted}
            isCameraOn={isCameraOn}
            hasMic={hasMic}
            showExtras={showExtras}
            inputAnalyserRef={inputAnalyserRef}
            outputAnalyserRef={outputAnalyserRef}
            onStartSession={() => void startSession(language, selectedEngine, autoGreeting)}
            onEndSession={stopSession}
            onToggleMute={toggleMute}
            onToggleCamera={toggleCamera}
            onToggleExtras={() => setShowExtras((prev) => !prev)}
          />
        </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Home Background & Templates Studio */}
      <AnimatePresence>
        {showHomeCustomize && (
          <HomeCustomizeModal
            key="home-customize-modal"
            language={language}
            templates={homeTemplates}
            activeTemplateId={activeHomeTemplateId}
            hapticEnabled={hapticEnabled}
            onSelectTemplate={selectHomeTemplate}
            onAddTemplate={addHomeTemplate}
            onUpdateTemplate={updateHomeTemplate}
            onDeleteTemplate={deleteHomeTemplate}
            onClose={() => setShowHomeCustomize(false)}
          />
        )}
      </AnimatePresence>

      {/* Apple-Style Lock Screen & Customize Wallpaper Studio (initial={false} prevents initial Home flash) */}
      <AnimatePresence initial={false}>
        {isLocked && (
          <motion.div
            key="nolan-lock-screen"
            initial={{ opacity: 0.95, y: prefersReducedMotion ? 0 : "-100%" }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: prefersReducedMotion ? 0 : "-100%" }}
            transition={{
              type: "spring",
              stiffness: 340,
              damping: 34,
              mass: 0.8,
            }}
            className="fixed inset-0 z-[80] bg-black gpu-layer"
          >
            <LockScreenOverlay
              language={language}
              wallpapers={wallpapers}
              activeWallpaper={activeWallpaper}
              onSelectWallpaper={selectWallpaper}
              onUpdateWallpaper={updateWallpaper}
              onAddWallpaper={addWallpaper}
              onDeleteWallpaper={deleteWallpaper}
              onUnlock={() => setIsLocked(false)}
              status={status}
              isMuted={isMuted}
              subtitleText={subtitleText}
              spotifyPlayback={spotifyPlayback}
              spotifyNotice={spotifyNotice}
              calendarEvents={calendarEvents}
              calendarNotice={calendarNotice}
              clockRegion={clock.regionConfig}
              currentDate={clock.currentDate}
              worldClocks={clock.worldClocks}
              clockAlarms={clock.alarms}
              clockTimer={clock.timer}
              clockTimerRemainingMs={clock.effectiveTimerRemainingMs}
              hapticEnabled={hapticEnabled}
              selectedEngine={selectedEngine}
              onStartNolan={() => void startSession(language, selectedEngine, autoGreeting)}
              onStopNolan={stopSession}
              onToggleSpotifyPlay={() => void toggleSpotifyPlay()}
              onToggleSpotifyShuffle={() => void toggleSpotifyShuffle()}
              onNextSpotifyTrack={() => void nextSpotifyTrack()}
              onTestCalendarAlert={(ev) => void testVoiceReminder(ev)}
              onPauseOrResumeTimer={clock.pauseOrResumeTimer}
              onStartQuickTimer={clock.startTimer}
              onToggleHaptic={handleToggleHaptic}
              onChangeLanguage={handleSelectLanguageAndTalk}
              onChangeEngine={handleSwitchEngine}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active Alarm / Timer Ringing Alert Banner */}
      <AnimatePresence>
        {clock.activeAlert && (
          <motion.div
            key={clock.activeAlert.id}
            role="alertdialog"
            aria-label={clock.activeAlert.title}
            initial={{ opacity: 0, y: -24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.96 }}
            transition={{ duration: 0.22 }}
            className="fixed top-[max(1rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[95] w-[calc(100%-2rem)] max-w-md rounded-3xl bg-[#1C1C1E]/95 backdrop-blur-2xl border border-white/15 p-4 text-white shadow-2xl flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[#FF9F0A] text-black flex items-center justify-center shrink-0">
                <AlarmClock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">
                  {clock.activeAlert.title}
                </p>
                <p className="text-xs text-white/65 tabular-nums truncate">
                  {clock.activeAlert.subtitle}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {clock.activeAlert.canSnooze && (
                <button
                  type="button"
                  onClick={clock.snoozeActiveAlert}
                  className="h-9 px-3.5 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-xs font-medium text-[#FF9F0A] cursor-pointer"
                >
                  {language === "th" ? "เลื่อน" : "Snooze"}
                </button>
              )}
              <button
                type="button"
                onClick={clock.dismissActiveAlert}
                className="h-9 px-4 rounded-full bg-[#FF453A] hover:bg-[#FF6961] text-xs font-semibold text-white cursor-pointer"
              >
                {language === "th" ? "หยุด" : "Stop"}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Single Persistent Background Spotify Embed Player (Never unmounts when switching apps) */}
      {persistentEmbedSrc && (
        <div
          ref={embedHostRef}
          className="fixed overflow-hidden rounded-2xl"
          style={{
            bottom: "4px",
            right: "4px",
            width: "300px",
            height: "80px",
            opacity: 0.001,
            pointerEvents: "none",
            zIndex: -1,
          }}
        >
          <iframe
            key={persistentEmbedSrc}
            src={persistentEmbedSrc}
            title={spotifyPlayback?.track?.name || "Spotify Player"}
            width="100%"
            height="80"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="eager"
            className="w-full h-[80px] border-0 rounded-2xl bg-black"
          />
        </div>
      )}
    </div>
    </MotionConfig>
  );
}
