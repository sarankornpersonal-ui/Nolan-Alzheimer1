import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlarmClock,
  Bell,
  Check,
  ChevronRight,
  Globe,
  Minus,
  Pause,
  Play,
  Plus,
  Search,
  Timer as TimerIcon,
  Watch,
  X,
} from "lucide-react";
import type {
  ClockAlarmItem,
  ClockAlarmSound,
  ClockRegionConfig,
  ClockStopwatchState,
  ClockTabId,
  ClockTimerState,
  SpokenLanguage,
  WorldClockCity,
} from "../types/assistant";
import {
  GLOBAL_CITY_CATALOG,
  formatStopwatchMs,
  formatTimerRemaining,
  getRelativeTimezoneSummary,
  getZonedTimeParts,
  playClockTone,
  type GlobalCityOption,
} from "../hooks/useClock";
import { IosFullScreenApp } from "./IosFullScreenApp";

interface ClockAppPopupProps {
  language: SpokenLanguage;
  hapticEnabled: boolean;
  onToggleHaptic: (enabled: boolean) => void;
  regionConfig: ClockRegionConfig;
  currentDate: Date;
  worldClocks: WorldClockCity[];
  alarms: ClockAlarmItem[];
  stopwatch: ClockStopwatchState;
  currentStopwatchMs: number;
  timer: ClockTimerState;
  effectiveTimerRemainingMs: number;
  initialTab?: ClockTabId;
  requestedTab?: { tab: ClockTabId; seq: number } | null;
  onAddWorldClock: (city: GlobalCityOption) => void;
  onRemoveWorldClock: (id: string) => void;
  onAddAlarm: (alarm: Omit<ClockAlarmItem, "id" | "enabled">) => void;
  onUpdateAlarm: (id: string, patch: Partial<ClockAlarmItem>) => void;
  onToggleAlarm: (id: string) => void;
  onDeleteAlarm: (id: string) => void;
  onToggleStopwatch: () => void;
  onLapOrResetStopwatch: () => void;
  onSetTimerPickerDuration: (h: number, m: number, s: number) => void;
  onStartTimer: (h?: number, m?: number, s?: number) => void;
  onPauseOrResumeTimer: () => void;
  onCancelTimer: () => void;
  onSetTimerSound: (sound: ClockAlarmSound) => void;
  onClose: () => void;
}

const ALARM_SOUNDS: ClockAlarmSound[] = ["Bark", "Radar", "Chimes", "Beacon", "Silk"];
const SNOOZE_DURATIONS = [1, 5, 9, 10, 15];
const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"] as const;
const DAY_NAMES_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const ALPHABET_INDEX = "ABCDEFGHIJKLMNOPQRSTUVWXYZ#".split("");

function formatRepeatSummary(repeatDays: number[], isThai: boolean): string {
  if (repeatDays.length === 0) return isThai ? "ไม่ทำซ้ำ" : "Never";
  if (repeatDays.length === 7) return isThai ? "ทุกวัน" : "Every day";
  const sorted = [...repeatDays].sort((a, b) => a - b);
  if (sorted.join(",") === "1,2,3,4,5") return isThai ? "วันธรรมดา" : "Weekdays";
  if (sorted.join(",") === "0,6") return isThai ? "สุดสัปดาห์" : "Weekends";
  return sorted.map((d) => DAY_NAMES_SHORT[d]).join(", ");
}

