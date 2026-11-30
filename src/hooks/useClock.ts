import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ActiveClockAlert,
  ClockAlarmItem,
  ClockAlarmSound,
  ClockCommandPayload,
  ClockRegionConfig,
  ClockStopwatchState,
  ClockTabId,
  ClockTimerState,
  SpokenLanguage,
  WorldClockCity,
} from "../types/assistant";

const CLOCK_REGION_KEY = "nolan_clock_region_v1";
const WORLD_CLOCKS_KEY = "nolan_world_clocks_v1";
const ALARMS_KEY = "nolan_clock_alarms_v1";
const STOPWATCH_KEY = "nolan_clock_stopwatch_v1";
const TIMER_KEY = "nolan_clock_timer_v1";

export interface GlobalCityOption {
  id: string;
  city: string;
  country: string;
  timeZone: string;
}

export const GLOBAL_CITY_CATALOG: GlobalCityOption[] = [
  { id: "abidjan", city: "Abidjan", country: "Côte d'Ivoire", timeZone: "Africa/Abidjan" },
  { id: "abudhabi", city: "Abu Dhabi", country: "U.A.E.", timeZone: "Asia/Dubai" },
  { id: "accra", city: "Accra", country: "Ghana", timeZone: "Africa/Accra" },
  { id: "addis", city: "Addis Ababa", country: "Ethiopia", timeZone: "Africa/Addis_Ababa" },
  { id: "adelaide", city: "Adelaide", country: "Australia", timeZone: "Australia/Adelaide" },
  { id: "amsterdam", city: "Amsterdam", country: "Netherlands", timeZone: "Europe/Amsterdam" },
  { id: "anchorage", city: "Anchorage", country: "U.S.A.", timeZone: "America/Anchorage" },
  { id: "athens", city: "Athens", country: "Greece", timeZone: "Europe/Athens" },
  { id: "auckland", city: "Auckland", country: "New Zealand", timeZone: "Pacific/Auckland" },
  { id: "bangkok", city: "Bangkok", country: "Thailand", timeZone: "Asia/Bangkok" },
  { id: "barcelona", city: "Barcelona", country: "Spain", timeZone: "Europe/Madrid" },
  { id: "beijing", city: "Beijing", country: "China", timeZone: "Asia/Shanghai" },
  { id: "berlin", city: "Berlin", country: "Germany", timeZone: "Europe/Berlin" },
  { id: "boston", city: "Boston", country: "U.S.A.", timeZone: "America/New_York" },
  { id: "brisbane", city: "Brisbane", country: "Australia", timeZone: "Australia/Brisbane" },
  { id: "brussels", city: "Brussels", country: "Belgium", timeZone: "Europe/Brussels" },
  { id: "buenos-aires", city: "Buenos Aires", country: "Argentina", timeZone: "America/Argentina/Buenos_Aires" },
  { id: "cairo", city: "Cairo", country: "Egypt", timeZone: "Africa/Cairo" },
  { id: "chiang-mai", city: "Chiang Mai", country: "Thailand", timeZone: "Asia/Bangkok" },
  { id: "chicago", city: "Chicago", country: "U.S.A.", timeZone: "America/Chicago" },
  { id: "copenhagen", city: "Copenhagen", country: "Denmark", timeZone: "Europe/Copenhagen" },
  { id: "delhi", city: "New Delhi", country: "India", timeZone: "Asia/Kolkata" },
  { id: "denver", city: "Denver", country: "U.S.A.", timeZone: "America/Denver" },
  { id: "dubai", city: "Dubai", country: "U.A.E.", timeZone: "Asia/Dubai" },
  { id: "dublin", city: "Dublin", country: "Ireland", timeZone: "Europe/Dublin" },
  { id: "frankfurt", city: "Frankfurt", country: "Germany", timeZone: "Europe/Berlin" },
  { id: "hanoi", city: "Hanoi", country: "Vietnam", timeZone: "Asia/Ho_Chi_Minh" },
  { id: "helsinki", city: "Helsinki", country: "Finland", timeZone: "Europe/Helsinki" },
  { id: "hong-kong", city: "Hong Kong", country: "China", timeZone: "Asia/Hong_Kong" },
  { id: "honolulu", city: "Honolulu", country: "U.S.A.", timeZone: "Pacific/Honolulu" },
  { id: "istanbul", city: "Istanbul", country: "Türkiye", timeZone: "Europe/Istanbul" },
  { id: "jakarta", city: "Jakarta", country: "Indonesia", timeZone: "Asia/Jakarta" },
  { id: "johannesburg", city: "Johannesburg", country: "South Africa", timeZone: "Africa/Johannesburg" },
  { id: "kuala-lumpur", city: "Kuala Lumpur", country: "Malaysia", timeZone: "Asia/Kuala_Lumpur" },
  { id: "lisbon", city: "Lisbon", country: "Portugal", timeZone: "Europe/Lisbon" },
  { id: "london", city: "London", country: "United Kingdom", timeZone: "Europe/London" },
  { id: "los-angeles", city: "Los Angeles", country: "U.S.A.", timeZone: "America/Los_Angeles" },
  { id: "madrid", city: "Madrid", country: "Spain", timeZone: "Europe/Madrid" },
  { id: "manila", city: "Manila", country: "Philippines", timeZone: "Asia/Manila" },
  { id: "melbourne", city: "Melbourne", country: "Australia", timeZone: "Australia/Melbourne" },
  { id: "mexico-city", city: "Mexico City", country: "Mexico", timeZone: "America/Mexico_City" },
  { id: "milan", city: "Milan", country: "Italy", timeZone: "Europe/Rome" },
  { id: "moscow", city: "Moscow", country: "Russia", timeZone: "Europe/Moscow" },
  { id: "mumbai", city: "Mumbai", country: "India", timeZone: "Asia/Kolkata" },
  { id: "nairobi", city: "Nairobi", country: "Kenya", timeZone: "Africa/Nairobi" },
  { id: "new-york", city: "New York", country: "U.S.A.", timeZone: "America/New_York" },
  { id: "osaka", city: "Osaka", country: "Japan", timeZone: "Asia/Tokyo" },
  { id: "oslo", city: "Oslo", country: "Norway", timeZone: "Europe/Oslo" },
  { id: "paris", city: "Paris", country: "France", timeZone: "Europe/Paris" },
  { id: "perth", city: "Perth", country: "Australia", timeZone: "Australia/Perth" },
  { id: "phuket", city: "Phuket", country: "Thailand", timeZone: "Asia/Bangkok" },
  { id: "prague", city: "Prague", country: "Czechia", timeZone: "Europe/Prague" },
  { id: "reykjavik", city: "Reykjavik", country: "Iceland", timeZone: "Atlantic/Reykjavik" },
  { id: "rio", city: "Rio de Janeiro", country: "Brazil", timeZone: "America/Sao_Paulo" },
  { id: "rome", city: "Rome", country: "Italy", timeZone: "Europe/Rome" },
  { id: "san-francisco", city: "San Francisco", country: "U.S.A.", timeZone: "America/Los_Angeles" },
  { id: "santiago", city: "Santiago", country: "Chile", timeZone: "America/Santiago" },
  { id: "seattle", city: "Seattle", country: "U.S.A.", timeZone: "America/Los_Angeles" },
  { id: "seoul", city: "Seoul", country: "South Korea", timeZone: "Asia/Seoul" },
  { id: "shanghai", city: "Shanghai", country: "China", timeZone: "Asia/Shanghai" },
  { id: "singapore", city: "Singapore", country: "Singapore", timeZone: "Asia/Singapore" },
  { id: "stockholm", city: "Stockholm", country: "Sweden", timeZone: "Europe/Stockholm" },
  { id: "sydney", city: "Sydney", country: "Australia", timeZone: "Australia/Sydney" },
  { id: "taipei", city: "Taipei", country: "Taiwan", timeZone: "Asia/Taipei" },
  { id: "tokyo", city: "Tokyo", country: "Japan", timeZone: "Asia/Tokyo" },
  { id: "toronto", city: "Toronto", country: "Canada", timeZone: "America/Toronto" },
  { id: "utc", city: "UTC", country: "Coordinated Universal Time", timeZone: "UTC" },
  { id: "vancouver", city: "Vancouver", country: "Canada", timeZone: "America/Vancouver" },
  { id: "vienna", city: "Vienna", country: "Austria", timeZone: "Europe/Vienna" },
  { id: "warsaw", city: "Warsaw", country: "Poland", timeZone: "Europe/Warsaw" },
  { id: "yangon", city: "Yangon", country: "Myanmar", timeZone: "Asia/Yangon" },
  { id: "zurich", city: "Zurich", country: "Switzerland", timeZone: "Europe/Zurich" },
].sort((a, b) => a.city.localeCompare(b.city));

