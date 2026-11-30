import { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion, type PanInfo } from "motion/react";
import {
  Bell,
  BellRing,
  Calendar as CalendarIcon,
  CalendarRange,
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Loader2,
  Mail,
  Navigation,
  Palette,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  CalendarAlertOption,
  CalendarCategory,
  CalendarEvent,
  CalendarRepeatOption,
  CalendarTravelOption,
  SpokenLanguage,
} from "../types/assistant";
import type { CreateCalendarEventInput } from "../hooks/useCalendar";
import { CalendarLiquidGlassIcon } from "./AppGridWorkspace";
import { IosFullScreenApp } from "./IosFullScreenApp";

interface CalendarAppPopupProps {
  language: SpokenLanguage;
  events: CalendarEvent[];
  calendars: CalendarCategory[];
  isLoading: boolean;
  highlightedEventId?: string | null;
  notificationPermission?: NotificationPermission;
  onCreateEvent: (input: CreateCalendarEventInput) => Promise<CalendarEvent | null>;
  onDeleteEvent: (id: string) => Promise<boolean>;
  onCreateCalendar: (name: string, color: string) => Promise<CalendarCategory | null>;
  onToggleCalendar: (id: string, visible: boolean) => Promise<CalendarCategory | null>;
  onDeleteCalendar: (id: string) => Promise<boolean>;
  onRequestNotifications?: () => Promise<NotificationPermission>;
  onTestVoiceReminder?: (sampleEvent?: CalendarEvent) => Promise<void>;
  hapticEnabled?: boolean;
  onToggleHaptic?: (enabled: boolean) => void;
  requestedView?: { view: "year" | "month"; seq: number } | null;
  onClose: () => void;
}

const MONTH_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const MONTH_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const WEEKDAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"] as const;
const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

interface ColorSwatch {
  hex: string;
  label: string;
  bgClass: string;
  borderClass: string;
}

const CALENDAR_COLOR_PALETTE: ColorSwatch[] = [
  { hex: "#007AFF", label: "Blue", bgClass: "bg-[#007AFF]", borderClass: "border-[#007AFF]" },
  { hex: "#D946EF", label: "Magenta", bgClass: "bg-[#D946EF]", borderClass: "border-[#D946EF]" },
  { hex: "#34C759", label: "Green", bgClass: "bg-[#34C759]", borderClass: "border-[#34C759]" },
  { hex: "#FF9500", label: "Orange", bgClass: "bg-[#FF9500]", borderClass: "border-[#FF9500]" },
  { hex: "#FF3B30", label: "Red", bgClass: "bg-[#FF3B30]", borderClass: "border-[#FF3B30]" },
  { hex: "#5856D6", label: "Indigo", bgClass: "bg-[#5856D6]", borderClass: "border-[#5856D6]" },
  { hex: "#06B6D4", label: "Cyan", bgClass: "bg-[#06B6D4]", borderClass: "border-[#06B6D4]" },
];

function getBgClassForHex(hex?: string): string {
  const normalized = (hex || "#007AFF").trim().toUpperCase();
  const match = CALENDAR_COLOR_PALETTE.find((s) => s.hex.toUpperCase() === normalized);
  return match ? match.bgClass : "bg-[#007AFF]";
}

function toYyyyMmDd(year: number, monthIdx: number, day: number): string {
  return `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseIsoToLocalDate(iso: string): Date {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function addDaysIso(iso: string, delta: number): string {
  const d = parseIsoToLocalDate(iso);
  d.setDate(d.getDate() + delta);
  return toYyyyMmDd(d.getFullYear(), d.getMonth(), d.getDate());
}

function formatBeChipDate(isoDate: string): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return isoDate;
  const year = Number(match[1]);
  const monthIdx = Math.max(0, Math.min(11, Number(match[2]) - 1));
  const day = Number(match[3]);
  return `${day} ${MONTH_SHORT[monthIdx]} BE ${year + 543}`;
}

function eventOccursOnIsoDate(ev: CalendarEvent, targetDate: string): boolean {
  if (!targetDate) return false;
  if (targetDate >= ev.startDate && targetDate <= (ev.endDate || ev.startDate)) {
    return true;
  }
  if (targetDate < ev.startDate) return false;

  const start = new Date(`${ev.startDate}T00:00:00`);
  const target = new Date(`${targetDate}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(target.getTime())) return false;

  switch (ev.repeat) {
    case "daily":
      return true;
    case "weekly":
      return start.getDay() === target.getDay();
    case "monthly":
      return start.getDate() === target.getDate();
    case "yearly":
      return start.getMonth() === target.getMonth() && start.getDate() === target.getDate();
    default:
      return false;
  }
}

function buildMonthGrid(year: number, monthIdx: number, padToSixRows = false): Array<number | null> {
  const firstDow = new Date(year, monthIdx, 1).getDay();
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();
  const cells: Array<number | null> = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  if (padToSixRows) {
    while (cells.length < 42) cells.push(null);
  }
  return cells;
}

function defaultStartTimeRoundHour(): { startTime: string; endTime: string } {
  const now = new Date();
  const h = now.getHours();
  const startTime = `${String(h).padStart(2, "0")}:00`;
  const endTime = `${String((h + 1) % 24).padStart(2, "0")}:00`;
  return { startTime, endTime };
}