function WheelNumberColumn({
  values,
  selected,
  suffix,
  padTwo = false,
  onSelect,
}: {
  values: number[];
  selected: number;
  suffix?: string;
  padTwo?: boolean;
  onSelect: (val: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const itemHeight = 40;
  const scrollTimerRef = useRef<number | null>(null);
  const isProgrammaticRef = useRef(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const idx = values.indexOf(selected);
    if (idx < 0) return;
    const targetTop = idx * itemHeight;
    if (Math.abs(el.scrollTop - targetTop) > 4) {
      isProgrammaticRef.current = true;
      el.scrollTo({ top: targetTop, behavior: "smooth" });
      window.setTimeout(() => {
        isProgrammaticRef.current = false;
      }, 240);
    }
  }, [selected, values]);

  const handleScroll = () => {
    if (isProgrammaticRef.current) return;
    const el = containerRef.current;
    if (!el) return;
    if (scrollTimerRef.current !== null) {
      window.clearTimeout(scrollTimerRef.current);
    }
    scrollTimerRef.current = window.setTimeout(() => {
      const idx = Math.round(el.scrollTop / itemHeight);
      const clamped = Math.max(0, Math.min(values.length - 1, idx));
      const val = values[clamped];
      if (val !== undefined && val !== selected) {
        onSelect(val);
      }
    }, 90);
  };

  return (
    <div className="relative h-[200px] flex-1 min-w-0 overflow-hidden select-none">
      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="h-full overflow-y-auto snap-y snap-mandatory no-scrollbar py-[80px]"
        style={{ scrollbarWidth: "none" }}
      >
        {values.map((val) => {
          const isCurrent = val === selected;
          const dist = Math.abs(val - selected);
          return (
            <button
              key={val}
              type="button"
              onClick={() => onSelect(val)}
              className={`w-full h-[40px] snap-center flex items-center justify-center gap-1 tabular-nums transition-all cursor-pointer ${
                isCurrent
                  ? "text-[23px] sm:text-[26px] font-medium text-white"
                  : dist === 1
                    ? "text-[19px] text-white/45 hover:text-white/75"
                    : "text-[16px] text-white/20 hover:text-white/50"
              }`}
            >
              <span>{padTwo ? String(val).padStart(2, "0") : val}</span>
              {suffix && isCurrent && (
                <span className="text-[16px] sm:text-[18px] font-medium text-white/95">
                  {suffix}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ClockAppPopup({
  language,
  hapticEnabled,
  onToggleHaptic,
  regionConfig,
  currentDate,
  worldClocks,
  alarms,
  stopwatch,
  currentStopwatchMs,
  timer,
  effectiveTimerRemainingMs,
  initialTab = "world",
  requestedTab = null,
  onAddWorldClock,
  onRemoveWorldClock,
  onAddAlarm,
  onUpdateAlarm,
  onToggleAlarm,
  onDeleteAlarm,
  onToggleStopwatch,
  onLapOrResetStopwatch,
  onSetTimerPickerDuration,
  onStartTimer,
  onPauseOrResumeTimer,
  onCancelTimer,
  onSetTimerSound,
  onClose,
}: ClockAppPopupProps) {
  const prefersReducedMotion = useReducedMotion();
  const isThai = language === "th";

  const [activeTab, setActiveTab] = useState<ClockTabId>(requestedTab?.tab ?? initialTab);
  const [isEditingWorld, setIsEditingWorld] = useState(false);
  const [isEditingAlarms, setIsEditingAlarms] = useState(false);
  const [showCityModal, setShowCityModal] = useState(false);
  const [cityQuery, setCityQuery] = useState("");

  // Alarm Add/Edit Sheet State
  const [showAlarmModal, setShowAlarmModal] = useState(false);
  const [editingAlarmId, setEditingAlarmId] = useState<string | null>(null);
  const [draftHour, setDraftHour] = useState(7);
  const [draftMinute, setDraftMinute] = useState(0);
  const [draftRepeat, setDraftRepeat] = useState<number[]>([]);
  const [draftLabel, setDraftLabel] = useState("Alarm");
  const [draftSound, setDraftSound] = useState<ClockAlarmSound>("Bark");
  const [draftSnooze, setDraftSnooze] = useState(true);
  const [draftSnoozeMin, setDraftSnoozeMin] = useState(9);

  // Timer Sound Picker Modal inside Timers tab
  const [showTimerSoundSheet, setShowTimerSoundSheet] = useState(false);

  useEffect(() => {
    if (!requestedTab) return;
    setActiveTab(requestedTab.tab);
    setShowCityModal(false);
    setShowAlarmModal(false);
    setShowTimerSoundSheet(false);
  }, [requestedTab?.seq, requestedTab?.tab]);

  const citySectionRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const hours24 = useMemo(() => Array.from({ length: 24 }, (_, i) => i), []);
  const minutes60 = useMemo(() => Array.from({ length: 60 }, (_, i) => i), []);

  const openAddAlarmModal = (existing?: ClockAlarmItem) => {
    if (existing) {
      setEditingAlarmId(existing.id);
      setDraftHour(existing.hour);
      setDraftMinute(existing.minute);
      setDraftRepeat([...existing.repeatDays]);
      setDraftLabel(existing.label || "Alarm");
      setDraftSound(existing.sound);
      setDraftSnooze(existing.snooze);
      setDraftSnoozeMin(existing.snoozeDurationMin);
    } else {
      const zoned = getZonedTimeParts(currentDate, regionConfig.timeZone);
      setEditingAlarmId(null);
      setDraftHour(zoned.hour);
      setDraftMinute((zoned.minute + 1) % 60);
      setDraftRepeat([]);
      setDraftLabel("Alarm");
      setDraftSound("Bark");
      setDraftSnooze(true);
      setDraftSnoozeMin(9);
    }
    setShowAlarmModal(true);
  };

  const handleSaveAlarm = () => {
    const payload = {
      hour: draftHour,
      minute: draftMinute,
      label: draftLabel.trim() || "Alarm",
      repeatDays: [...draftRepeat].sort((a, b) => a - b),
      sound: draftSound,
      snooze: draftSnooze,
      snoozeDurationMin: draftSnoozeMin,
    };
    if (editingAlarmId) {
      onUpdateAlarm(editingAlarmId, { ...payload, enabled: true });
    } else {
      onAddAlarm(payload);
    }
    setShowAlarmModal(false);
  };

  const toggleRepeatDay = (dayIdx: number) => {
    setDraftRepeat((prev) =>
      prev.includes(dayIdx) ? prev.filter((d) => d !== dayIdx) : [...prev, dayIdx]
    );
  };

  // Filtered & A-Z grouped cities for Choose a City
  const groupedCities = useMemo(() => {
    const q = cityQuery.trim().toLowerCase();
    const list = q
      ? GLOBAL_CITY_CATALOG.filter(
          (c) =>
            c.city.toLowerCase().includes(q) ||
            c.country.toLowerCase().includes(q) ||
            c.timeZone.toLowerCase().includes(q)
        )
      : GLOBAL_CITY_CATALOG;

    const map = new Map<string, GlobalCityOption[]>();
    for (const item of list) {
      const first = item.city.charAt(0).toUpperCase();
      const letter = /[A-Z]/.test(first) ? first : "#";
      const arr = map.get(letter) || [];
      arr.push(item);
      map.set(letter, arr);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [cityQuery]);

  // Lap fastest/slowest calculation
  const { fastestLap, slowestLap } = useMemo(() => {
    if (stopwatch.laps.length < 2) {
      return { fastestLap: null as number | null, slowestLap: null as number | null };
    }
    let min = Infinity;
    let max = -Infinity;
    let minNum: number | null = null;
    let maxNum: number | null = null;
    for (const lap of stopwatch.laps) {
      if (lap.lapMs < min) {
        min = lap.lapMs;
        minNum = lap.lapNumber;
      }
      if (lap.lapMs > max) {
        max = lap.lapMs;
        maxNum = lap.lapNumber;
      }
    }
    return { fastestLap: minNum, slowestLap: maxNum };
  }, [stopwatch.laps]);

  const isTimerCountingOrPaused =
    timer.isRunning ||
    (timer.remainingMs > 0 && timer.remainingMs < timer.totalDurationMs);

  const timerProgressRatio =
    timer.totalDurationMs > 0
      ? Math.max(0, Math.min(1, effectiveTimerRemainingMs / timer.totalDurationMs))
      : 0;

  // Aligned Top Header Actions
  const headerLeft = (
    <span className="text-xs font-medium text-white/60 truncate px-1">
      {regionConfig.cityLabel}
    </span>
  );

  const headerRight = (
    <div className="flex items-center gap-2">
      {activeTab === "world" && (
        <>
          {worldClocks.length > 0 && (
            <button
              type="button"
              onClick={() => setIsEditingWorld((v) => !v)}
              className="h-10 px-4 rounded-full bg-white/14 hover:bg-white/22 text-sm font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              {isEditingWorld ? (isThai ? "เสร็จสิ้น" : "Done") : isThai ? "แก้ไข" : "Edit"}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setCityQuery("");
              setShowCityModal(true);
            }}
            aria-label={isThai ? "เพิ่มเมือง" : "Add city"}
            className="w-10 h-10 rounded-full bg-white/14 hover:bg-white/24 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <Plus className="w-5 h-5" />
          </button>
        </>
      )}

      {activeTab === "alarms" && (
        <>
          {alarms.length > 0 && (
            <button
              type="button"
              onClick={() => setIsEditingAlarms((v) => !v)}
              className="h-10 px-4 rounded-full bg-white/14 hover:bg-white/22 text-sm font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              {isEditingAlarms ? (isThai ? "เสร็จสิ้น" : "Done") : isThai ? "แก้ไข" : "Edit"}
            </button>
          )}
          <button
            type="button"
            onClick={() => openAddAlarmModal()}
            aria-label={isThai ? "เพิ่มนาฬิกาปลุก" : "Add alarm"}
            className="w-10 h-10 rounded-full bg-white/14 hover:bg-white/24 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <Plus className="w-5 h-5" />
          </button>
        </>
      )}
    </div>
  );

  return (
    <IosFullScreenApp
      title={isThai ? "นาฬิกา" : "Clock"}
      language={language}
      icon={<Watch className="w-5 h-5 text-[#FF9F0A]" />}
      onClose={onClose}
      variant="spotify-dark"
      hapticEnabled={hapticEnabled}
      onToggleHaptic={onToggleHaptic}
      headerLeft={headerLeft}
      headerRight={headerRight}
    >
      <div className="relative min-h-[calc(100dvh-160px)] pb-24 flex flex-col">
        <AnimatePresence mode="wait">
          {/* ================= 1. WORLD CLOCK TAB ================= */}
          {activeTab === "world" && (
            <motion.div
              key="clock-tab-world"
              initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -6 }}
              transition={{ duration: 0.18 }}
              className="flex-1 flex flex-col"
            >
              <h1 className="text-[34px] sm:text-[38px] font-bold tracking-tight text-white pb-3 border-b border-white/15">
                World Clock
              </h1>

              {worldClocks.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-20 text-center space-y-4">
                  <Globe className="w-10 h-10 text-white/30" />
                  <p className="text-base text-white/60">
                    {isThai ? "ยังไม่มีเมืองในรายการ" : "No World Clocks"}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCityQuery("");
                      setShowCityModal(true);
                    }}
                    className="h-10 px-5 rounded-full bg-[#FF9F0A] text-black text-sm font-semibold cursor-pointer active:scale-95 transition-transform"
                  >
                    {isThai ? "เพิ่มเมือง" : "Add City"}
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-white/15">
                  {worldClocks.map((item) => {
                    const parts = getZonedTimeParts(currentDate, item.timeZone);
                    const offsetText = getRelativeTimezoneSummary(
                      currentDate,
                      item.timeZone,
                      regionConfig.timeZone
                    );
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 py-4 sm:py-5"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {isEditingWorld && (
                            <button
                              type="button"
                              onClick={() => onRemoveWorldClock(item.id)}
                              aria-label={`Remove ${item.city}`}
                              className="w-7 h-7 rounded-full bg-[#FF453A] text-white flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <Minus className="w-4 h-4 stroke-[2.8]" />
                            </button>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm text-white/55 font-normal">
                              {offsetText}
                            </p>
                            <p className="text-[24px] sm:text-[28px] font-normal text-white leading-tight truncate">
                              {item.city}
                            </p>
                          </div>
                        </div>

                        <span className="text-[44px] sm:text-[54px] font-light text-white tabular-nums leading-none tracking-tight shrink-0">
                          {parts.hhmm}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}

          {/* ================= 2. ALARMS TAB (Starts Empty Until User Adds) ================= */}
          {activeTab === "alarms" && (
            <motion.div
              key="clock-tab-alarms"
              initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -6 }}
              transition={{ duration: 0.18 }}
              className="flex-1 flex flex-col"
            >
              <h1 className="text-[34px] sm:text-[38px] font-bold tracking-tight text-white pb-3 border-b border-white/15">
                Alarms
              </h1>

              {alarms.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center py-20 text-center space-y-4">
                  <AlarmClock className="w-11 h-11 text-white/28 stroke-[1.5]" />
                  <div className="space-y-1">
                    <p className="text-lg font-medium text-white/75">
                      {isThai ? "ยังไม่มีนาฬิกาปลุก" : "No Alarms"}
                    </p>
                    <p className="text-sm text-white/45">
                      {isThai
                        ? "แตะ + ด้านบนขวาเพื่อตั้งเวลาปลุกของคุณ"
                        : "Tap + to create a custom alarm"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openAddAlarmModal()}
                    className="h-11 px-6 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-black text-sm font-semibold inline-flex items-center gap-2 transition-transform active:scale-95 cursor-pointer"
                  >
                    <Plus className="w-4 h-4 stroke-[2.5]" />
                    <span>{isThai ? "ตั้งเวลาปลุก" : "Add Alarm"}</span>
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-white/15">
                  {alarms.map((alarm) => {
                    const timeText = `${String(alarm.hour).padStart(2, "0")}:${String(
                      alarm.minute
                    ).padStart(2, "0")}`;
                    const repeatStr =
                      alarm.repeatDays.length > 0
                        ? ` · ${formatRepeatSummary(alarm.repeatDays, isThai)}`
                        : "";
                    return (
                      <div
                        key={alarm.id}
                        onClick={() => openAddAlarmModal(alarm)}
                        className="flex items-center justify-between gap-3 py-4 cursor-pointer hover:bg-white/[0.02] transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {isEditingAlarms && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDeleteAlarm(alarm.id);
                              }}
                              aria-label={`Delete alarm ${timeText}`}
                              className="w-7 h-7 rounded-full bg-[#FF453A] text-white flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <Minus className="w-4 h-4 stroke-[2.8]" />
                            </button>
                          )}
                          <div className="min-w-0">
                            <p
                              className={`text-[44px] sm:text-[52px] font-light tabular-nums leading-none tracking-tight ${
                                alarm.enabled ? "text-white" : "text-white/40"
                              }`}
                            >
                              {timeText}
                            </p>
                            <p
                              className={`text-sm mt-1 truncate ${
                                alarm.enabled ? "text-white/75" : "text-white/35"
                              }`}
                            >
                              {alarm.label || "Alarm"}
                              {repeatStr}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          role="switch"
                          aria-checked={alarm.enabled}
                          aria-label={`Toggle alarm ${timeText}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleAlarm(alarm.id);
                          }}
                          className={`relative inline-flex h-[32px] w-[54px] shrink-0 cursor-pointer rounded-full transition-colors duration-200 ${
                            alarm.enabled ? "bg-[#34C759]" : "bg-[#39393D]"
                          }`}
                        >
                          <motion.span
                            animate={{ x: alarm.enabled ? 24 : 2 }}
                            transition={{ type: "spring", stiffness: 500, damping: 32 }}
                            className="pointer-events-none mt-[2px] inline-block h-[28px] w-[28px] rounded-full bg-white shadow"
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}

          {/* ================= 3. STOPWATCH TAB ================= */}
          {activeTab === "stopwatch" && (
            <motion.div
              key="clock-tab-stopwatch"
              initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -6 }}
              transition={{ duration: 0.18 }}
              className="flex-1 flex flex-col"
            >
              <h1 className="text-[34px] sm:text-[38px] font-bold tracking-tight text-white pb-2">
                Stopwatch
              </h1>

              <div className="py-10 sm:py-14 flex items-center justify-center">
                <span className="text-[64px] sm:text-[84px] font-extralight text-white tabular-nums tracking-tight leading-none">
                  {formatStopwatchMs(currentStopwatchMs)}
                </span>
              </div>

              <div className="flex items-center justify-between max-w-sm w-full mx-auto pb-8 px-2">
                <button
                  type="button"
                  disabled={!stopwatch.isRunning && currentStopwatchMs === 0}
                  onClick={onLapOrResetStopwatch}
                  className="w-20 h-20 rounded-full p-1 border-2 border-[#2C2C2E] disabled:opacity-40 cursor-pointer disabled:cursor-default transition-transform active:scale-95"
                >
                  <span className="w-full h-full rounded-full bg-[#2C2C2E] text-white text-sm font-medium flex items-center justify-center">
                    {stopwatch.isRunning
                      ? isThai
                        ? "รอบ"
                        : "Lap"
                      : isThai
                        ? "รีเซ็ต"
                        : "Reset"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onToggleStopwatch}
                  className={`w-20 h-20 rounded-full p-1 border-2 cursor-pointer transition-transform active:scale-95 ${
                    stopwatch.isRunning ? "border-[#3B1717]" : "border-[#12381D]"
                  }`}
                >
                  <span
                    className={`w-full h-full rounded-full text-sm font-medium flex items-center justify-center ${
                      stopwatch.isRunning
                        ? "bg-[#3B1717] text-[#FF453A]"
                        : "bg-[#12381D] text-[#34C759]"
                    }`}
                  >
                    {stopwatch.isRunning
                      ? isThai
                        ? "หยุด"
                        : "Stop"
                      : isThai
                        ? "เริ่ม"
                        : "Start"}
                  </span>
                </button>
              </div>

              {stopwatch.laps.length > 0 && (
                <div className="border-t border-white/15 divide-y divide-white/10">
                  {stopwatch.laps.map((lap) => {
                    const isFastest = lap.lapNumber === fastestLap;
                    const isSlowest = lap.lapNumber === slowestLap;
                    const tone = isFastest
                      ? "text-[#34C759]"
                      : isSlowest
                        ? "text-[#FF453A]"
                        : "text-white";
                    return (
                      <div
                        key={lap.lapNumber}
                        className={`flex items-center justify-between py-3 text-base tabular-nums ${tone}`}
                      >
                        <span>
                          {isThai ? `รอบ ${lap.lapNumber}` : `Lap ${lap.lapNumber}`}
                        </span>
                        <span>{formatStopwatchMs(lap.lapMs)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}

          {/* ================= 4. TIMERS TAB (Matches S__18219018_0_8d6afd5f.jpg) ================= */}
          {activeTab === "timers" && (
            <motion.div
              key="clock-tab-timers"
              initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: prefersReducedMotion ? 0 : -6 }}
              transition={{ duration: 0.18 }}
              className="flex-1 flex flex-col"
            >
              <h1 className="text-[34px] sm:text-[38px] font-bold tracking-tight text-white pb-2">
                Timers
              </h1>

              {!isTimerCountingOrPaused ? (
                <div className="space-y-6 pt-4">
                  {/* 3-Column Scroll Wheel (hours / min / sec) */}
                  <div className="relative rounded-3xl py-2 px-2">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-2 top-1/2 -translate-y-1/2 h-[44px] rounded-full bg-[#1C1C1E] border border-white/[0.06]"
                    />
                    <div className="relative z-10 flex items-center justify-center gap-1 max-w-md mx-auto">
                      <WheelNumberColumn
                        values={hours24}
                        selected={timer.hours}
                        suffix="hours"
                        onSelect={(h) =>
                          onSetTimerPickerDuration(h, timer.minutes, timer.seconds)
                        }
                      />
                      <WheelNumberColumn
                        values={minutes60}
                        selected={timer.minutes}
                        suffix="min"
                        onSelect={(m) =>
                          onSetTimerPickerDuration(timer.hours, m, timer.seconds)
                        }
                      />
                      <WheelNumberColumn
                        values={minutes60}
                        selected={timer.seconds}
                        suffix="sec"
                        onSelect={(s) =>
                          onSetTimerPickerDuration(timer.hours, timer.minutes, s)
                        }
                      />
                    </div>
                  </div>

                  {/* Quick Preset Times */}
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {[
                      { label: "1m", h: 0, m: 1, s: 0 },
                      { label: "5m", h: 0, m: 5, s: 0 },
                      { label: "10m", h: 0, m: 10, s: 0 },
                      { label: "15m", h: 0, m: 15, s: 0 },
                      { label: "30m", h: 0, m: 30, s: 0 },
                      { label: "1h", h: 1, m: 0, s: 0 },
                    ].map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => onSetTimerPickerDuration(p.h, p.m, p.s)}
                        className="h-9 px-3.5 rounded-full bg-[#1C1C1E] hover:bg-[#2C2C2E] text-xs font-medium text-white/85 tabular-nums cursor-pointer transition-colors"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  {/* Controls */}
                  <div className="flex items-center justify-between max-w-sm w-full mx-auto pt-2 px-2">
                    <button
                      type="button"
                      disabled
                      className="w-20 h-20 rounded-full p-1 border-2 border-[#2C2C2E] opacity-40"
                    >
                      <span className="w-full h-full rounded-full bg-[#2C2C2E] text-white/70 text-sm font-medium flex items-center justify-center">
                        {isThai ? "ยกเลิก" : "Cancel"}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={timer.hours === 0 && timer.minutes === 0 && timer.seconds === 0}
                      onClick={() => onStartTimer()}
                      className="w-20 h-20 rounded-full p-1 border-2 border-[#12381D] disabled:opacity-40 cursor-pointer transition-transform active:scale-95"
                    >
                      <span className="w-full h-full rounded-full bg-[#12381D] text-[#34C759] text-sm font-medium flex items-center justify-center">
                        {isThai ? "เริ่ม" : "Start"}
                      </span>
                    </button>
                  </div>

                  {/* When Timer Ends card */}
                  <div className="max-w-md w-full mx-auto bg-[#1C1C1E] rounded-2xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowTimerSoundSheet((v) => !v)}
                      className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.03] cursor-pointer"
                    >
                      <span className="text-sm text-white">
                        {isThai ? "เมื่อหมดเวลา" : "When Timer Ends"}
                      </span>
                      <span className="text-sm text-white/55 flex items-center gap-1">
                        <span>{timer.sound}</span>
                        <ChevronRight className="w-4 h-4" />
                      </span>
                    </button>
                    {showTimerSoundSheet && (
                      <div className="border-t border-white/10 divide-y divide-white/10">
                        {ALARM_SOUNDS.map((snd) => (
                          <button
                            key={snd}
                            type="button"
                            onClick={() => {
                              onSetTimerSound(snd);
                              playClockTone(snd);
                              setShowTimerSoundSheet(false);
                            }}
                            className="w-full flex items-center justify-between px-4 py-3 text-sm text-white hover:bg-white/[0.04] cursor-pointer"
                          >
                            <span>{snd}</span>
                            {timer.sound === snd && (
                              <Check className="w-4 h-4 text-[#FF9F0A]" />
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* Active / Paused Countdown Ring */
                <div className="flex-1 flex flex-col items-center justify-center gap-8 py-6">
                  <div className="relative w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center">
                    <svg viewBox="0 0 220 220" className="w-full h-full -rotate-90">
                      <circle
                        cx="110"
                        cy="110"
                        r="98"
                        fill="none"
                        stroke="rgba(255,255,255,0.12)"
                        strokeWidth="6"
                      />
                      <circle
                        cx="110"
                        cy="110"
                        r="98"
                        fill="none"
                        stroke="#FF9F0A"
                        strokeWidth="6"
                        strokeLinecap="round"
                        strokeDasharray={2 * Math.PI * 98}
                        strokeDashoffset={2 * Math.PI * 98 * (1 - timerProgressRatio)}
                        className="transition-[stroke-dashoffset] duration-200 ease-linear"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-[52px] sm:text-[60px] font-extralight text-white tabular-nums tracking-tight leading-none">
                        {formatTimerRemaining(effectiveTimerRemainingMs)}
                      </span>
                      <span className="mt-2 inline-flex items-center gap-1.5 text-xs text-white/55">
                        <Bell className="w-3.5 h-3.5 text-[#FF9F0A]" />
                        <span>{timer.sound}</span>
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between max-w-sm w-full px-2">
                    <button
                      type="button"
                      onClick={onCancelTimer}
                      className="w-20 h-20 rounded-full p-1 border-2 border-[#2C2C2E] cursor-pointer transition-transform active:scale-95"
                    >
                      <span className="w-full h-full rounded-full bg-[#2C2C2E] text-white text-sm font-medium flex items-center justify-center">
                        {isThai ? "ยกเลิก" : "Cancel"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={onPauseOrResumeTimer}
                      className={`w-20 h-20 rounded-full p-1 border-2 cursor-pointer transition-transform active:scale-95 ${
                        timer.isRunning ? "border-[#3B2608]" : "border-[#12381D]"
                      }`}
                    >
                      <span
                        className={`w-full h-full rounded-full text-sm font-medium flex items-center justify-center ${
                          timer.isRunning
                            ? "bg-[#3B2608] text-[#FF9F0A]"
                            : "bg-[#12381D] text-[#34C759]"
                        }`}
                      >
                        {timer.isRunning
                          ? isThai
                            ? "พัก"
                            : "Pause"
                          : isThai
                            ? "ทำต่อ"
                            : "Resume"}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* ================= FLOATING BOTTOM PILL TAB BAR (Matches S__18219015_0_3f6787de.jpg) ================= */}
        <div className="fixed bottom-9 sm:bottom-11 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-md pointer-events-auto">
          <nav
            aria-label="Clock Navigation"
            className="grid grid-cols-4 items-center p-1.5 rounded-full bg-[#1C1C1E]/90 backdrop-blur-2xl border border-white/12 shadow-[0_12px_36px_rgba(0,0,0,0.65)]"
          >
            {(
              [
                { id: "world", label: "World Clock", labelTh: "โลก", icon: Globe },
                { id: "alarms", label: "Alarms", labelTh: "ปลุก", icon: AlarmClock },
                { id: "stopwatch", label: "Stopwatch", labelTh: "จับเวลา", icon: Watch },
                { id: "timers", label: "Timers", labelTh: "นับถอยหลัง", icon: TimerIcon },
              ] as const
            ).map((tab) => {
              const IconComp = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative flex flex-col items-center justify-center py-1.5 px-2 rounded-full transition-colors cursor-pointer min-h-[46px] ${
                    selected
                      ? "bg-white/10 text-[#FF9F0A]"
                      : "text-white/75 hover:text-white"
                  }`}
                >
                  <IconComp className="w-5 h-5" />
                  <span className="text-[10px] font-medium mt-0.5 whitespace-nowrap">
                    {isThai ? tab.labelTh : tab.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* ================= MODAL: CHOOSE A CITY (Matches S__18219016_0_207af6b5.jpg) ================= */}
        <AnimatePresence>
          {showCityModal && (
            <motion.div
              key="choose-city-modal"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-50 bg-[#121214] text-white flex flex-col"
            >
              <div className="flex items-center justify-between px-4 sm:px-6 pt-4 pb-3 border-b border-white/10 shrink-0 max-w-3xl w-full mx-auto">
                <button
                  type="button"
                  onClick={() => setShowCityModal(false)}
                  aria-label="Close city picker"
                  className="w-10 h-10 rounded-full bg-white/12 hover:bg-white/22 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
                <h2 className="text-base font-semibold">Choose a City</h2>
                <div className="w-10" />
              </div>

              <div className="relative flex-1 overflow-y-auto px-4 sm:px-6 pb-24 max-w-3xl w-full mx-auto">
                {groupedCities.length === 0 ? (
                  <p className="text-center text-white/45 py-16 text-sm">
                    {isThai ? "ไม่พบเมืองที่ค้นหา" : "No matching cities"}
                  </p>
                ) : (
                  groupedCities.map(([letter, list]) => (
                    <div
                      key={letter}
                      ref={(el) => {
                        if (el) citySectionRefs.current.set(letter, el);
                        else citySectionRefs.current.delete(letter);
                      }}
                      className="pt-4"
                    >
                      <p className="text-sm font-semibold text-white/45 pb-1.5">
                        {letter}
                      </p>
                      <div className="divide-y divide-white/12">
                        {list.map((cityItem) => (
                          <button
                            key={cityItem.id}
                            type="button"
                            onClick={() => {
                              onAddWorldClock(cityItem);
                              setShowCityModal(false);
                            }}
                            className="w-full text-left py-3.5 pr-6 text-base text-white hover:text-[#FF9F0A] transition-colors cursor-pointer"
                          >
                            {cityItem.city}, {cityItem.country}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))
                )}

                {/* Right Alphabet Jump Index */}
                {!cityQuery.trim() && (
                  <div className="fixed right-1.5 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-[1px] py-2 select-none">
                    {ALPHABET_INDEX.map((char) => (
                      <button
                        key={char}
                        type="button"
                        onClick={() => {
                          const target = citySectionRefs.current.get(char);
                          target?.scrollIntoView({ behavior: "smooth", block: "start" });
                        }}
                        className="text-[10px] leading-[1.15] font-semibold text-[#FF9F0A] hover:text-white px-1 cursor-pointer"
                      >
                        {char}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Bottom Search Bar */}
              <div className="fixed inset-x-0 bottom-5 px-4 flex justify-center pointer-events-none">
                <div className="w-full max-w-md pointer-events-auto flex items-center gap-2.5 px-4 h-12 rounded-full bg-[#1F1F23]/92 backdrop-blur-2xl border border-white/15 shadow-2xl">
                  <Search className="w-4 h-4 text-white/55 shrink-0" />
                  <input
                    type="text"
                    value={cityQuery}
                    onChange={(e) => setCityQuery(e.target.value)}
                    placeholder={isThai ? "ค้นหาเมืองหรือ Time Zone..." : "Search"}
                    className="flex-1 bg-transparent text-sm text-white placeholder:text-white/45 focus:outline-none"
                  />
                  {cityQuery && (
                    <button
                      type="button"
                      onClick={() => setCityQuery("")}
                      aria-label="Clear search"
                      className="text-white/50 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ================= MODAL: ADD / EDIT ALARM (Matches S__18219017_0_f9adf30b.jpg) ================= */}
        <AnimatePresence>
          {showAlarmModal && (
            <motion.div
              key="add-alarm-modal"
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 28 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-50 bg-[#141416] text-white flex flex-col overflow-y-auto"
            >
              {/* Header */}
              <div className="flex items-center justify-between px-4 sm:px-6 pt-4 pb-3 max-w-xl w-full mx-auto shrink-0">
                <button
                  type="button"
                  onClick={() => setShowAlarmModal(false)}
                  aria-label="Cancel alarm"
                  className="w-10 h-10 rounded-full bg-[#2C2C2E] hover:bg-[#3A3A3C] text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
                <h2 className="text-base font-semibold">
                  {editingAlarmId ? "Edit Alarm" : "Add Alarm"}
                </h2>
                <button
                  type="button"
                  onClick={handleSaveAlarm}
                  aria-label="Save alarm"
                  className="w-10 h-10 rounded-full bg-[#FF9F0A] hover:bg-[#FFB340] text-white flex items-center justify-center shadow-lg cursor-pointer"
                >
                  <Check className="w-5 h-5 stroke-[2.6]" />
                </button>
              </div>

              <div className="max-w-xl w-full mx-auto px-4 sm:px-6 pb-12 space-y-5">
                {/* 2-Column Hour & Minute Wheel Picker */}
                <div className="relative py-2">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-[44px] rounded-full bg-[#242428] border border-white/[0.06]"
                  />
                  <div className="relative z-10 flex items-center justify-center max-w-[260px] mx-auto">
                    <WheelNumberColumn
                      values={hours24}
                      selected={draftHour}
                      padTwo
                      onSelect={setDraftHour}
                    />
                    <WheelNumberColumn
                      values={minutes60}
                      selected={draftMinute}
                      padTwo
                      onSelect={setDraftMinute}
                    />
                  </div>
                </div>

                {/* Repeat Card */}
                <div className="bg-[#1C1C1E] rounded-[24px] p-4 space-y-3.5 border border-white/[0.05]">
                  <div className="flex items-center justify-between">
                    <span className="text-base text-white">Repeat</span>
                    <span className="text-sm text-white/50">
                      {formatRepeatSummary(draftRepeat, isThai)}
                    </span>
                  </div>
                  <div className="border-b border-white/10" />
                  <div className="grid grid-cols-7 gap-1.5 pt-0.5">
                    {DAY_LETTERS.map((letter, idx) => {
                      const active = draftRepeat.includes(idx);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => toggleRepeatDay(idx)}
                          className={`w-10 h-10 mx-auto rounded-full text-sm font-medium flex items-center justify-center transition-colors cursor-pointer ${
                            active
                              ? "bg-[#FF9F0A] text-black font-semibold"
                              : "bg-[#2C2C2E] text-white hover:bg-[#3A3A3C]"
                          }`}
                        >
                          {letter}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Label, Sound, Snooze, Snooze Duration Card */}
                <div className="bg-[#1C1C1E] rounded-[24px] px-4 divide-y divide-white/10 border border-white/[0.05]">
                  <div className="flex items-center justify-between gap-3 py-3.5">
                    <span className="text-base text-white shrink-0">Label</span>
                    <input
                      type="text"
                      value={draftLabel}
                      onChange={(e) => setDraftLabel(e.target.value)}
                      placeholder="Alarm"
                      className="text-right text-base text-white/75 bg-transparent focus:outline-none focus:text-white min-w-0 flex-1"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const nextIdx =
                        (ALARM_SOUNDS.indexOf(draftSound) + 1) % ALARM_SOUNDS.length;
                      const nextSound = ALARM_SOUNDS[nextIdx];
                      setDraftSound(nextSound);
                      playClockTone(nextSound);
                    }}
                    className="w-full flex items-center justify-between py-3.5 text-left cursor-pointer"
                  >
                    <span className="text-base text-white">Sound</span>
                    <span className="text-base text-white/55 inline-flex items-center gap-1">
                      <span>{draftSound}</span>
                      <ChevronRight className="w-4 h-4" />
                    </span>
                  </button>

                  <div className="flex items-center justify-between py-3">
                    <span className="text-base text-white">Snooze</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={draftSnooze}
                      onClick={() => setDraftSnooze((v) => !v)}
                      className={`relative inline-flex h-[30px] w-[50px] shrink-0 cursor-pointer rounded-full transition-colors ${
                        draftSnooze ? "bg-[#34C759]" : "bg-[#39393D]"
                      }`}
                    >
                      <motion.span
                        animate={{ x: draftSnooze ? 22 : 2 }}
                        transition={{ type: "spring", stiffness: 500, damping: 32 }}
                        className="pointer-events-none mt-[2px] inline-block h-[26px] w-[26px] rounded-full bg-white shadow"
                      />
                    </button>
                  </div>

                  {draftSnooze && (
                    <button
                      type="button"
                      onClick={() => {
                        const nextIdx =
                          (SNOOZE_DURATIONS.indexOf(draftSnoozeMin) + 1) %
                          SNOOZE_DURATIONS.length;
                        setDraftSnoozeMin(SNOOZE_DURATIONS[nextIdx]);
                      }}
                      className="w-full flex items-center justify-between py-3.5 text-left cursor-pointer"
                    >
                      <span className="text-base text-white">Snooze Duration</span>
                      <span className="text-base font-medium text-[#FF9F0A] tabular-nums">
                        {draftSnoozeMin} min
                      </span>
                    </button>
                  )}
                </div>

                {editingAlarmId && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteAlarm(editingAlarmId);
                      setShowAlarmModal(false);
                    }}
                    className="w-full h-12 rounded-2xl bg-[#1C1C1E] hover:bg-[#2C2C2E] text-[#FF453A] text-base font-medium cursor-pointer transition-colors"
                  >
                    {isThai ? "ลบนาฬิกาปลุก" : "Delete Alarm"}
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </IosFullScreenApp>
  );
}