export function getDeviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Bangkok";
  } catch {
    return "Asia/Bangkok";
  }
}

const CITY_ALIASES_TH_EN: Array<{ keywords: string[]; cityId: string }> = [
  { keywords: ["กรุงเทพ", "กทม", "bangkok", "bkk"], cityId: "bangkok" },
  { keywords: ["เชียงใหม่", "chiang mai"], cityId: "chiang-mai" },
  { keywords: ["ภูเก็ต", "phuket"], cityId: "phuket" },
  { keywords: ["โตเกียว", "tokyo"], cityId: "tokyo" },
  { keywords: ["โอซาก้า", "โอซากะ", "osaka"], cityId: "osaka" },
  { keywords: ["โซล", "seoul", "เกาหลี"], cityId: "seoul" },
  { keywords: ["ลอนดอน", "london", "อังกฤษ"], cityId: "london" },
  { keywords: ["นิวยอร์ก", "นิวยอร์ค", "new york", "nyc"], cityId: "new-york" },
  { keywords: ["ปารีส", "paris", "ฝรั่งเศส"], cityId: "paris" },
  { keywords: ["สิงคโปร์", "singapore"], cityId: "singapore" },
  { keywords: ["ฮ่องกง", "hong kong"], cityId: "hong-kong" },
  { keywords: ["ไทเป", "taipei", "ไต้หวัน"], cityId: "taipei" },
  { keywords: ["ซิดนีย์", "sydney"], cityId: "sydney" },
  { keywords: ["เมลเบิร์น", "melbourne"], cityId: "melbourne" },
  { keywords: ["บริสเบน", "brisbane"], cityId: "brisbane" },
  { keywords: ["เพิร์ท", "perth"], cityId: "perth" },
  { keywords: ["โอ๊คแลนด์", "auckland"], cityId: "auckland" },
  { keywords: ["ดูไบ", "dubai"], cityId: "dubai" },
  { keywords: ["อาบูดาบี", "abu dhabi"], cityId: "abudhabi" },
  { keywords: ["ปักกิ่ง", "beijing"], cityId: "beijing" },
  { keywords: ["เซี่ยงไฮ้", "shanghai"], cityId: "shanghai" },
  { keywords: ["เบอร์ลิน", "berlin"], cityId: "berlin" },
  { keywords: ["แฟรงก์เฟิร์ต", "frankfurt"], cityId: "frankfurt" },
  { keywords: ["ฮานอย", "hanoi", "เวียดนาม"], cityId: "hanoi" },
  { keywords: ["ย่างกุ้ง", "yangon"], cityId: "yangon" },
  { keywords: ["จาการ์ตา", "jakarta"], cityId: "jakarta" },
  { keywords: ["มะนิลา", "manila"], cityId: "manila" },
  { keywords: ["กัวลาลัมเปอร์", "kuala lumpur"], cityId: "kuala-lumpur" },
  { keywords: ["โรม", "rome"], cityId: "rome" },
  { keywords: ["มิลาน", "milan"], cityId: "milan" },
  { keywords: ["มาดริด", "madrid"], cityId: "madrid" },
  { keywords: ["บาร์เซโลนา", "barcelona"], cityId: "barcelona" },
  { keywords: ["อัมสเตอร์ดัม", "amsterdam"], cityId: "amsterdam" },
  { keywords: ["ซูริค", "zurich"], cityId: "zurich" },
  { keywords: ["มอสโก", "moscow"], cityId: "moscow" },
  { keywords: ["ลอสแอนเจลิส", "los angeles", "la"], cityId: "los-angeles" },
  { keywords: ["ซานฟรานซิสโก", "san francisco"], cityId: "san-francisco" },
  { keywords: ["ชิคาโก", "chicago"], cityId: "chicago" },
  { keywords: ["บอสตัน", "boston"], cityId: "boston" },
  { keywords: ["ซีแอตเทิล", "seattle"], cityId: "seattle" },
  { keywords: ["โตรอนโต", "toronto"], cityId: "toronto" },
  { keywords: ["แวนคูเวอร์", "vancouver"], cityId: "vancouver" },
  { keywords: ["เดลี", "นิวเดลี", "delhi", "new delhi"], cityId: "delhi" },
  { keywords: ["มุมไบ", "mumbai"], cityId: "mumbai" },
  { keywords: ["ไคโร", "cairo"], cityId: "cairo" },
  { keywords: ["อิสตันบูล", "istanbul"], cityId: "istanbul" },
  { keywords: ["โฮโนลูลู", "honolulu"], cityId: "honolulu" },
  { keywords: ["ริโอ", "rio"], cityId: "rio" },
  { keywords: ["สากล", "utc", "gmt"], cityId: "utc" },
];

export function findCityInCatalog(query: string): GlobalCityOption | null {
  const cleaned = query.trim().toLowerCase();
  if (!cleaned) return null;

  for (const alias of CITY_ALIASES_TH_EN) {
    if (alias.keywords.some((kw) => cleaned.includes(kw))) {
      const found = GLOBAL_CITY_CATALOG.find((c) => c.id === alias.cityId);
      if (found) return found;
    }
  }

  return (
    GLOBAL_CITY_CATALOG.find(
      (c) =>
        c.city.toLowerCase() === cleaned ||
        c.timeZone.toLowerCase() === cleaned ||
        c.city.toLowerCase().includes(cleaned) ||
        c.country.toLowerCase().includes(cleaned) ||
        cleaned.includes(c.city.toLowerCase())
    ) || null
  );
}

export function extractCityLabel(timeZone: string): string {
  const match = GLOBAL_CITY_CATALOG.find((c) => c.timeZone === timeZone);
  if (match) return match.city;
  const parts = timeZone.split("/");
  return (parts[parts.length - 1] || timeZone).replace(/_/g, " ");
}