export function CalendarAppPopup({
  language,
  events,
  calendars,
  isLoading,
  highlightedEventId,
  notificationPermission,
  onCreateEvent,
  onDeleteEvent,
  onCreateCalendar,
  onToggleCalendar,
  onDeleteCalendar,
  onRequestNotifications,
  onTestVoiceReminder,
  hapticEnabled,
  onToggleHaptic,
  requestedView = null,
  onClose,
}: CalendarAppPopupProps) {
  const prefersReducedMotion = useReducedMotion();
  const isThai = language === "th";

  const today = useMemo(() => new Date(), []);
  const todayYear = today.getFullYear();
  const todayMonth = today.getMonth();
  const todayDay = today.getDate();
  const todayIso = toYyyyMmDd(todayYear, todayMonth, todayDay);

  // Views: "year" (matches Carlendar_Home) or "month" (matches Carlendar_Selected_Month) — persisted
  const [viewMode, setViewMode] = useState<"year" | "month">(() => {
    if (requestedView?.view) return requestedView.view;
    try {
      const saved = JSON.parse(localStorage.getItem("nolan_calendar_ui_v1") || "{}");
      return saved.viewMode === "month" ? "month" : "year";
    } catch {
      return "year";
    }
  });

  useEffect(() => {
    if (!requestedView) return;
    setViewMode(requestedView.view);
  }, [requestedView?.seq, requestedView?.view]);
  const [agendaViewMode, setAgendaViewMode] = useState<"day" | "week">(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("nolan_calendar_ui_v1") || "{}");
      return saved.agendaViewMode === "week" ? "week" : "day";
    } catch {
      return "day";
    }
  });
  const [displayYear, setDisplayYear] = useState<number>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("nolan_calendar_ui_v1") || "{}");
      return typeof saved.displayYear === "number" ? saved.displayYear : todayYear;
    } catch {
      return todayYear;
    }
  });
  const [selectedMonth, setSelectedMonth] = useState<number>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("nolan_calendar_ui_v1") || "{}");
      return typeof saved.selectedMonth === "number" && saved.selectedMonth >= 0 && saved.selectedMonth <= 11
        ? saved.selectedMonth
        : todayMonth;
    } catch {
      return todayMonth;
    }
  });
  const [selectedDateIso, setSelectedDateIso] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("nolan_calendar_ui_v1") || "{}");
      return typeof saved.selectedDateIso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(saved.selectedDateIso)
        ? saved.selectedDateIso
        : todayIso;
    } catch {
      return todayIso;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        "nolan_calendar_ui_v1",
        JSON.stringify({
          viewMode,
          agendaViewMode,
          displayYear,
          selectedMonth,
          selectedDateIso,
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [agendaViewMode, displayYear, selectedDateIso, selectedMonth, viewMode]);

  // Search overlay & Calendars manager modal toggles
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showCalendarsModal, setShowCalendarsModal] = useState(false);

  // Inline new calendar state inside Calendars Modal
  const [newCalName, setNewCalName] = useState("");
  const [newCalColor, setNewCalColor] = useState(CALENDAR_COLOR_PALETTE[1].hex);
  const [isCreatingCal, setIsCreatingCal] = useState(false);

  // New Event sheet state (matches Carlendar___New_Event)
  const [showNewEventSheet, setShowNewEventSheet] = useState(false);
  const [isSavingEvent, setIsSavingEvent] = useState(false);

  const initialTimes = useMemo(() => defaultStartTimeRoundHour(), []);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftStartDate, setDraftStartDate] = useState(todayIso);
  const [draftStartTime, setDraftStartTime] = useState(initialTimes.startTime);
  const [draftEndDate, setDraftEndDate] = useState(todayIso);
  const [draftEndTime, setDraftEndTime] = useState(initialTimes.endTime);
  const [draftAllDay, setDraftAllDay] = useState(false);
  const [draftRepeat, setDraftRepeat] = useState<CalendarRepeatOption>("never");
  const [draftLocation, setDraftLocation] = useState("");
  const [draftAlert, setDraftAlert] = useState<CalendarAlertOption>("5m");
  const [draftTravel, setDraftTravel] = useState<CalendarTravelOption>("none");
  const [draftCalendarId, setDraftCalendarId] = useState<string>("");
  const [draftColor, setDraftColor] = useState<string>(CALENDAR_COLOR_PALETTE[1].hex);

  const beYear = displayYear + 543;

  const calendarMap = useMemo(
    () => new Map(calendars.map((c) => [c.id, c])),
    [calendars]
  );

  const userCalendars = useMemo(
    () => calendars.filter((c) => !c.isSystem),
    [calendars]
  );

  const thaiHolidaysCalendar = useMemo(
    () => calendars.find((c) => c.id === "thai-holidays" || c.isSystem),
    [calendars]
  );

  // Filter events by calendar visibility
  const visibleEvents = useMemo(() => {
    return events.filter((ev) => {
      if (!ev.calendarId) return true;
      const cal = calendarMap.get(ev.calendarId);
      return cal ? cal.visible : true;
    });
  }, [calendarMap, events]);

  const resolveEventHexColor = (ev: CalendarEvent): string => {
    if (ev.calendarId) {
      const cal = calendarMap.get(ev.calendarId);
      if (cal?.color) return cal.color;
    }
    return ev.color || "#007AFF";
  };

  const getDotColorsForDate = (cellIso: string): string[] => {
    const dayEvents = visibleEvents.filter((ev) => eventOccursOnIsoDate(ev, cellIso));
    const unique: string[] = [];
    for (const ev of dayEvents) {
      const hex = resolveEventHexColor(ev).toUpperCase();
      if (!unique.includes(hex)) {
        unique.push(hex);
        if (unique.length >= 3) break;
      }
    }
    return unique;
  };

  // When a new event arrives via Nolan voice, jump to its month/day if helpful
  useEffect(() => {
    if (!highlightedEventId) return;
    const ev = events.find((e) => e.id === highlightedEventId);
    if (!ev) return;
    const m = ev.startDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      setDisplayYear(Number(m[1]));
      setSelectedMonth(Math.max(0, Math.min(11, Number(m[2]) - 1)));
      setSelectedDateIso(ev.startDate);
    }
  }, [events, highlightedEventId]);

  const openNewEventForDate = (targetIso: string) => {
    const times = defaultStartTimeRoundHour();
    const defaultUserCal = userCalendars[0];
    setDraftTitle("");
    setDraftStartDate(targetIso);
    setDraftEndDate(targetIso);
    setDraftStartTime(times.startTime);
    setDraftEndTime(times.endTime);
    setDraftAllDay(false);
    setDraftRepeat("never");
    setDraftLocation("");
    setDraftAlert("5m");
    setDraftTravel("none");
    setDraftCalendarId(defaultUserCal?.id || "");
    setDraftColor(defaultUserCal?.color || CALENDAR_COLOR_PALETTE[1].hex);
    setIsSearchOpen(false);
    setShowCalendarsModal(false);
    setViewMode("month");
    setShowNewEventSheet(true);
  };

  const handlePressToday = () => {
    setDisplayYear(todayYear);
    setSelectedMonth(todayMonth);
    setSelectedDateIso(todayIso);
    setShowNewEventSheet(false);
    setIsSearchOpen(false);
    setViewMode("month");
  };

  const handleOpenMonth = (monthIdx: number) => {
    setSelectedMonth(monthIdx);
    const targetIso =
      displayYear === todayYear && monthIdx === todayMonth
        ? todayIso
        : toYyyyMmDd(displayYear, monthIdx, 1);
    setSelectedDateIso(targetIso);
    setShowNewEventSheet(false);
    setViewMode("month");
  };

  const handleSaveNewEvent = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isSavingEvent) return;
    setIsSavingEvent(true);
    const selectedCal = draftCalendarId ? calendarMap.get(draftCalendarId) : undefined;
    const created = await onCreateEvent({
      title: draftTitle.trim() || (isThai ? "กิจกรรมใหม่" : "New Event"),
      startDate: draftStartDate,
      startTime: draftStartTime,
      endDate: draftEndDate < draftStartDate ? draftStartDate : draftEndDate,
      endTime: draftEndTime,
      allDay: draftAllDay,
      repeat: draftRepeat,
      location: draftLocation.trim() || undefined,
      alert: draftAlert,
      travelTime: draftTravel,
      ...(selectedCal ? { calendarId: selectedCal.id } : {}),
      color: selectedCal?.color || draftColor,
    });
    setIsSavingEvent(false);
    if (created) {
      setSelectedDateIso(created.startDate);
      const m = created.startDate.match(/^(\d{4})-(\d{2})-/);
      if (m) {
        setDisplayYear(Number(m[1]));
        setSelectedMonth(Number(m[2]) - 1);
      }
      setShowNewEventSheet(false);
    }
  };

  const handleCreateCustomCalendar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCalName.trim() || isCreatingCal) return;
    setIsCreatingCal(true);
    const created = await onCreateCalendar(newCalName.trim(), newCalColor);
    setIsCreatingCal(false);
    if (created) {
      setNewCalName("");
    }
  };

  const selectedDayEvents = useMemo(() => {
    return visibleEvents.filter((ev) => eventOccursOnIsoDate(ev, selectedDateIso));
  }, [selectedDateIso, visibleEvents]);

  // Build 7-day week array (Sun..Sat) around selectedDateIso
  const currentWeekDays = useMemo(() => {
    const base = parseIsoToLocalDate(selectedDateIso || todayIso);
    const dow = base.getDay(); // 0=Sun..6=Sat
    const sundayIso = addDaysIso(selectedDateIso || todayIso, -dow);
    return Array.from({ length: 7 }, (_, i) => {
      const iso = addDaysIso(sundayIso, i);
      const d = parseIsoToLocalDate(iso);
      return {
        iso,
        dayNum: d.getDate(),
        monthIdx: d.getMonth(),
        year: d.getFullYear(),
        weekdayShort: WEEKDAY_SHORT[i],
        events: visibleEvents.filter((ev) => eventOccursOnIsoDate(ev, iso)),
      };
    });
  }, [selectedDateIso, todayIso, visibleEvents]);

  const shiftWeekBy = (weeksDelta: number) => {
    const nextIso = addDaysIso(selectedDateIso || todayIso, weeksDelta * 7);
    setSelectedDateIso(nextIso);
    const d = parseIsoToLocalDate(nextIso);
    setDisplayYear(d.getFullYear());
    setSelectedMonth(d.getMonth());
  };

  const handleWeekDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    if (info.offset.x < -50 || info.velocity.x < -300) {
      shiftWeekBy(1);
    } else if (info.offset.x > 50 || info.velocity.x > 300) {
      shiftWeekBy(-1);
    }
  };

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return visibleEvents;
    return visibleEvents.filter((ev) => {
      const beStart = formatBeChipDate(ev.startDate).toLowerCase();
      const calName = ev.calendarId ? calendarMap.get(ev.calendarId)?.name || "" : "";
      const hay = `${ev.title} ${ev.location || ""} ${ev.notes || ""} ${ev.startDate} ${beStart} ${calName}`.toLowerCase();
      return hay.includes(q);
    });
  }, [calendarMap, searchQuery, visibleEvents]);

  // Month weeks grid split into 7-day rows for clean hairline dividers
  const selectedMonthWeeks = useMemo(() => {
    const cells = buildMonthGrid(displayYear, selectedMonth, false);
    const weeks: Array<Array<number | null>> = [];
    for (let i = 0; i < cells.length; i += 7) {
      const slice = cells.slice(i, i + 7);
      while (slice.length < 7) slice.push(null);
      weeks.push(slice);
    }
    return weeks;
  }, [displayYear, selectedMonth]);

  const handlePrevMonth = () => {
    if (selectedMonth === 0) {
      setDisplayYear((y) => y - 1);
      setSelectedMonth(11);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 11) {
      setDisplayYear((y) => y + 1);
      setSelectedMonth(0);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

  const TopRightBluePill = (
    <div className="inline-flex items-center h-10 rounded-full bg-[#007AFF] text-white shadow-sm ring-1 ring-white/30 backdrop-blur-md px-3 gap-2.5 shrink-0">
      <button
        type="button"
        onClick={() => {
          setIsSearchOpen((prev) => !prev);
          setShowNewEventSheet(false);
        }}
        aria-label={isThai ? "ค้นหาอิเวนต์" : "Search events"}
        className="w-7 h-7 hover:opacity-80 active:scale-90 transition-all cursor-pointer flex items-center justify-center"
      >
        <Search className="w-[17px] h-[17px] stroke-[2]" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => openNewEventForDate(selectedDateIso || todayIso)}
        aria-label={isThai ? "สร้างอิเวนต์ใหม่" : "Create new event"}
        className="w-7 h-7 hover:opacity-80 active:scale-90 transition-all cursor-pointer flex items-center justify-center"
      >
        <Plus className="w-[18px] h-[18px] stroke-[2.2]" aria-hidden="true" />
      </button>
    </div>
  );

  const CalendarsButton = (
    <button
      type="button"
      onClick={() => setShowCalendarsModal(true)}
      aria-label={isThai ? "ปฏิทิน" : "Calendars"}
      title={isThai ? "ปฏิทิน" : "Calendars"}
      className="w-10 h-10 rounded-full bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#007AFF] flex items-center justify-center border border-black/[0.06] shadow-2xs transition-all active:scale-90 cursor-pointer shrink-0"
    >
      <CalendarIcon className="w-5 h-5 stroke-[2]" aria-hidden="true" />
    </button>
  );

  const AlertBellButton = onTestVoiceReminder ? (
    <button
      type="button"
      onClick={() =>
        void onTestVoiceReminder(
          selectedDayEvents.find((e) => !e.isHoliday) ||
            visibleEvents.find((e) => !e.isHoliday)
        )
      }
      className="w-10 h-10 rounded-full bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#FF3B30] flex items-center justify-center transition-all cursor-pointer border border-black/[0.06] active:scale-90 shadow-2xs shrink-0"
      title={isThai ? "แจ้งเตือนด้วยเสียงล่วงหน้า 5 นาที" : "5-Min Pre-Event Alert"}
      aria-label="5m Voice Alert"
    >
      <BellRing className="w-4 h-4" aria-hidden="true" />
    </button>
  ) : null;

  const TodayHeaderButton = (
    <button
      type="button"
      onClick={handlePressToday}
      className="h-10 px-4 rounded-full bg-[#F2F2F7] hover:bg-[#E5E5EA] text-[#FF3B30] text-sm font-medium border border-black/[0.06] shadow-2xs transition-all active:scale-95 cursor-pointer inline-flex items-center justify-center shrink-0 whitespace-nowrap"
    >
      Today
    </button>
  );

  const headerLeft =
    viewMode === "year" ? (
      <>
        {CalendarsButton}
        {AlertBellButton}
      </>
    ) : (
      <>
        <button
          type="button"
          onClick={() => {
            setShowNewEventSheet(false);
            setViewMode("year");
          }}
          className="inline-flex items-center justify-center gap-1 h-10 px-4 rounded-full bg-[#007AFF] hover:bg-[#0066D6] active:scale-95 text-white text-sm font-medium shadow-sm ring-1 ring-white/30 transition-all cursor-pointer shrink-0 whitespace-nowrap"
        >
          <ChevronLeft className="w-4 h-4 -ml-1 stroke-[2.2]" aria-hidden="true" />
          <span className="tabular-nums">{beYear} BE</span>
        </button>
        {CalendarsButton}
      </>
    );

  const headerRight = (
    <>
      {TodayHeaderButton}
      {TopRightBluePill}
    </>
  );

  return (
    <IosFullScreenApp
      title={isThai ? "ปฏิทิน" : "Calendar"}
      language={language}
      icon={<CalendarLiquidGlassIcon size="sm" />}
      onClose={onClose}
      variant="calendar-light"
      hapticEnabled={hapticEnabled}
      onToggleHaptic={onToggleHaptic}
      headerLeft={headerLeft}
      headerRight={headerRight}
    >
      <div className="relative flex flex-col justify-between text-black select-none pb-4">
        {/* Search Drawer Bar */}
        {isSearchOpen && (
          <motion.div
            initial={{ opacity: 0, y: prefersReducedMotion ? 0 : -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-4"
          >
            <div className="bg-[#F2F2F7]/95 backdrop-blur-xl rounded-2xl p-3 border border-black/[0.06] shadow-lg space-y-3">
              <div className="flex items-center gap-2.5 bg-white rounded-xl px-3.5 py-2.5 border border-black/[0.05]">
                <Search className="w-4 h-4 text-zinc-500 shrink-0" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isThai ? "ค้นหา" : "Search"}
                  className="w-full bg-transparent text-sm text-black placeholder:text-zinc-400 focus:outline-none select-text"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="text-zinc-400 hover:text-zinc-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="max-h-56 overflow-y-auto space-y-1.5">
                {searchMatches.length === 0 ? (
                  <p className="text-xs text-zinc-400 text-center py-4">
                    {isThai ? "ไม่พบรายการ" : "No Events"}
                  </p>
                ) : (
                  searchMatches.map((ev) => {
                    const colorHex = resolveEventHexColor(ev);
                    return (
                      <div
                        key={ev.id}
                        onClick={() => {
                          const m = ev.startDate.match(/^(\d{4})-(\d{2})-/);
                          if (m) {
                            setDisplayYear(Number(m[1]));
                            setSelectedMonth(Number(m[2]) - 1);
                          }
                          setSelectedDateIso(ev.startDate);
                          setViewMode("month");
                          setIsSearchOpen(false);
                        }}
                        className="flex items-center justify-between gap-3 bg-white hover:bg-blue-50/70 rounded-xl px-3.5 py-2.5 border border-black/[0.04] cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-1.5 h-8 rounded-full shrink-0 ${getBgClassForHex(colorHex)}`}
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-black truncate">
                              {ev.title}
                            </p>
                            <p className="text-[11px] text-zinc-500 truncate">
                              {formatBeChipDate(ev.startDate)} ·{" "}
                              {ev.allDay
                                ? isThai
                                  ? "ทั้งวัน"
                                  : "All-day"
                                : `${ev.startTime} – ${ev.endTime}`}
                              {ev.location ? ` · ${ev.location}` : ""}
                            </p>
                          </div>
                        </div>
                        {!ev.isHoliday && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onDeleteEvent(ev.id);
                            }}
                            aria-label="Delete event"
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-[#FF3B30] hover:bg-red-50 transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </motion.div>
        )}

        {viewMode === "year" ? (
          /* ================= YEAR HOME VIEW (Organized Top Header + Clean 12-Month Grid) ================= */
          <div className="flex-1 flex flex-col justify-between pt-2">
            <div>
              {/* Centered Red BE Year Header */}
              <div className="flex items-center justify-center gap-3 mb-6 sm:mb-8">
                <button
                  type="button"
                  onClick={() => setDisplayYear((y) => y - 1)}
                  aria-label="Previous year"
                  className="p-1.5 rounded-full text-zinc-300 hover:text-[#FF3B30] hover:bg-red-50 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <h1 className="text-2xl sm:text-[34px] font-normal tracking-tight text-[#FF3B30] leading-none tabular-nums">
                  {beYear} BE
                </h1>
                <button
                  type="button"
                  onClick={() => setDisplayYear((y) => y + 1)}
                  aria-label="Next year"
                  className="p-1.5 rounded-full text-zinc-300 hover:text-[#FF3B30] hover:bg-red-50 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>

              {/* 12-Month Grid (Fixed top-alignment + uniform 6-row grid so all months align horizontally) */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-6 sm:gap-x-7 gap-y-6 px-1 sm:px-2 items-start">
                {MONTH_SHORT.map((monthLabel, monthIdx) => {
                  const isCurrentLiveMonth =
                    displayYear === todayYear && monthIdx === todayMonth;
                  const cells = buildMonthGrid(displayYear, monthIdx, true);

                  return (
                    <button
                      key={monthLabel}
                      type="button"
                      onClick={() => handleOpenMonth(monthIdx)}
                      className="flex flex-col justify-start items-stretch h-full text-left group rounded-2xl p-2 -m-2 hover:bg-zinc-50/90 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#007AFF]"
                    >
                      <h2
                        className={`text-[15px] font-semibold mb-2 tracking-tight leading-tight ${
                          isCurrentLiveMonth
                            ? "text-[#FF3B30]"
                            : "text-black group-hover:text-[#007AFF]"
                        }`}
                      >
                        {monthLabel}
                      </h2>

                      <div className="grid grid-cols-7 grid-rows-6 gap-y-0.5 text-center text-[10.5px] sm:text-[11px] leading-none tabular-nums">
                        {cells.map((day, idx) => {
                          if (!day) {
                            return <span key={`empty-${monthIdx}-${idx}`} className="h-[24px]" />;
                          }
                          const cellIso = toYyyyMmDd(displayYear, monthIdx, day);
                          const isTodayCell = cellIso === todayIso;
                          const dotColors = getDotColorsForDate(cellIso);

                          return (
                            <div
                              key={cellIso}
                              className="flex flex-col items-center justify-start h-[24px]"
                            >
                              <span
                                className={`inline-flex items-center justify-center w-[19px] h-[19px] rounded-full leading-none ${
                                  isTodayCell
                                    ? "bg-[#FF3B30] text-white font-semibold shadow-xs"
                                    : "text-zinc-900 font-normal"
                                }`}
                              >
                                {day}
                              </span>
                              <div className="flex items-center justify-center gap-[2px] h-[5px] mt-[1px]">
                                {dotColors.map((hex) => (
                                  <span
                                    key={hex}
                                    aria-hidden="true"
                                    className={`w-[3.5px] h-[3.5px] rounded-full ${getBgClassForHex(hex)}`}
                                  />
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          /* ================= SELECTED MONTH, WEEKLY VIEW & NEW EVENT VIEW ================= */
          <div className="flex-1 flex flex-col pt-2">

            {/* Two-Column Split Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-start flex-1">
              {/* LEFT COLUMN: Month Calendar Grid with Colored Dots Under Dates */}
              <div>
                <div className="flex items-center justify-between mb-3 px-1">
                  <h1 className="text-3xl sm:text-[34px] font-bold tracking-tight text-black">
                    {MONTH_FULL[selectedMonth]}
                  </h1>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handlePrevMonth}
                      aria-label="Previous month"
                      className="p-1.5 rounded-full text-zinc-400 hover:text-black hover:bg-zinc-100 transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleNextMonth}
                      aria-label="Next month"
                      className="p-1.5 rounded-full text-zinc-400 hover:text-black hover:bg-zinc-100 transition-colors cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Weekday Headers S M T W T F S */}
                <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-zinc-800 pb-2 border-b border-zinc-200/80">
                  {WEEKDAY_LETTERS.map((letter, idx) => (
                    <span
                      key={`${letter}-${idx}`}
                      className={idx === 0 || idx === 6 ? "text-zinc-500" : ""}
                    >
                      {letter}
                    </span>
                  ))}
                </div>

                {/* Week Rows with Colored Dots Directly Centered Beneath Each Date Number */}
                <div>
                  {selectedMonthWeeks.map((week, wIdx) => (
                    <div
                      key={`week-${wIdx}`}
                      className="grid grid-cols-7 text-center py-2.5 sm:py-3 border-b border-zinc-100"
                    >
                      {week.map((day, dIdx) => {
                        if (!day) {
                          return <div key={`blank-${wIdx}-${dIdx}`} className="h-11" />;
                        }
                        const cellIso = toYyyyMmDd(displayYear, selectedMonth, day);
                        const isTodayCell = cellIso === todayIso;
                        const isSelectedCell = cellIso === selectedDateIso;
                        const isWeekend = dIdx === 0 || dIdx === 6;
                        const dotColors = getDotColorsForDate(cellIso);

                        return (
                          <button
                            key={cellIso}
                            type="button"
                            onClick={() => {
                              setSelectedDateIso(cellIso);
                              if (showNewEventSheet) {
                                setDraftStartDate(cellIso);
                                setDraftEndDate(cellIso);
                              }
                            }}
                            className="flex flex-col items-center justify-start h-11 cursor-pointer group"
                          >
                            <span
                              className={`inline-flex items-center justify-center w-9 h-9 rounded-full text-[16px] sm:text-[17px] tabular-nums transition-all ${
                                isTodayCell
                                  ? "bg-[#FF3B30] text-white font-semibold shadow-sm"
                                  : isSelectedCell
                                    ? "bg-zinc-900 text-white font-semibold shadow-sm"
                                    : isWeekend
                                      ? "text-[#8E8E93] group-hover:bg-zinc-100"
                                      : "text-black font-normal group-hover:bg-zinc-100"
                              }`}
                            >
                              {day}
                            </span>

                            {/* Colored dot(s) centered directly below the date circle */}
                            <div className="flex items-center justify-center gap-1 h-2 mt-0.5">
                              {dotColors.map((hex) => (
                                <span
                                  key={hex}
                                  aria-hidden="true"
                                  className={`w-1.5 h-1.5 rounded-full ${getBgClassForHex(hex)}`}
                                />
                              ))}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>

              {/* RIGHT COLUMN: New Event Sheet OR Day/Week Agenda */}
              <div className="w-full">
                {showNewEventSheet ? (
                  /* === NEW EVENT SHEET === */
                  <motion.form
                    onSubmit={handleSaveNewEvent}
                    initial={{ opacity: 0, y: prefersReducedMotion ? 0 : 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="bg-[#F2F2F7]/92 backdrop-blur-xl rounded-[28px] p-4 sm:p-5 border border-black/[0.06] shadow-[0_18px_40px_rgba(15,23,42,0.08)] space-y-4"
                  >
                    {/* Sheet Header */}
                    <div className="flex items-center justify-between pb-1">
                      <button
                        type="button"
                        onClick={() => setShowNewEventSheet(false)}
                        aria-label={isThai ? "ยกเลิก" : "Cancel"}
                        className="w-10 h-10 rounded-full bg-[#8E8E93] hover:bg-zinc-600 text-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <X className="w-4 h-4 stroke-[2.3]" />
                      </button>

                      <h2 className="text-[16px] font-semibold text-black">
                        New Event
                      </h2>

                      <button
                        type="submit"
                        disabled={isSavingEvent}
                        aria-label={isThai ? "บันทึกอิเวนต์" : "Save event"}
                        className="w-10 h-10 rounded-full bg-[#FF3B30] hover:bg-[#E02E24] text-white flex items-center justify-center shadow-sm transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-4 h-4 stroke-[2.5]" />
                      </button>
                    </div>

                    {/* Dynamic Calendar Color Vertical Accent Stripe + Title & Schedule Card */}
                    <div className="flex items-stretch gap-3">
                      <div
                        aria-hidden="true"
                        className={`w-1 rounded-full shrink-0 my-1 ${getBgClassForHex(
                          (draftCalendarId && calendarMap.get(draftCalendarId)?.color) || draftColor
                        )}`}
                      />

                      <div className="flex-1 space-y-3 min-w-0">
                        {/* Title Field */}
                        <div className="bg-white rounded-2xl px-4 py-3 shadow-xs border border-black/[0.03]">
                          <input
                            type="text"
                            autoFocus
                            value={draftTitle}
                            onChange={(e) => setDraftTitle(e.target.value)}
                            placeholder="Title"
                            className="w-full bg-transparent text-[15px] text-black placeholder:text-zinc-400 focus:outline-none select-text"
                          />
                        </div>

                        {/* Start / Ends / All-day / Repeat Card */}
                        <div className="bg-white rounded-2xl px-4 divide-y divide-zinc-100 shadow-xs border border-black/[0.03]">
                          <div className="py-2.5 flex items-center justify-between gap-2">
                            <span className="text-[15px] text-black">Start</span>
                            <div className="flex items-center gap-1.5">
                              <label className="relative cursor-pointer">
                                <span className="inline-block px-2.5 py-1 rounded-full bg-[#EFEFF4] text-[13px] font-medium text-black tabular-nums hover:bg-zinc-200 transition-colors">
                                  {formatBeChipDate(draftStartDate)}
                                </span>
                                <input
                                  type="date"
                                  value={draftStartDate}
                                  onChange={(e) => {
                                    const next = e.target.value;
                                    setDraftStartDate(next);
                                    if (next > draftEndDate) setDraftEndDate(next);
                                  }}
                                  className="absolute inset-0 opacity-0 cursor-pointer"
                                />
                              </label>
                              {!draftAllDay && (
                                <label className="relative cursor-pointer">
                                  <span className="inline-block px-2.5 py-1 rounded-full bg-[#EFEFF4] text-[13px] font-medium text-black tabular-nums hover:bg-zinc-200 transition-colors">
                                    {draftStartTime}
                                  </span>
                                  <input
                                    type="time"
                                    value={draftStartTime}
                                    onChange={(e) => setDraftStartTime(e.target.value)}
                                    className="absolute inset-0 opacity-0 cursor-pointer"
                                  />
                                </label>
                              )}
                            </div>
                          </div>

                          <div className="py-2.5 flex items-center justify-between gap-2">
                            <span className="text-[15px] text-black">Ends</span>
                            <div className="flex items-center gap-1.5">
                              <label className="relative cursor-pointer">
                                <span className="inline-block px-2.5 py-1 rounded-full bg-[#EFEFF4] text-[13px] font-medium text-black tabular-nums hover:bg-zinc-200 transition-colors">
                                  {formatBeChipDate(draftEndDate)}
                                </span>
                                <input
                                  type="date"
                                  value={draftEndDate}
                                  min={draftStartDate}
                                  onChange={(e) => setDraftEndDate(e.target.value)}
                                  className="absolute inset-0 opacity-0 cursor-pointer"
                                />
                              </label>
                              {!draftAllDay && (
                                <label className="relative cursor-pointer">
                                  <span className="inline-block px-2.5 py-1 rounded-full bg-[#EFEFF4] text-[13px] font-medium text-black tabular-nums hover:bg-zinc-200 transition-colors">
                                    {draftEndTime}
                                  </span>
                                  <input
                                    type="time"
                                    value={draftEndTime}
                                    onChange={(e) => setDraftEndTime(e.target.value)}
                                    className="absolute inset-0 opacity-0 cursor-pointer"
                                  />
                                </label>
                              )}
                            </div>
                          </div>

                          <div className="py-2.5 flex items-center justify-between gap-2">
                            <span className="text-[15px] text-black">All-day</span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={draftAllDay}
                              onClick={() => setDraftAllDay((prev) => !prev)}
                              className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer p-0.5 ${
                                draftAllDay ? "bg-[#34C759]" : "bg-[#D1D1D6]"
                              }`}
                            >
                              <span
                                className={`block w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${
                                  draftAllDay ? "translate-x-5" : "translate-x-0"
                                }`}
                              />
                            </button>
                          </div>

                          <div className="py-2.5 flex items-center justify-between gap-2">
                            <span className="text-[15px] text-black">Repeat</span>
                            <div className="inline-flex items-center gap-1 text-zinc-500">
                              <select
                                value={draftRepeat}
                                onChange={(e) =>
                                  setDraftRepeat(e.target.value as CalendarRepeatOption)
                                }
                                className="bg-transparent text-[14px] text-zinc-500 text-right focus:outline-none cursor-pointer appearance-none pr-1"
                              >
                                <option value="never">Never</option>
                                <option value="daily">Daily</option>
                                <option value="weekly">Weekly</option>
                                <option value="monthly">Monthly</option>
                                <option value="yearly">Yearly</option>
                              </select>
                              <ChevronRight className="w-4 h-4 text-zinc-400 pointer-events-none" />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Location Section */}
                    <div className="bg-white rounded-2xl px-4 py-3 flex items-center gap-2.5 shadow-xs border border-black/[0.03]">
                      <Navigation
                        className="w-4 h-4 text-zinc-500 shrink-0"
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={draftLocation}
                        onChange={(e) => setDraftLocation(e.target.value)}
                        placeholder="Location or Video Call"
                        className="w-full bg-transparent text-[15px] text-black placeholder:text-zinc-500 focus:outline-none select-text"
                      />
                    </div>

                    {/* Options Section */}
                    <div className="bg-white rounded-2xl px-4 divide-y divide-zinc-100 shadow-xs border border-black/[0.03]">
                        {/* Calendar / Dot Color */}
                        <div className="py-3 flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2.5 text-[15px] text-black">
                            <Palette className="w-4 h-4 text-zinc-600" aria-hidden="true" />
                            <span>{isThai ? "ปฏิทิน" : "Calendar"}</span>
                          </span>
                          <div className="flex items-center gap-2">
                            {userCalendars.length > 0 && (
                              <select
                                value={draftCalendarId}
                                onChange={(e) => {
                                  const cid = e.target.value;
                                  setDraftCalendarId(cid);
                                  const cal = calendarMap.get(cid);
                                  if (cal) setDraftColor(cal.color);
                                }}
                                className="bg-[#EFEFF4] rounded-full px-2.5 py-1 text-xs font-medium text-black focus:outline-none cursor-pointer"
                              >
                                <option value="">{isThai ? "กำหนดเอง" : "Custom"}</option>
                                {userCalendars.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    {c.name}
                                  </option>
                                ))}
                              </select>
                            )}
                            <div className="flex items-center gap-1.5">
                              {CALENDAR_COLOR_PALETTE.map((swatch) => {
                                const activeColor =
                                  (draftCalendarId && calendarMap.get(draftCalendarId)?.color) ||
                                  draftColor;
                                const isPicked =
                                  activeColor.toUpperCase() === swatch.hex.toUpperCase();
                                return (
                                  <button
                                    key={swatch.hex}
                                    type="button"
                                    onClick={() => {
                                      setDraftCalendarId("");
                                      setDraftColor(swatch.hex);
                                    }}
                                    aria-label={swatch.label}
                                    className={`w-4 h-4 rounded-full ${swatch.bgClass} cursor-pointer transition-transform ${
                                      isPicked
                                        ? "ring-2 ring-offset-2 ring-zinc-900 scale-110"
                                        : "opacity-75 hover:opacity-100"
                                    }`}
                                  />
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        <div className="py-3 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2.5 text-[15px] text-black">
                            <Bell className="w-4 h-4 text-zinc-600" aria-hidden="true" />
                            <span>Alert</span>
                          </span>
                          <div className="inline-flex items-center gap-1 text-zinc-500">
                            <select
                              value={draftAlert}
                              onChange={(e) =>
                                setDraftAlert(e.target.value as CalendarAlertOption)
                              }
                              className="bg-transparent text-[14px] text-zinc-500 text-right focus:outline-none cursor-pointer appearance-none pr-1"
                            >
                              <option value="5m">5 minutes before</option>
                              <option value="at_time">At time of event</option>
                              <option value="15m">15 minutes before</option>
                              <option value="1h">1 hour before</option>
                              <option value="1d">1 day before</option>
                              <option value="none">None</option>
                            </select>
                            <ChevronRight className="w-4 h-4 text-zinc-400 pointer-events-none" />
                          </div>
                        </div>

                        <div className="py-3 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2.5 text-[15px] text-black">
                            <Car className="w-4 h-4 text-zinc-600" aria-hidden="true" />
                            <span>Travel Time</span>
                          </span>
                          <div className="inline-flex items-center gap-1 text-zinc-500">
                            <select
                              value={draftTravel}
                              onChange={(e) =>
                                setDraftTravel(e.target.value as CalendarTravelOption)
                              }
                              className="bg-transparent text-[14px] text-zinc-500 text-right focus:outline-none cursor-pointer appearance-none pr-1"
                            >
                              <option value="none">None</option>
                              <option value="15m">15 min</option>
                              <option value="30m">30 min</option>
                              <option value="1h">1 hour</option>
                            </select>
                            <ChevronRight className="w-4 h-4 text-zinc-400 pointer-events-none" />
                          </div>
                        </div>
                      </div>
                  </motion.form>
                ) : (
                  /* === DAY / SWIPEABLE WEEKLY VIEW AGENDA === */
                  <div className="flex flex-col min-h-[360px]">
                    {/* Top Row: Selected Date + Day|Week Segmented Control + Today + Bell Test */}
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                      <div className="inline-flex items-center p-1 rounded-full bg-[#EFEFF4] border border-black/[0.04]">
                        <button
                          type="button"
                          onClick={() => setAgendaViewMode("day")}
                          title={isThai ? "รายวัน" : "Day"}
                          aria-label={isThai ? "รายวัน" : "Day"}
                          className={`w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                            agendaViewMode === "day"
                              ? "bg-white text-black shadow-xs"
                              : "text-zinc-500 hover:text-black"
                          }`}
                        >
                          <CalendarIcon className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setAgendaViewMode("week")}
                          title={isThai ? "รายสัปดาห์" : "Weekly"}
                          aria-label={isThai ? "รายสัปดาห์" : "Weekly"}
                          className={`w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                            agendaViewMode === "week"
                              ? "bg-white text-black shadow-xs"
                              : "text-zinc-500 hover:text-black"
                          }`}
                        >
                          <CalendarRange className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        {AlertBellButton}
                      </div>
                    </div>

                    {agendaViewMode === "week" ? (
                      /* === SWIPEABLE WEEKLY CAROUSEL & 7-DAY AGENDA === */
                      <div className="space-y-4">
                        <div className="flex items-center justify-end px-1 gap-1.5">
                          <button
                            type="button"
                            onClick={() => shiftWeekBy(-1)}
                            aria-label="Previous week"
                            className="w-10 h-10 rounded-full text-zinc-500 hover:text-black hover:bg-zinc-200/70 flex items-center justify-center cursor-pointer active:scale-90 transition-colors"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => shiftWeekBy(1)}
                            aria-label="Next week"
                            className="w-10 h-10 rounded-full text-zinc-500 hover:text-black hover:bg-zinc-200/70 flex items-center justify-center cursor-pointer active:scale-90 transition-colors"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>

                        {/* Swipeable Horizontal Week Strip */}
                        <motion.div
                          drag="x"
                          dragConstraints={{ left: 0, right: 0 }}
                          dragElastic={0.22}
                          onDragEnd={handleWeekDragEnd}
                          className="grid grid-cols-7 gap-1 bg-[#F2F2F7]/85 rounded-2xl p-2 border border-black/[0.05] cursor-grab active:cursor-grabbing touch-pan-y"
                        >
                          {currentWeekDays.map((dayObj) => {
                            const isTodayCell = dayObj.iso === todayIso;
                            const isSelectedCell = dayObj.iso === selectedDateIso;
                            const dotColors = getDotColorsForDate(dayObj.iso);

                            return (
                              <button
                                key={dayObj.iso}
                                type="button"
                                onClick={() => setSelectedDateIso(dayObj.iso)}
                                className={`flex flex-col items-center py-2 px-1 rounded-xl transition-all cursor-pointer ${
                                  isSelectedCell
                                    ? "bg-white shadow-sm ring-1 ring-black/[0.06]"
                                    : "hover:bg-white/60"
                                }`}
                              >
                                <span className="text-[10px] font-semibold text-zinc-500 uppercase">
                                  {dayObj.weekdayShort}
                                </span>
                                <span
                                  className={`mt-1 w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold tabular-nums ${
                                    isTodayCell
                                      ? "bg-[#FF3B30] text-white"
                                      : isSelectedCell
                                        ? "bg-zinc-900 text-white"
                                        : "text-black"
                                  }`}
                                >
                                  {dayObj.dayNum}
                                </span>
                                <div className="flex items-center justify-center gap-0.5 h-2 mt-1">
                                  {dotColors.map((hex) => (
                                    <span
                                      key={hex}
                                      className={`w-1.5 h-1.5 rounded-full ${getBgClassForHex(hex)}`}
                                    />
                                  ))}
                                </div>
                              </button>
                            );
                          })}
                        </motion.div>

                        {/* 7-Day Week Schedule List */}
                        <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                          {currentWeekDays.map((dayObj) => {
                            const isSelectedDay = dayObj.iso === selectedDateIso;
                            const isTodayDay = dayObj.iso === todayIso;
                            return (
                              <div
                                key={`week-agenda-${dayObj.iso}`}
                                onClick={() => setSelectedDateIso(dayObj.iso)}
                                className={`rounded-2xl p-3 border transition-colors cursor-pointer ${
                                  isSelectedDay
                                    ? "bg-white border-[#007AFF]/40 shadow-sm"
                                    : "bg-[#F2F2F7]/70 border-black/[0.04] hover:bg-[#F2F2F7]"
                                }`}
                              >
                                <div className="flex items-center justify-between mb-1.5">
                                  <span
                                    className={`text-xs font-semibold ${
                                      isTodayDay ? "text-[#FF3B30]" : "text-zinc-800"
                                    }`}
                                  >
                                    {dayObj.weekdayShort} · {formatBeChipDate(dayObj.iso)}
                                    {isTodayDay ? " · Today" : ""}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openNewEventForDate(dayObj.iso);
                                    }}
                                    className="w-6 h-6 rounded-full bg-white hover:bg-[#007AFF] text-[#007AFF] hover:text-white flex items-center justify-center transition-colors shadow-2xs cursor-pointer"
                                    aria-label={`Add event on ${dayObj.iso}`}
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                {dayObj.events.length === 0 ? (
                                  <p className="text-xs text-zinc-400">
                                    {isThai ? "ไม่มีนัดหมาย" : "No events"}
                                  </p>
                                ) : (
                                  <div className="space-y-1.5">
                                    {dayObj.events.map((ev) => {
                                      const colorHex = resolveEventHexColor(ev);
                                      return (
                                        <div
                                          key={`${dayObj.iso}-${ev.id}`}
                                          className="flex items-center justify-between gap-2 text-xs bg-white/90 rounded-xl px-2.5 py-2 border border-black/[0.03]"
                                        >
                                          <div className="flex items-center gap-2 min-w-0">
                                            <span
                                              className={`w-2 h-2 rounded-full shrink-0 ${getBgClassForHex(
                                                colorHex
                                              )}`}
                                            />
                                            <span className="font-medium text-black truncate">
                                              {ev.title}
                                            </span>
                                          </div>
                                          <span className="text-[11px] text-zinc-500 tabular-nums shrink-0">
                                            {ev.allDay
                                              ? isThai
                                                ? "ทั้งวัน"
                                                : "All-day"
                                              : ev.startTime}
                                          </span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : (
                      /* === SINGLE DAY AGENDA VIEW === */
                      <>
                        <div className="mb-3">
                          <span className="text-xs font-medium text-zinc-500 tabular-nums">
                            {selectedDateIso === todayIso
                              ? `${formatBeChipDate(selectedDateIso)} · Today`
                              : formatBeChipDate(selectedDateIso)}
                          </span>
                        </div>

                        {isLoading ? (
                          <div className="flex-1 flex items-center justify-center py-24 text-zinc-400">
                            <Loader2 className="w-5 h-5 animate-spin" aria-label="Loading" />
                          </div>
                        ) : selectedDayEvents.length === 0 ? (
                          <div className="flex-1 flex items-center justify-center py-24">
                            <p className="text-2xl font-normal text-[#6E6E73]">
                              No Events
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            {selectedDayEvents.map((ev) => {
                              const colorHex = resolveEventHexColor(ev);
                              return (
                                <div
                                  key={ev.id}
                                  className={`flex items-start justify-between gap-3 p-3.5 rounded-2xl bg-[#F2F2F7]/85 backdrop-blur-md border transition-colors ${
                                    highlightedEventId === ev.id
                                      ? "border-[#007AFF]/50 bg-blue-50/70"
                                      : "border-black/[0.04]"
                                  }`}
                                >
                                  <div className="flex items-stretch gap-3 min-w-0">
                                    <span
                                      className={`w-1.5 rounded-full shrink-0 ${getBgClassForHex(
                                        colorHex
                                      )}`}
                                    />
                                    <div className="min-w-0 space-y-0.5">
                                      <div className="flex items-center gap-2">
                                        <h3 className="text-[15px] font-semibold text-black truncate">
                                          {ev.title}
                                        </h3>
                                        {ev.createdBy === "nolan" && (
                                          <Sparkles className="w-3.5 h-3.5 text-[#007AFF] shrink-0" aria-label="Nolan" />
                                        )}
                                        {ev.isHoliday && (
                                          <span className="text-[10px] font-medium text-[#007AFF] bg-blue-100/80 px-2 py-0.5 rounded-full">
                                            วันหยุดไทย
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-xs text-zinc-600 tabular-nums">
                                        {ev.allDay
                                          ? isThai
                                            ? "ทั้งวัน"
                                            : "All-day"
                                          : `${ev.startTime} – ${ev.endTime}`}
                                        {ev.repeat !== "never" ? ` · ${ev.repeat}` : ""}
                                      </p>
                                      {ev.location && (
                                        <p className="text-xs text-zinc-500 flex items-center gap-1 truncate">
                                          <Navigation className="w-3 h-3 shrink-0" />
                                          <span className="truncate">{ev.location}</span>
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  {!ev.isHoliday && (
                                    <button
                                      type="button"
                                      onClick={() => void onDeleteEvent(ev.id)}
                                      aria-label="Delete event"
                                      className="p-1.5 rounded-full text-zinc-400 hover:text-[#FF3B30] hover:bg-white transition-colors cursor-pointer shrink-0"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= CALENDARS MANAGEMENT MODAL (Matches S__18202632_f0f19774.jpg) ================= */}
        {showCalendarsModal && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              className="bg-[#F2F2F7] rounded-[30px] max-w-md w-full p-5 text-black shadow-2xl border border-black/[0.06] space-y-5 max-h-[85vh] overflow-y-auto"
            >
              {/* Modal Header */}
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setShowCalendarsModal(false)}
                  aria-label="Close Calendars"
                  className="w-10 h-10 rounded-full bg-white hover:bg-zinc-100 text-black flex items-center justify-center shadow-xs border border-black/[0.05] cursor-pointer"
                >
                  <X className="w-4 h-4 stroke-[2]" />
                </button>
                <h2 className="text-[17px] font-semibold text-black">Calendars</h2>
                <div className="w-10" />
              </div>

              {/* User-Created Calendars Section */}
              <div className="bg-white rounded-2xl divide-y divide-zinc-100 border border-black/[0.04] overflow-hidden">
                {userCalendars.length === 0 ? (
                  <p className="text-xs text-zinc-400 px-4 py-3 text-center">
                    {isThai ? "ยังไม่มีปฏิทิน" : "No Calendars"}
                  </p>
                ) : (
                  userCalendars.map((cal) => (
                    <div
                      key={cal.id}
                      className="flex items-center justify-between gap-3 px-4 py-3"
                    >
                      <button
                        type="button"
                        onClick={() => void onToggleCalendar(cal.id, !cal.visible)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <span
                          className={`w-6 h-6 rounded-full flex items-center justify-center border-2 transition-colors shrink-0 ${
                            cal.visible
                              ? `${getBgClassForHex(cal.color)} border-transparent text-white`
                              : "border-zinc-300 bg-transparent text-transparent"
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </span>
                        <span className="text-[15px] font-medium text-black truncate">
                          {cal.name}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDeleteCalendar(cal.id)}
                        aria-label={`Delete ${cal.name}`}
                        className="p-1.5 rounded-full text-zinc-400 hover:text-[#FF3B30] hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              {/* Create New Colored Calendar Form */}
              <form
                onSubmit={handleCreateCustomCalendar}
                className="bg-white rounded-2xl p-3.5 border border-black/[0.04] space-y-3"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newCalName}
                    onChange={(e) => setNewCalName(e.target.value)}
                    placeholder={isThai ? "ชื่อปฏิทิน" : "Calendar Name"}
                    className="flex-1 bg-[#F2F2F7] rounded-xl px-3 py-2 text-sm text-black placeholder:text-zinc-400 focus:outline-none select-text"
                  />
                  <button
                    type="submit"
                    disabled={!newCalName.trim() || isCreatingCal}
                    aria-label={isThai ? "เพิ่มปฏิทิน" : "Add Calendar"}
                    title={isThai ? "เพิ่มปฏิทิน" : "Add Calendar"}
                    className="w-10 h-10 rounded-full bg-[#007AFF] hover:bg-[#0066D6] disabled:opacity-40 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0 active:scale-90"
                  >
                    <Plus className="w-4 h-4 stroke-[2.4]" />
                  </button>
                </div>
                <div className="flex items-center gap-2.5 pt-0.5">
                  {CALENDAR_COLOR_PALETTE.map((swatch) => {
                    const selected = newCalColor.toUpperCase() === swatch.hex.toUpperCase();
                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        onClick={() => setNewCalColor(swatch.hex)}
                        aria-label={swatch.label}
                        className={`w-6 h-6 rounded-full ${swatch.bgClass} cursor-pointer transition-transform ${
                          selected ? "ring-2 ring-offset-2 ring-black scale-110" : "opacity-80 hover:opacity-100"
                        }`}
                      />
                    );
                  })}
                </div>
              </form>

              {/* Other / Subscribed System Calendar ("วันหยุดไทย") */}
              {thaiHolidaysCalendar && (
                <div className="bg-white rounded-2xl px-4 py-3 border border-black/[0.04] flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      void onToggleCalendar(
                        thaiHolidaysCalendar.id,
                        !thaiHolidaysCalendar.visible
                      )
                    }
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center border-2 transition-colors shrink-0 ${
                        thaiHolidaysCalendar.visible
                          ? `${getBgClassForHex(thaiHolidaysCalendar.color)} border-transparent text-white`
                          : "border-zinc-300 bg-transparent text-transparent"
                      }`}
                    >
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                    </span>
                    <p className="text-[15px] font-medium text-black truncate">
                      {thaiHolidaysCalendar.name}
                    </p>
                  </button>
                </div>
              )}

              {/* Local 5-Minute Voice Alert Permission Toggle */}
              {onRequestNotifications && (
                <div className="bg-white rounded-2xl px-4 py-3 border border-black/[0.04] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-full bg-red-50 text-[#FF3B30] flex items-center justify-center shrink-0">
                      <BellRing className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-black">
                        {isThai ? "แจ้งเตือนล่วงหน้า 5 นาที" : "5-Min Pre-Event Alert"}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={notificationPermission === "granted"}
                    aria-label={isThai ? "แจ้งเตือนล่วงหน้า 5 นาที" : "5-Min Pre-Event Alert"}
                    onClick={() => void onRequestNotifications()}
                    className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer p-0.5 shrink-0 ${
                      notificationPermission === "granted" ? "bg-[#34C759]" : "bg-[#D1D1D6]"
                    }`}
                  >
                    <span
                      className={`block w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${
                        notificationPermission === "granted" ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </div>
    </IosFullScreenApp>
  );
}