export interface ZonedTimeParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  weekdayIndex: number; // 0 (Sun) .. 6 (Sat)
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
  millisecond: number;
  hhmm: string;
  hhmmss: string;
  isoDate: string;
  dateLabel: string;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const SHORT_MONTHS = [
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

export function getZonedTimeParts(date: Date, timeZone: string): ZonedTimeParts {
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const parts = formatter.formatToParts(date);
    const get = (type: string) => parts.find((p) => p.type === type)?.value || "";
    const year = Number(get("year")) || date.getFullYear();
    const month = Number(get("month")) || date.getMonth() + 1;
    const day = Number(get("day")) || date.getDate();
    const rawWeekday = get("weekday");
    const weekdayIndex = WEEKDAY_MAP[rawWeekday] ?? date.getDay();
    const hour = Number(get("hour")) % 24;
    const minute = Number(get("minute")) % 60;
    const second = Number(get("second")) % 60;
    const hh = String(hour).padStart(2, "0");
    const mm = String(minute).padStart(2, "0");
    const ss = String(second).padStart(2, "0");
    return {
      year,
      month,
      day,
      weekdayIndex,
      hour,
      minute,
      second,
      millisecond: date.getMilliseconds(),
      hhmm: `${hh}:${mm}`,
      hhmmss: `${hh}:${mm}:${ss}`,
      isoDate: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      dateLabel: `${SHORT_DAYS[weekdayIndex]} ${day} ${SHORT_MONTHS[(month - 1 + 12) % 12]}`,
    };
  } catch {
    const hour = date.getHours();
    const minute = date.getMinutes();
    const second = date.getSeconds();
    const hh = String(hour).padStart(2, "0");
    const mm = String(minute).padStart(2, "0");
    const ss = String(second).padStart(2, "0");
    const day = date.getDate();
    const month = date.getMonth() + 1;
    return {
      year: date.getFullYear(),
      month,
      day,
      weekdayIndex: date.getDay(),
      hour,
      minute,
      second,
      millisecond: date.getMilliseconds(),
      hhmm: `${hh}:${mm}`,
      hhmmss: `${hh}:${mm}:${ss}`,
      isoDate: `${date.getFullYear()}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      dateLabel: `${SHORT_DAYS[date.getDay()]} ${day} ${SHORT_MONTHS[date.getMonth()]}`,
    };
  }
}

export function getRelativeTimezoneSummary(
  date: Date,
  targetTimeZone: string,
  baseTimeZone: string
): string {
  const target = getZonedTimeParts(date, targetTimeZone);
  const base = getZonedTimeParts(date, baseTimeZone);

  const targetUtc = Date.UTC(target.year, target.month - 1, target.day, target.hour, target.minute);
  const baseUtc = Date.UTC(base.year, base.month - 1, base.day, base.hour, base.minute);
  const diffMinutes = Math.round((targetUtc - baseUtc) / 60000);
  const diffHours = diffMinutes / 60;

  const targetDateNum = Date.UTC(target.year, target.month - 1, target.day);
  const baseDateNum = Date.UTC(base.year, base.month - 1, base.day);
  const dayDiff = Math.round((targetDateNum - baseDateNum) / 86400000);

  const dayWord =
    dayDiff === 0 ? "Today" : dayDiff > 0 ? "Tomorrow" : "Yesterday";

  const sign = diffHours >= 0 ? "+" : "-";
  const absHours = Math.abs(diffHours);
  const hourFormatted = Number.isInteger(absHours)
    ? `${absHours}HRS`
    : `${absHours.toFixed(1)}HRS`;

  return `${dayWord}, ${sign}${hourFormatted}`;
}

export function formatStopwatchMs(ms: number): string {
  const safe = Math.max(0, Math.floor(ms));
  const totalCentis = Math.floor(safe / 10);
  const centis = totalCentis % 100;
  const totalSeconds = Math.floor(totalCentis / 100);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(
    centis
  ).padStart(2, "0")}`;
}

export function formatTimerRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function playClockTone(sound: ClockAlarmSound) {
  if (typeof window === "undefined") return;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const scheduleNote = (freq: number, start: number, dur: number, type: OscillatorType = "sine", gain = 0.16) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + start);
      g.gain.setValueAtTime(0.001, now + start);
      g.gain.exponentialRampToValueAtTime(gain, now + start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    };

    if (sound === "Bark") {
      scheduleNote(420, 0, 0.11, "triangle", 0.22);
      scheduleNote(320, 0.12, 0.12, "triangle", 0.2);
      scheduleNote(420, 0.32, 0.11, "triangle", 0.22);
      scheduleNote(320, 0.44, 0.14, "triangle", 0.18);
    } else if (sound === "Radar") {
      [0, 0.22, 0.44, 0.66].forEach((t) => {
        scheduleNote(880, t, 0.14, "sine", 0.18);
        scheduleNote(1318, t + 0.06, 0.12, "sine", 0.14);
      });
    } else if (sound === "Chimes") {
      scheduleNote(523.25, 0, 0.35, "sine", 0.16);
      scheduleNote(659.25, 0.16, 0.38, "sine", 0.16);
      scheduleNote(783.99, 0.32, 0.45, "sine", 0.18);
      scheduleNote(1046.5, 0.48, 0.55, "sine", 0.15);
    } else if (sound === "Beacon") {
      scheduleNote(740, 0, 0.24, "sine", 0.2);
      scheduleNote(740, 0.36, 0.24, "sine", 0.2);
    } else {
      // Silk
      scheduleNote(587.33, 0, 0.4, "sine", 0.14);
      scheduleNote(739.99, 0.2, 0.45, "sine", 0.14);
      scheduleNote(880, 0.4, 0.5, "sine", 0.14);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // ignore audio playback restrictions
  }
}

function loadRegionConfig(): ClockRegionConfig {
  const autoTz = getDeviceTimeZone();
  if (typeof window === "undefined") {
    return { mode: "auto", timeZone: autoTz, cityLabel: extractCityLabel(autoTz) };
  }
  try {
    const raw = localStorage.getItem(CLOCK_REGION_KEY);
    if (!raw) {
      return { mode: "auto", timeZone: autoTz, cityLabel: extractCityLabel(autoTz) };
    }
    const parsed = JSON.parse(raw) as Partial<ClockRegionConfig>;
    if (parsed.mode === "manual" && typeof parsed.timeZone === "string" && parsed.timeZone) {
      return {
        mode: "manual",
        timeZone: parsed.timeZone,
        cityLabel: parsed.cityLabel || extractCityLabel(parsed.timeZone),
      };
    }
    return { mode: "auto", timeZone: autoTz, cityLabel: extractCityLabel(autoTz) };
  } catch {
    return { mode: "auto", timeZone: autoTz, cityLabel: extractCityLabel(autoTz) };
  }
}

function loadWorldClocks(defaultTz: string): WorldClockCity[] {
  if (typeof window === "undefined") {
    return [
      {
        id: "default-local",
        city: extractCityLabel(defaultTz),
        country: "",
        timeZone: defaultTz,
      },
    ];
  }
  try {
    const raw = localStorage.getItem(WORLD_CLOCKS_KEY);
    if (!raw) {
      return [
        {
          id: "bangkok-default",
          city: extractCityLabel(defaultTz),
          country: "Local",
          timeZone: defaultTz,
        },
      ];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c): c is WorldClockCity =>
        Boolean(c && typeof c.id === "string" && typeof c.city === "string" && typeof c.timeZone === "string")
    );
  } catch {
    return [];
  }
}

// Per user request: Alarms starts empty with zero preset alarms so users create their own
function loadAlarms(): ClockAlarmItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(ALARMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (a): a is ClockAlarmItem =>
        Boolean(
          a &&
            typeof a.id === "string" &&
            typeof a.hour === "number" &&
            typeof a.minute === "number"
        )
    );
  } catch {
    return [];
  }
}

function loadStopwatch(): ClockStopwatchState {
  const empty: ClockStopwatchState = {
    isRunning: false,
    accumulatedMs: 0,
    startedAtMs: null,
    laps: [],
  };
  if (typeof window === "undefined") return empty;
  try {
    const raw = localStorage.getItem(STOPWATCH_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<ClockStopwatchState>;
    return {
      isRunning: Boolean(parsed.isRunning),
      accumulatedMs: Number(parsed.accumulatedMs) || 0,
      startedAtMs: typeof parsed.startedAtMs === "number" ? parsed.startedAtMs : null,
      laps: Array.isArray(parsed.laps) ? parsed.laps : [],
    };
  } catch {
    return empty;
  }
}

function loadTimer(): ClockTimerState {
  const initial: ClockTimerState = {
    hours: 0,
    minutes: 5,
    seconds: 0,
    totalDurationMs: 5 * 60 * 1000,
    remainingMs: 5 * 60 * 1000,
    isRunning: false,
    endAtMs: null,
    label: "Timer",
    sound: "Radar",
  };
  if (typeof window === "undefined") return initial;
  try {
    const raw = localStorage.getItem(TIMER_KEY);
    if (!raw) return initial;
    const parsed = JSON.parse(raw) as Partial<ClockTimerState>;
    const isRunning = Boolean(parsed.isRunning) && typeof parsed.endAtMs === "number" && parsed.endAtMs > Date.now();
    const remainingMs = isRunning && typeof parsed.endAtMs === "number"
      ? Math.max(0, parsed.endAtMs - Date.now())
      : Math.max(0, Number(parsed.remainingMs) || 0);
    return {
      hours: Math.min(23, Math.max(0, Number(parsed.hours) || 0)),
      minutes: Math.min(59, Math.max(0, Number(parsed.minutes) || 0)),
      seconds: Math.min(59, Math.max(0, Number(parsed.seconds) || 0)),
      totalDurationMs: Number(parsed.totalDurationMs) || 5 * 60 * 1000,
      remainingMs,
      isRunning,
      endAtMs: isRunning && typeof parsed.endAtMs === "number" ? parsed.endAtMs : null,
      label: typeof parsed.label === "string" && parsed.label ? parsed.label : "Timer",
      sound: (parsed.sound as ClockAlarmSound) || "Radar",
    };
  } catch {
    return initial;
  }
}

export function useClock(hapticEnabled = true) {
  const [regionConfig, setRegionConfig] = useState<ClockRegionConfig>(loadRegionConfig);
  const [worldClocks, setWorldClocks] = useState<WorldClockCity[]>(() =>
    loadWorldClocks(loadRegionConfig().timeZone)
  );
  const [alarms, setAlarms] = useState<ClockAlarmItem[]>(loadAlarms);
  const [stopwatch, setStopwatch] = useState<ClockStopwatchState>(loadStopwatch);
  const [timer, setTimer] = useState<ClockTimerState>(loadTimer);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [activeAlert, setActiveAlert] = useState<ActiveClockAlert | null>(null);
  const [snoozedTargets, setSnoozedTargets] = useState<Array<{ alarmId: string; fireAtMs: number }>>([]);
  const firedAlarmMinuteRef = useRef<Set<string>>(new Set());

  // Sync live time every second normally, or high-frequency when stopwatch or active timer is running
  useEffect(() => {
    if (stopwatch.isRunning) {
      let raf = 0;
      const tick = () => {
        setNowMs(Date.now());
        raf = window.requestAnimationFrame(tick);
      };
      raf = window.requestAnimationFrame(tick);
      return () => window.cancelAnimationFrame(raf);
    }

    const intervalMs = timer.isRunning ? 200 : 1000;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [stopwatch.isRunning, timer.isRunning]);

  // Persist states
  useEffect(() => {
    try {
      localStorage.setItem(CLOCK_REGION_KEY, JSON.stringify(regionConfig));
    } catch {
      // ignore
    }
  }, [regionConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(WORLD_CLOCKS_KEY, JSON.stringify(worldClocks));
    } catch {
      // ignore
    }
  }, [worldClocks]);

  useEffect(() => {
    try {
      localStorage.setItem(ALARMS_KEY, JSON.stringify(alarms));
    } catch {
      // ignore
    }
  }, [alarms]);

  useEffect(() => {
    try {
      localStorage.setItem(STOPWATCH_KEY, JSON.stringify(stopwatch));
    } catch {
      // ignore
    }
  }, [stopwatch]);

  useEffect(() => {
    try {
      localStorage.setItem(TIMER_KEY, JSON.stringify(timer));
    } catch {
      // ignore
    }
  }, [timer]);

  // Effective timezone (if auto, dynamically resolves device tz)
  const effectiveTimeZone =
    regionConfig.mode === "auto" ? getDeviceTimeZone() : regionConfig.timeZone;

  const currentDate = useMemo(() => new Date(nowMs), [nowMs]);
  const zonedNow = useMemo(
    () => getZonedTimeParts(currentDate, effectiveTimeZone),
    [currentDate, effectiveTimeZone]
  );

  // Monitor Timer expiration
  useEffect(() => {
    if (!timer.isRunning || timer.endAtMs === null) return;
    if (nowMs >= timer.endAtMs) {
      setTimer((prev) => ({
        ...prev,
        isRunning: false,
        endAtMs: null,
        remainingMs: 0,
      }));
      playClockTone(timer.sound);
      if (hapticEnabled && "vibrate" in navigator) {
        try {
          navigator.vibrate?.([120, 80, 120]);
        } catch {
          // ignore
        }
      }
      setActiveAlert({
        id: `timer-${Date.now()}`,
        kind: "timer",
        title: timer.label || "Timer",
        subtitle: "Time's up",
        sound: timer.sound,
      });
    }
  }, [nowMs, timer.isRunning, timer.endAtMs, timer.sound, timer.label, hapticEnabled]);

  // Monitor Alarms (both scheduled and snoozed)
  useEffect(() => {
    const minuteKey = `${zonedNow.isoDate}-${zonedNow.hour}:${zonedNow.minute}`;

    // Check snoozed triggers first
    const dueSnooze = snoozedTargets.find((s) => nowMs >= s.fireAtMs);
    if (dueSnooze) {
      setSnoozedTargets((prev) => prev.filter((s) => s.alarmId !== dueSnooze.alarmId));
      const alarm = alarms.find((a) => a.id === dueSnooze.alarmId);
      if (alarm) {
        playClockTone(alarm.sound);
        setActiveAlert({
          id: `alarm-snooze-${Date.now()}`,
          kind: "alarm",
          title: alarm.label || "Alarm",
          subtitle: `${String(alarm.hour).padStart(2, "0")}:${String(alarm.minute).padStart(2, "0")}`,
          alarmId: alarm.id,
          canSnooze: alarm.snooze,
          snoozeMinutes: alarm.snoozeDurationMin,
          sound: alarm.sound,
        });
      }
      return;
    }

    if (zonedNow.second > 2) return;

    for (const alarm of alarms) {
      if (!alarm.enabled) continue;
      if (alarm.hour !== zonedNow.hour || alarm.minute !== zonedNow.minute) continue;
      if (
        alarm.repeatDays.length > 0 &&
        !alarm.repeatDays.includes(zonedNow.weekdayIndex)
      ) {
        continue;
      }
      const dedupeKey = `${alarm.id}@${minuteKey}`;
      if (firedAlarmMinuteRef.current.has(dedupeKey)) continue;
      firedAlarmMinuteRef.current.add(dedupeKey);

      if (alarm.repeatDays.length === 0) {
        setAlarms((prev) =>
          prev.map((a) => (a.id === alarm.id ? { ...a, enabled: false } : a))
        );
      }

      playClockTone(alarm.sound);
      if (hapticEnabled && "vibrate" in navigator) {
        try {
          navigator.vibrate?.([140, 80, 140]);
        } catch {
          // ignore
        }
      }
      setActiveAlert({
        id: dedupeKey,
        kind: "alarm",
        title: alarm.label || "Alarm",
        subtitle: `${String(alarm.hour).padStart(2, "0")}:${String(alarm.minute).padStart(2, "0")}`,
        alarmId: alarm.id,
        canSnooze: alarm.snooze,
        snoozeMinutes: alarm.snoozeDurationMin,
        sound: alarm.sound,
      });
    }
  }, [zonedNow, alarms, snoozedTargets, nowMs, hapticEnabled]);

  // Actions
  const setClockRegionAuto = useCallback(() => {
    const autoTz = getDeviceTimeZone();
    setRegionConfig({
      mode: "auto",
      timeZone: autoTz,
      cityLabel: extractCityLabel(autoTz),
    });
  }, []);

  const setClockRegionManual = useCallback((timeZone: string, cityLabel?: string) => {
    setRegionConfig({
      mode: "manual",
      timeZone,
      cityLabel: cityLabel || extractCityLabel(timeZone),
    });
  }, []);

  const addWorldClock = useCallback((cityOpt: GlobalCityOption) => {
    setWorldClocks((prev) => {
      if (prev.some((c) => c.timeZone === cityOpt.timeZone && c.city === cityOpt.city)) {
        return prev;
      }
      return [
        ...prev,
        {
          id: `wc-${cityOpt.id}-${Date.now()}`,
          city: cityOpt.city,
          country: cityOpt.country,
          timeZone: cityOpt.timeZone,
        },
      ];
    });
  }, []);

  const removeWorldClock = useCallback((id: string) => {
    setWorldClocks((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const addAlarm = useCallback(
    (payload: Omit<ClockAlarmItem, "id" | "enabled">) => {
      const next: ClockAlarmItem = {
        ...payload,
        id: `alarm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        enabled: true,
      };
      setAlarms((prev) =>
        [...prev, next].sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute))
      );
      return next;
    },
    []
  );

  const updateAlarm = useCallback(
    (id: string, patch: Partial<ClockAlarmItem>) => {
      setAlarms((prev) =>
        prev
          .map((a) => (a.id === id ? { ...a, ...patch } : a))
          .sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute))
      );
    },
    []
  );

  const toggleAlarm = useCallback((id: string) => {
    setAlarms((prev) =>
      prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a))
    );
  }, []);

  const deleteAlarm = useCallback((id: string) => {
    setAlarms((prev) => prev.filter((a) => a.id !== id));
  }, []);

  // Refs for synchronous command execution (avoids stale closures in WS callbacks)
  const regionConfigRef = useRef(regionConfig);
  const effectiveTimeZoneRef = useRef(effectiveTimeZone);
  const worldClocksRef = useRef(worldClocks);
  const alarmsRef = useRef(alarms);
  const stopwatchRef = useRef(stopwatch);
  const timerRef = useRef(timer);
  const activeAlertRef = useRef(activeAlert);

  useEffect(() => {
    regionConfigRef.current = regionConfig;
    effectiveTimeZoneRef.current = effectiveTimeZone;
    worldClocksRef.current = worldClocks;
    alarmsRef.current = alarms;
    stopwatchRef.current = stopwatch;
    timerRef.current = timer;
    activeAlertRef.current = activeAlert;
  }, [regionConfig, effectiveTimeZone, worldClocks, alarms, stopwatch, timer, activeAlert]);

  const startStopwatch = useCallback(() => {
    const now = Date.now();
    setStopwatch((prev) => {
      if (prev.isRunning && prev.startedAtMs !== null) return prev;
      return {
        ...prev,
        isRunning: true,
        startedAtMs: now,
      };
    });
  }, []);

  const stopStopwatch = useCallback(() => {
    const now = Date.now();
    setStopwatch((prev) => {
      if (!prev.isRunning || prev.startedAtMs === null) return prev;
      return {
        ...prev,
        isRunning: false,
        accumulatedMs: prev.accumulatedMs + Math.max(0, now - prev.startedAtMs),
        startedAtMs: null,
      };
    });
  }, []);

  const lapStopwatch = useCallback(() => {
    const now = Date.now();
    setStopwatch((prev) => {
      if (!prev.isRunning || prev.startedAtMs === null) return prev;
      const totalMs = prev.accumulatedMs + Math.max(0, now - prev.startedAtMs);
      const prevTotal = prev.laps.length > 0 ? prev.laps[0].totalMs : 0;
      const nextLap = {
        lapNumber: prev.laps.length + 1,
        lapMs: Math.max(0, totalMs - prevTotal),
        totalMs,
      };
      return {
        ...prev,
        laps: [nextLap, ...prev.laps],
      };
    });
  }, []);

  const resetStopwatch = useCallback(() => {
    setStopwatch({
      isRunning: false,
      accumulatedMs: 0,
      startedAtMs: null,
      laps: [],
    });
  }, []);

  const toggleStopwatch = useCallback(() => {
    const now = Date.now();
    setStopwatch((prev) => {
      if (prev.isRunning && prev.startedAtMs !== null) {
        return {
          ...prev,
          isRunning: false,
          accumulatedMs: prev.accumulatedMs + Math.max(0, now - prev.startedAtMs),
          startedAtMs: null,
        };
      }
      return {
        ...prev,
        isRunning: true,
        startedAtMs: now,
      };
    });
  }, []);

  const lapOrResetStopwatch = useCallback(() => {
    const now = Date.now();
    setStopwatch((prev) => {
      if (prev.isRunning && prev.startedAtMs !== null) {
        const totalMs = prev.accumulatedMs + Math.max(0, now - prev.startedAtMs);
        const prevTotal = prev.laps.length > 0 ? prev.laps[0].totalMs : 0;
        const nextLap = {
          lapNumber: prev.laps.length + 1,
          lapMs: Math.max(0, totalMs - prevTotal),
          totalMs,
        };
        return {
          ...prev,
          laps: [nextLap, ...prev.laps],
        };
      }
      return {
        isRunning: false,
        accumulatedMs: 0,
        startedAtMs: null,
        laps: [],
      };
    });
  }, []);

  const currentStopwatchMs =
    stopwatch.isRunning && stopwatch.startedAtMs !== null
      ? stopwatch.accumulatedMs + Math.max(0, nowMs - stopwatch.startedAtMs)
      : stopwatch.accumulatedMs;

  // Timer controls
  const effectiveTimerRemainingMs =
    timer.isRunning && timer.endAtMs !== null
      ? Math.max(0, timer.endAtMs - nowMs)
      : timer.remainingMs;

  const setTimerPickerDuration = useCallback(
    (hours: number, minutes: number, seconds: number) => {
      const totalMs = ((hours * 3600 + minutes * 60 + seconds) * 1000) || 1000;
      setTimer((prev) => ({
        ...prev,
        hours,
        minutes,
        seconds,
        totalDurationMs: totalMs,
        remainingMs: totalMs,
        isRunning: false,
        endAtMs: null,
      }));
    },
    []
  );

  const startTimer = useCallback(
    (
      customHours?: number,
      customMinutes?: number,
      customSeconds?: number,
      customLabel?: string,
      customSound?: ClockAlarmSound
    ) => {
      const now = Date.now();
      setTimer((prev) => {
        const h = customHours ?? prev.hours;
        const m = customMinutes ?? prev.minutes;
        const s = customSeconds ?? prev.seconds;
        const pickedMs = (h * 3600 + m * 60 + s) * 1000;
        const duration =
          prev.remainingMs > 0 &&
          prev.endAtMs === null &&
          customHours === undefined &&
          customMinutes === undefined &&
          customSeconds === undefined
            ? prev.remainingMs
            : pickedMs > 0
              ? pickedMs
              : 60_000;
        const total =
          pickedMs > 0 ? pickedMs : prev.totalDurationMs > 0 ? prev.totalDurationMs : 60_000;
        return {
          ...prev,
          hours: h,
          minutes: m,
          seconds: s,
          totalDurationMs: total,
          remainingMs: duration,
          isRunning: true,
          endAtMs: now + duration,
          label: customLabel?.trim() || prev.label || "Timer",
          sound: customSound || prev.sound,
        };
      });
    },
    []
  );

  const pauseTimer = useCallback(() => {
    const now = Date.now();
    setTimer((prev) => {
      if (!prev.isRunning || prev.endAtMs === null) return prev;
      return {
        ...prev,
        isRunning: false,
        remainingMs: Math.max(0, prev.endAtMs - now),
        endAtMs: null,
      };
    });
  }, []);

  const resumeTimer = useCallback(() => {
    const now = Date.now();
    setTimer((prev) => {
      if (prev.isRunning) return prev;
      const dur = prev.remainingMs > 0 ? prev.remainingMs : prev.totalDurationMs || 60_000;
      return {
        ...prev,
        isRunning: true,
        remainingMs: dur,
        endAtMs: now + dur,
      };
    });
  }, []);

  const pauseOrResumeTimer = useCallback(() => {
    const now = Date.now();
    setTimer((prev) => {
      if (prev.isRunning && prev.endAtMs !== null) {
        return {
          ...prev,
          isRunning: false,
          remainingMs: Math.max(0, prev.endAtMs - now),
          endAtMs: null,
        };
      }
      const dur = prev.remainingMs > 0 ? prev.remainingMs : prev.totalDurationMs || 60_000;
      return {
        ...prev,
        isRunning: true,
        remainingMs: dur,
        endAtMs: now + dur,
      };
    });
  }, []);

  const cancelTimer = useCallback(() => {
    setTimer((prev) => {
      const total = (prev.hours * 3600 + prev.minutes * 60 + prev.seconds) * 1000;
      return {
        ...prev,
        isRunning: false,
        endAtMs: null,
        remainingMs: total,
        totalDurationMs: total,
      };
    });
  }, []);

  const setTimerSound = useCallback((sound: ClockAlarmSound) => {
    setTimer((prev) => ({ ...prev, sound }));
  }, []);

  const dismissActiveAlert = useCallback(() => {
    setActiveAlert(null);
  }, []);

  const snoozeActiveAlert = useCallback(() => {
    const current = activeAlertRef.current;
    if (!current?.alarmId) {
      setActiveAlert(null);
      return;
    }
    const mins = current.snoozeMinutes || 9;
    setSnoozedTargets((prev) => [
      ...prev.filter((s) => s.alarmId !== current.alarmId),
      { alarmId: current.alarmId!, fireAtMs: Date.now() + mins * 60_000 },
    ]);
    setActiveAlert(null);
  }, []);

  const executeClockCommand = useCallback(
    (
      cmd: ClockCommandPayload,
      language: SpokenLanguage = "th"
    ): {
      success: boolean;
      action: string;
      message: string;
      recommendedTab: ClockTabId;
      data?: Record<string, unknown>;
    } => {
      const isThai = language === "th";
      const now = Date.now();

      switch (cmd.action) {
        case "timer_start": {
          const rawH = Math.max(0, Math.floor(Number(cmd.hours || 0)));
          const rawM = Math.max(0, Math.floor(Number(cmd.minutes || 0)));
          const rawS = Math.max(0, Math.floor(Number(cmd.seconds || 0)));
          const totalSec = rawH * 3600 + rawM * 60 + rawS;
          const normalizedH = totalSec > 0 ? Math.min(23, Math.floor(totalSec / 3600)) : undefined;
          const normalizedM = totalSec > 0 ? Math.floor((totalSec % 3600) / 60) : undefined;
          const normalizedS = totalSec > 0 ? totalSec % 60 : undefined;
          const validSound =
            cmd.sound && ["Bark", "Radar", "Chimes", "Beacon", "Silk"].includes(cmd.sound)
              ? cmd.sound
              : undefined;

          startTimer(normalizedH, normalizedM, normalizedS, cmd.label, validSound);
          const effectiveMs =
            totalSec > 0
              ? totalSec * 1000
              : timerRef.current.remainingMs > 0
                ? timerRef.current.remainingMs
                : (timerRef.current.hours * 3600 +
                    timerRef.current.minutes * 60 +
                    timerRef.current.seconds) *
                  1000;
          const formatted = formatTimerRemaining(effectiveMs || 60_000);
          return {
            success: true,
            action: "timer_start",
            recommendedTab: "timers",
            message: isThai
              ? `เริ่มจับเวลาถอยหลัง ${formatted} ให้แล้วครับ`
              : `Started countdown timer for ${formatted}.`,
            data: { durationFormatted: formatted, totalMs: effectiveMs },
          };
        }

        case "timer_pause": {
          const t = timerRef.current;
          const rem =
            t.isRunning && t.endAtMs !== null
              ? Math.max(0, t.endAtMs - now)
              : t.remainingMs;
          if (!t.isRunning) {
            return {
              success: true,
              action: "timer_pause",
              recommendedTab: "timers",
              message: isThai
                ? "ตัวจับเวลาถอยหลังไม่ได้กำลังทำงานอยู่ครับ"
                : "No countdown timer is currently running.",
              data: { remainingFormatted: formatTimerRemaining(rem), isRunning: false },
            };
          }
          pauseTimer();
          return {
            success: true,
            action: "timer_pause",
            recommendedTab: "timers",
            message: isThai
              ? `พักตัวจับเวลาถอยหลังไว้ที่ ${formatTimerRemaining(rem)} แล้วครับ`
              : `Paused the timer at ${formatTimerRemaining(rem)}.`,
            data: { remainingFormatted: formatTimerRemaining(rem), isRunning: false },
          };
        }

        case "timer_resume": {
          resumeTimer();
          const t = timerRef.current;
          const rem = t.remainingMs > 0 ? t.remainingMs : t.totalDurationMs;
          return {
            success: true,
            action: "timer_resume",
            recommendedTab: "timers",
            message: isThai
              ? `จับเวลาถอยหลังต่อจาก ${formatTimerRemaining(rem)} แล้วครับ`
              : `Resumed the timer with ${formatTimerRemaining(rem)} remaining.`,
            data: { remainingFormatted: formatTimerRemaining(rem), isRunning: true },
          };
        }

        case "timer_cancel": {
          const t = timerRef.current;
          const sw = stopwatchRef.current;
          const hasActiveTimer = t.isRunning || (t.remainingMs > 0 && t.remainingMs < t.totalDurationMs);
          if (!hasActiveTimer && (sw.isRunning || sw.accumulatedMs > 0)) {
            resetStopwatch();
            return {
              success: true,
              action: "stopwatch_reset",
              recommendedTab: "stopwatch",
              message: isThai ? "รีเซ็ตนาฬิกาจับเวลาให้แล้วครับ" : "Reset the stopwatch.",
              data: { resetTarget: "stopwatch" },
            };
          }
          cancelTimer();
          return {
            success: true,
            action: "timer_cancel",
            recommendedTab: "timers",
            message: isThai ? "ยกเลิกตัวจับเวลาถอยหลังแล้วครับ" : "Cancelled the timer.",
            data: { resetTarget: "timer" },
          };
        }

        case "timer_status": {
          const t = timerRef.current;
          const rem =
            t.isRunning && t.endAtMs !== null
              ? Math.max(0, t.endAtMs - now)
              : t.remainingMs;
          const formatted = formatTimerRemaining(rem);
          return {
            success: true,
            action: "timer_status",
            recommendedTab: "timers",
            message: t.isRunning
              ? isThai
                ? `ตัวจับเวลาเหลืออีก ${formatted} ครับ`
                : `Timer has ${formatted} remaining.`
              : isThai
                ? `ตัวจับเวลาถูกพักไว้ที่ ${formatted} ครับ`
                : `Timer is currently paused at ${formatted}.`,
            data: {
              isRunning: t.isRunning,
              remainingMs: rem,
              remainingFormatted: formatted,
            },
          };
        }

        case "timer_set_sound": {
          const sound = cmd.sound;
          if (sound && ["Bark", "Radar", "Chimes", "Beacon", "Silk"].includes(sound)) {
            setTimerSound(sound);
            return {
              success: true,
              action: "timer_set_sound",
              recommendedTab: "timers",
              message: isThai
                ? `เปลี่ยนเสียงเตือนจับเวลาเป็น ${sound} แล้วครับ`
                : `Changed timer sound to ${sound}.`,
              data: { sound },
            };
          }
          return {
            success: false,
            action: "timer_set_sound",
            recommendedTab: "timers",
            message: isThai ? "ไม่พบเสียงเตือนที่เลือกครับ" : "Unknown timer sound.",
          };
        }

        case "stopwatch_start": {
          startStopwatch();
          return {
            success: true,
            action: "stopwatch_start",
            recommendedTab: "stopwatch",
            message: isThai ? "เริ่มจับเวลาเดินหน้าให้แล้วครับ" : "Started the stopwatch.",
            data: { isRunning: true },
          };
        }

        case "stopwatch_stop": {
          const sw = stopwatchRef.current;
          const t = timerRef.current;
          if (!sw.isRunning && t.isRunning) {
            const rem = t.endAtMs ? Math.max(0, t.endAtMs - now) : t.remainingMs;
            pauseTimer();
            return {
              success: true,
              action: "timer_pause",
              recommendedTab: "timers",
              message: isThai
                ? `พักตัวจับเวลาถอยหลังไว้ที่ ${formatTimerRemaining(rem)} แล้วครับ`
                : `Paused the timer at ${formatTimerRemaining(rem)}.`,
              data: { stoppedTarget: "timer", remainingFormatted: formatTimerRemaining(rem) },
            };
          }
          const elapsed =
            sw.isRunning && sw.startedAtMs !== null
              ? sw.accumulatedMs + Math.max(0, now - sw.startedAtMs)
              : sw.accumulatedMs;
          stopStopwatch();
          const formatted = formatStopwatchMs(elapsed);
          return {
            success: true,
            action: "stopwatch_stop",
            recommendedTab: "stopwatch",
            message: isThai
              ? `หยุดจับเวลาไว้ที่ ${formatted} แล้วครับ`
              : `Stopped the stopwatch at ${formatted}.`,
            data: { stoppedTarget: "stopwatch", elapsedMs: elapsed, elapsedFormatted: formatted },
          };
        }

        case "stopwatch_lap": {
          const sw = stopwatchRef.current;
          if (!sw.isRunning || sw.startedAtMs === null) {
            return {
              success: false,
              action: "stopwatch_lap",
              recommendedTab: "stopwatch",
              message: isThai
                ? "นาฬิกาจับเวลายังไม่ได้เดินครับ กรุณาเริ่มจับเวลาก่อนนะ"
                : "The stopwatch is not running yet.",
            };
          }
          const totalMs = sw.accumulatedMs + Math.max(0, now - sw.startedAtMs);
          const nextNum = sw.laps.length + 1;
          lapStopwatch();
          const formatted = formatStopwatchMs(totalMs);
          return {
            success: true,
            action: "stopwatch_lap",
            recommendedTab: "stopwatch",
            message: isThai
              ? `บันทึกรอบที่ ${nextNum} ที่เวลา ${formatted} แล้วครับ`
              : `Recorded Lap ${nextNum} at ${formatted}.`,
            data: { lapNumber: nextNum, totalFormatted: formatted },
          };
        }

        case "stopwatch_reset": {
          resetStopwatch();
          return {
            success: true,
            action: "stopwatch_reset",
            recommendedTab: "stopwatch",
            message: isThai ? "รีเซ็ตนาฬิกาจับเวลาเป็นศูนย์แล้วครับ" : "Stopwatch reset to zero.",
          };
        }

        case "stopwatch_status": {
          const sw = stopwatchRef.current;
          const elapsed =
            sw.isRunning && sw.startedAtMs !== null
              ? sw.accumulatedMs + Math.max(0, now - sw.startedAtMs)
              : sw.accumulatedMs;
          const formatted = formatStopwatchMs(elapsed);
          return {
            success: true,
            action: "stopwatch_status",
            recommendedTab: "stopwatch",
            message: isThai
              ? `นาฬิกาจับเวลาอยู่ที่ ${formatted}${sw.laps.length > 0 ? ` (${sw.laps.length} รอบ)` : ""} ครับ`
              : `Stopwatch is at ${formatted}${sw.laps.length > 0 ? ` with ${sw.laps.length} laps` : ""}.`,
            data: {
              isRunning: sw.isRunning,
              elapsedMs: elapsed,
              elapsedFormatted: formatted,
              lapsCount: sw.laps.length,
            },
          };
        }

        case "alarm_create": {
          const h = Math.max(0, Math.min(23, Math.floor(Number(cmd.hour ?? 7))));
          const m = Math.max(0, Math.min(59, Math.floor(Number(cmd.minute ?? 0))));
          const repeatDays = Array.isArray(cmd.repeatDays)
            ? cmd.repeatDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
            : [];
          const sound =
            cmd.sound && ["Bark", "Radar", "Chimes", "Beacon", "Silk"].includes(cmd.sound)
              ? cmd.sound
              : "Radar";
          const created = addAlarm({
            hour: h,
            minute: m,
            label: cmd.label?.trim() || "Alarm",
            repeatDays,
            sound,
            snooze: true,
            snoozeDurationMin: 9,
          });
          const hhmm = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
          return {
            success: true,
            action: "alarm_create",
            recommendedTab: "alarms",
            message: isThai
              ? `ตั้งปลุกเวลา ${hhmm} ให้เรียบร้อยแล้วครับ`
              : `Set an alarm for ${hhmm}.`,
            data: { alarm: created, time: hhmm },
          };
        }

        case "alarm_toggle": {
          const list = alarmsRef.current;
          if (list.length === 0) {
            return {
              success: false,
              action: "alarm_toggle",
              recommendedTab: "alarms",
              message: isThai ? "ยังไม่มีนาฬิกาปลุกที่ตั้งไว้ครับ" : "You have no alarms set.",
            };
          }
          const targetEnabled = typeof cmd.enabled === "boolean" ? cmd.enabled : undefined;
          const matching = list.filter((a) => {
            const matchesTime =
              typeof cmd.hour === "number"
                ? a.hour === cmd.hour && (typeof cmd.minute !== "number" || a.minute === cmd.minute)
                : true;
            const matchesLabel = cmd.label
              ? a.label.toLowerCase().includes(cmd.label.toLowerCase())
              : true;
            return matchesTime && matchesLabel;
          });
          const targets = matching.length > 0 ? matching : [list[0]];
          targets.forEach((a) => {
            updateAlarm(a.id, {
              enabled: targetEnabled !== undefined ? targetEnabled : !a.enabled,
            });
          });
          return {
            success: true,
            action: "alarm_toggle",
            recommendedTab: "alarms",
            message:
              targetEnabled === false
                ? isThai
                  ? `ปิดนาฬิกาปลุก ${targets.length} รายการแล้วครับ`
                  : `Turned off ${targets.length} alarm(s).`
                : isThai
                  ? `เปิดนาฬิกาปลุก ${targets.length} รายการแล้วครับ`
                  : `Turned on ${targets.length} alarm(s).`,
          };
        }

        case "alarm_delete": {
          const list = alarmsRef.current;
          if (list.length === 0) {
            return {
              success: false,
              action: "alarm_delete",
              recommendedTab: "alarms",
              message: isThai ? "ไม่มีนาฬิกาปลุกให้ลบครับ" : "There are no alarms to delete.",
            };
          }
          const matching = list.filter((a) => {
            const matchesTime =
              typeof cmd.hour === "number"
                ? a.hour === cmd.hour && (typeof cmd.minute !== "number" || a.minute === cmd.minute)
                : true;
            const matchesLabel = cmd.label
              ? a.label.toLowerCase().includes(cmd.label.toLowerCase())
              : true;
            return matchesTime && matchesLabel;
          });
          const targets = matching.length > 0 ? matching : [list[list.length - 1]];
          targets.forEach((a) => deleteAlarm(a.id));
          return {
            success: true,
            action: "alarm_delete",
            recommendedTab: "alarms",
            message: isThai
              ? `ลบนาฬิกาปลุก ${targets.length} รายการแล้วครับ`
              : `Deleted ${targets.length} alarm(s).`,
          };
        }

        case "alarm_list": {
          const list = alarmsRef.current;
          const summary = list.map(
            (a) =>
              `${String(a.hour).padStart(2, "0")}:${String(a.minute).padStart(2, "0")} (${
                a.enabled ? "on" : "off"
              })`
          );
          return {
            success: true,
            action: "alarm_list",
            recommendedTab: "alarms",
            message:
              list.length === 0
                ? isThai
                  ? "ตอนนี้ยังไม่มีนาฬิกาปลุกที่ตั้งไว้ครับ"
                  : "You don't have any alarms yet."
                : isThai
                  ? `มีนาฬิกาปลุก ${list.length} รายการ ได้แก่ ${summary.join(", ")} ครับ`
                  : `You have ${list.length} alarm(s): ${summary.join(", ")}.`,
            data: { alarms: list },
          };
        }

        case "alarm_dismiss": {
          if (activeAlertRef.current) {
            dismissActiveAlert();
            return {
              success: true,
              action: "alarm_dismiss",
              recommendedTab: "alarms",
              message: isThai ? "ปิดเสียงปลุกแล้วครับ" : "Dismissed the alert.",
            };
          }
          // If no ringing alert, disable any enabled alarm
          const enabledAlarms = alarmsRef.current.filter((a) => a.enabled);
          if (enabledAlarms.length > 0) {
            enabledAlarms.forEach((a) => updateAlarm(a.id, { enabled: false }));
            return {
              success: true,
              action: "alarm_dismiss",
              recommendedTab: "alarms",
              message: isThai ? "ปิดนาฬิกาปลุกที่เปิดอยู่แล้วครับ" : "Turned off active alarms.",
            };
          }
          return {
            success: true,
            action: "alarm_dismiss",
            recommendedTab: "alarms",
            message: isThai ? "ไม่มีเสียงเตือนที่กำลังดังอยู่ครับ" : "No alert is currently ringing.",
          };
        }

        case "alarm_snooze": {
          if (!activeAlertRef.current) {
            return {
              success: false,
              action: "alarm_snooze",
              recommendedTab: "alarms",
              message: isThai ? "ไม่มีเสียงปลุกที่กำลังดังอยู่ครับ" : "No alarm is currently ringing.",
            };
          }
          snoozeActiveAlert();
          return {
            success: true,
            action: "alarm_snooze",
            recommendedTab: "alarms",
            message: isThai ? "เลื่อนปลุกให้อีก 9 นาทีแล้วครับ" : "Snoozed the alarm for 9 minutes.",
          };
        }

        case "world_clock_add": {
          const query = cmd.city || cmd.timeZone || "";
          const found = findCityInCatalog(query);
          if (!found) {
            return {
              success: false,
              action: "world_clock_add",
              recommendedTab: "world",
              message: isThai
                ? `ไม่พบเมือง ${query || "ที่ระบุ"} ในรายการเวลาโลกครับ`
                : `I couldn't find ${query || "that city"} in World Clock.`,
            };
          }
          addWorldClock(found);
          const cityTime = getZonedTimeParts(new Date(), found.timeZone).hhmm;
          return {
            success: true,
            action: "world_clock_add",
            recommendedTab: "world",
            message: isThai
              ? `เพิ่ม ${found.city} ลงในเวลาโลกแล้วครับ ตอนนี้เวลา ${cityTime} น.`
              : `Added ${found.city} to World Clock. It's currently ${cityTime} there.`,
            data: { city: found.city, timeZone: found.timeZone, time: cityTime },
          };
        }

        case "world_clock_remove": {
          const query = (cmd.city || cmd.timeZone || "").toLowerCase();
          const found = worldClocksRef.current.find(
            (w) =>
              w.city.toLowerCase().includes(query) ||
              w.timeZone.toLowerCase().includes(query)
          );
          if (!found) {
            return {
              success: false,
              action: "world_clock_remove",
              recommendedTab: "world",
              message: isThai ? "ไม่พบเมืองดังกล่าวในรายการเวลาโลกครับ" : "City not found in your World Clocks.",
            };
          }
          removeWorldClock(found.id);
          return {
            success: true,
            action: "world_clock_remove",
            recommendedTab: "world",
            message: isThai
              ? `ลบ ${found.city} ออกจากเวลาโลกแล้วครับ`
              : `Removed ${found.city} from World Clock.`,
          };
        }

        case "world_clock_time": {
          const query = (cmd.city || cmd.timeZone || "").trim();
          if (query) {
            const cityOpt = findCityInCatalog(query);
            if (cityOpt) {
              const parts = getZonedTimeParts(new Date(), cityOpt.timeZone);
              return {
                success: true,
                action: "world_clock_time",
                recommendedTab: "world",
                message: isThai
                  ? `ตอนนี้ที่ ${cityOpt.city} เวลา ${parts.hhmm} (${parts.dateLabel}) ครับ`
                  : `It is currently ${parts.hhmm} in ${cityOpt.city} (${parts.dateLabel}).`,
                data: { city: cityOpt.city, time: parts.hhmm, dateLabel: parts.dateLabel },
              };
            }
          }
          const localTz = effectiveTimeZoneRef.current;
          const localCity = regionConfigRef.current.cityLabel || extractCityLabel(localTz);
          const localParts = getZonedTimeParts(new Date(), localTz);
          return {
            success: true,
            action: "world_clock_time",
            recommendedTab: "world",
            message: isThai
              ? `ตอนนี้ที่ ${localCity} เวลา ${localParts.hhmm} (${localParts.dateLabel}) ครับ`
              : `It is currently ${localParts.hhmm} in ${localCity} (${localParts.dateLabel}).`,
            data: { city: localCity, time: localParts.hhmm, dateLabel: localParts.dateLabel },
          };
        }

        default:
          return {
            success: false,
            action: String(cmd.action),
            recommendedTab: "world",
            message: isThai ? "ไม่รองรับคำสั่งนาฬิกานี้ครับ" : "Unsupported clock action.",
          };
      }
    },
    [
      addAlarm,
      addWorldClock,
      cancelTimer,
      deleteAlarm,
      dismissActiveAlert,
      lapStopwatch,
      pauseTimer,
      removeWorldClock,
      resetStopwatch,
      resumeTimer,
      setTimerSound,
      snoozeActiveAlert,
      startStopwatch,
      startTimer,
      stopStopwatch,
      updateAlarm,
    ]
  );

  return {
    regionConfig: {
      ...regionConfig,
      timeZone: effectiveTimeZone,
      cityLabel:
        regionConfig.mode === "auto"
          ? extractCityLabel(effectiveTimeZone)
          : regionConfig.cityLabel,
    },
    currentDate,
    zonedNow,
    worldClocks,
    alarms,
    stopwatch,
    currentStopwatchMs,
    timer,
    effectiveTimerRemainingMs,
    activeAlert,
    setClockRegionAuto,
    setClockRegionManual,
    addWorldClock,
    removeWorldClock,
    addAlarm,
    updateAlarm,
    toggleAlarm,
    deleteAlarm,
    startStopwatch,
    stopStopwatch,
    lapStopwatch,
    resetStopwatch,
    toggleStopwatch,
    lapOrResetStopwatch,
    setTimerPickerDuration,
    startTimer,
    pauseTimer,
    resumeTimer,
    pauseOrResumeTimer,
    cancelTimer,
    setTimerSound,
    dismissActiveAlert,
    snoozeActiveAlert,
    executeClockCommand,
  };
}
