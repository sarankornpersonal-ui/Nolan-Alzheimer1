import crypto from "crypto";
import fs from "fs";
import path from "path";

export type CalendarRepeatOption = "never" | "daily" | "weekly" | "monthly" | "yearly";
export type CalendarAlertOption = "none" | "5m" | "at_time" | "15m" | "1h" | "1d";
export type CalendarTravelOption = "none" | "15m" | "30m" | "1h";

export interface CalendarCategory {
  id: string;
  name: string;
  color: string;
  visible: boolean;
  isSystem?: boolean;
  subtitle?: string;
}

export interface CalendarEventRecord {
  id: string;
  title: string;
  startDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endDate: string;   // YYYY-MM-DD
  endTime: string;   // HH:mm
  allDay: boolean;
  repeat: CalendarRepeatOption;
  location?: string;
  alert: CalendarAlertOption;
  travelTime: CalendarTravelOption;
  notes?: string;
  calendarId?: string;
  color?: string;
  isHoliday?: boolean;
  createdBy?: "user" | "nolan" | "system";
  createdAt: string;
  updatedAt: string;
}

export const THAI_HOLIDAYS_CALENDAR_ID = "thai-holidays";

const DEFAULT_THAI_HOLIDAYS_CALENDAR: CalendarCategory = {
  id: THAI_HOLIDAYS_CALENDAR_ID,
  name: "วันหยุดไทย",
  color: "#007AFF",
  visible: true,
  isSystem: true,
  subtitle: "Subscribed",
};

const DATA_DIR = path.resolve(process.cwd(), ".data");
const CALENDAR_FILE = path.join(DATA_DIR, "calendar-events.json");

let eventsStore: CalendarEventRecord[] = [];
let calendarsStore: CalendarCategory[] = [{ ...DEFAULT_THAI_HOLIDAYS_CALENDAR }];

function ensureThaiHolidaysCalendar(list: CalendarCategory[]): CalendarCategory[] {
  const existing = list.find((c) => c.id === THAI_HOLIDAYS_CALENDAR_ID);
  const userCalendars = list.filter((c) => c.id !== THAI_HOLIDAYS_CALENDAR_ID);
  const thaiCal: CalendarCategory = existing
    ? {
        ...DEFAULT_THAI_HOLIDAYS_CALENDAR,
        color: existing.color || DEFAULT_THAI_HOLIDAYS_CALENDAR.color,
        visible: typeof existing.visible === "boolean" ? existing.visible : true,
      }
    : { ...DEFAULT_THAI_HOLIDAYS_CALENDAR };
  return [thaiCal, ...userCalendars];
}

function loadEventsFromDisk() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(CALENDAR_FILE)) {
      const raw = fs.readFileSync(CALENDAR_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.events)) {
        eventsStore = parsed.events.filter(
          (e: any) =>
            e &&
            typeof e.id === "string" &&
            typeof e.title === "string" &&
            typeof e.startDate === "string" &&
            !e.isHoliday
        );
      }
      if (Array.isArray(parsed?.calendars)) {
        const validCals = parsed.calendars.filter(
          (c: any) =>
            c &&
            typeof c.id === "string" &&
            typeof c.name === "string" &&
            typeof c.color === "string"
        );
        calendarsStore = ensureThaiHolidaysCalendar(validCals);
      } else {
        calendarsStore = [{ ...DEFAULT_THAI_HOLIDAYS_CALENDAR }];
      }
    }
  } catch (err) {
    console.warn("Could not load calendar events from disk:", err);
  }
}

function saveEventsToDisk() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    calendarsStore = ensureThaiHolidaysCalendar(calendarsStore);
    fs.writeFileSync(
      CALENDAR_FILE,
      JSON.stringify(
        {
          calendars: calendarsStore,
          events: eventsStore,
          updatedAt: new Date().toISOString(),
        },
        null,
        2
      ),
      "utf-8"
    );
  } catch (err) {
    console.warn("Could not save calendar events to disk:", err);
  }
}

loadEventsFromDisk();

// Official Thai public holidays (วันหยุดไทย) — fixed annual + 2025/2026/2027 lunar dates
const THAI_LUNAR_HOLIDAYS_BY_YEAR: Record<number, Array<{ md: string; title: string; en: string }>> = {
  2025: [
    { md: "02-12", title: "วันมาฆบูชา", en: "Makha Bucha Day" },
    { md: "05-11", title: "วันวิสาขบูชา", en: "Visakha Bucha Day" },
    { md: "05-12", title: "วันชดเชยวันวิสาขบูชา", en: "Substitution for Visakha Bucha Day" },
    { md: "07-10", title: "วันอาสาฬหบูชา", en: "Asarnha Bucha Day" },
    { md: "07-11", title: "วันเข้าพรรษา", en: "Buddhist Lent Day" },
  ],
  2026: [
    { md: "03-03", title: "วันมาฆบูชา", en: "Makha Bucha Day" },
    { md: "05-31", title: "วันวิสาขบูชา", en: "Visakha Bucha Day" },
    { md: "06-01", title: "วันชดเชยวันวิสาขบูชา", en: "Substitution for Visakha Bucha Day" },
    { md: "07-29", title: "วันอาสาฬหบูชา", en: "Asarnha Bucha Day" },
    { md: "07-30", title: "วันเข้าพรรษา", en: "Buddhist Lent Day" },
  ],
  2027: [
    { md: "02-21", title: "วันมาฆบูชา", en: "Makha Bucha Day" },
    { md: "02-22", title: "วันชดเชยวันมาฆบูชา", en: "Substitution for Makha Bucha Day" },
    { md: "05-20", title: "วันวิสาขบูชา", en: "Visakha Bucha Day" },
    { md: "07-18", title: "วันอาสาฬหบูชา", en: "Asarnha Bucha Day" },
    { md: "07-19", title: "วันเข้าพรรษา", en: "Buddhist Lent Day" },
  ],
};

const THAI_FIXED_HOLIDAYS: Array<{ md: string; title: string; en: string }> = [
  { md: "01-01", title: "วันขึ้นปีใหม่", en: "New Year's Day" },
  { md: "04-06", title: "วันจักรี", en: "Chakri Memorial Day" },
  { md: "04-13", title: "วันสงกรานต์", en: "Songkran Festival" },
  { md: "04-14", title: "วันสงกรานต์", en: "Songkran Festival" },
  { md: "04-15", title: "วันสงกรานต์", en: "Songkran Festival" },
  { md: "05-01", title: "วันแรงงานแห่งชาติ", en: "National Labour Day" },
  { md: "05-04", title: "วันฉัตรมงคล", en: "Coronation Day" },
  { md: "06-03", title: "วันเฉลิมพระชนมพรรษาพระราชินี", en: "Queen Suthida's Birthday" },
  { md: "07-28", title: "วันเฉลิมพระชนมพรรษา ร.10", en: "King Vajiralongkorn's Birthday" },
  { md: "08-12", title: "วันแม่แห่งชาติ", en: "Mother's Day" },
  { md: "10-13", title: "วันนวมินทรมหาราช", en: "King Bhumibol Memorial Day" },
  { md: "10-23", title: "วันปิยมหาราช", en: "Chulalongkorn Memorial Day" },
  { md: "12-05", title: "วันพ่อแห่งชาติ", en: "Father's Day" },
  { md: "12-10", title: "วันรัฐธรรมนูญ", en: "Constitution Day" },
  { md: "12-31", title: "วันสิ้นปี", en: "New Year's Eve" },
];

export function getThaiHolidaysForYear(year: number): CalendarEventRecord[] {
  const thaiCal = calendarsStore.find((c) => c.id === THAI_HOLIDAYS_CALENDAR_ID);
  const color = thaiCal?.color || DEFAULT_THAI_HOLIDAYS_CALENDAR.color;
  const fixed = THAI_FIXED_HOLIDAYS;
  const lunar = THAI_LUNAR_HOLIDAYS_BY_YEAR[year] || [];
  const all = [...fixed, ...lunar];

  return all.map((h) => {
    const isoDate = `${year}-${h.md}`;
    return {
      id: `th-holiday-${isoDate}`,
      title: `${h.title}`,
      startDate: isoDate,
      startTime: "00:00",
      endDate: isoDate,
      endTime: "23:59",
      allDay: true,
      repeat: "never",
      location: "ประเทศไทย",
      alert: "none",
      travelTime: "none",
      notes: h.en,
      calendarId: THAI_HOLIDAYS_CALENDAR_ID,
      color,
      isHoliday: true,
      createdBy: "system",
      createdAt: `${year}-01-01T00:00:00.000Z`,
      updatedAt: `${year}-01-01T00:00:00.000Z`,
    };
  });
}

export function getThaiHolidays(years?: number[]): CalendarEventRecord[] {
  const nowYear = new Date().getFullYear();
  const targetYears = years && years.length > 0 ? years : [nowYear - 1, nowYear, nowYear + 1];
  const seen = new Set<string>();
  const out: CalendarEventRecord[] = [];
  for (const y of targetYears) {
    for (const ev of getThaiHolidaysForYear(y)) {
      if (!seen.has(ev.id)) {
        seen.add(ev.id);
        out.push(ev);
      }
    }
  }
  return out;
}

export function listCalendarCategories(): CalendarCategory[] {
  calendarsStore = ensureThaiHolidaysCalendar(calendarsStore);
  return [...calendarsStore];
}

export function createCalendarCategory(input: {
  name: string;
  color?: string;
}): CalendarCategory {
  const cleanName = (input.name || "").trim() || "My Calendar";
  const color = /^#[0-9A-Fa-f]{6}$/.test((input.color || "").trim())
    ? input.color!.trim()
    : "#D946EF";
  const category: CalendarCategory = {
    id: `cal-${crypto.randomUUID().slice(0, 8)}`,
    name: cleanName,
    color,
    visible: true,
    isSystem: false,
  };
  calendarsStore = ensureThaiHolidaysCalendar([...calendarsStore, category]);
  saveEventsToDisk();
  return category;
}

export function updateCalendarCategory(
  id: string,
  patch: Partial<Pick<CalendarCategory, "name" | "color" | "visible">>
): CalendarCategory | null {
  const idx = calendarsStore.findIndex((c) => c.id === id);
  if (idx === -1) return null;
  const current = calendarsStore[idx];
  const updated: CalendarCategory = {
    ...current,
    ...(typeof patch.visible === "boolean" ? { visible: patch.visible } : {}),
    ...(typeof patch.color === "string" && /^#[0-9A-Fa-f]{6}$/.test(patch.color.trim())
      ? { color: patch.color.trim() }
      : {}),
    ...(typeof patch.name === "string" && patch.name.trim() && !current.isSystem
      ? { name: patch.name.trim() }
      : {}),
  };
  calendarsStore[idx] = updated;
  if (patch.color) {
    eventsStore = eventsStore.map((ev) =>
      ev.calendarId === id ? { ...ev, color: updated.color } : ev
    );
  }
  saveEventsToDisk();
  return updated;
}

export function deleteCalendarCategory(id: string): boolean {
  if (id === THAI_HOLIDAYS_CALENDAR_ID) return false;
  const before = calendarsStore.length;
  calendarsStore = calendarsStore.filter((c) => c.id !== id);
  if (calendarsStore.length !== before) {
    // Detach events from deleted calendar while keeping their color
    eventsStore = eventsStore.map((ev) =>
      ev.calendarId === id ? { ...ev, calendarId: undefined } : ev
    );
    saveEventsToDisk();
    return true;
  }
  return false;
}

function isValidDateStr(d?: string): boolean {
  return Boolean(d && /^\d{4}-\d{2}-\d{2}$/.test(d.trim()));
}

function isValidTimeStr(t?: string): boolean {
  return Boolean(t && /^\d{2}:\d{2}$/.test(t.trim()));
}

function normalizeDateStr(input?: string, fallbackDate?: string): string {
  if (input && isValidDateStr(input)) return input.trim();
  if (input) {
    const beMatch = input.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (beMatch) {
      let year = Number(beMatch[1]);
      if (year >= 2400) year -= 543;
      return `${String(year).padStart(4, "0")}-${beMatch[2]}-${beMatch[3]}`;
    }
  }
  return fallbackDate || new Date().toISOString().slice(0, 10);
}

function normalizeTimeStr(input?: string, fallbackTime = "09:00"): string {
  if (input && isValidTimeStr(input)) return input.trim();
  if (input) {
    const m = input.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (m) {
      const h = Math.min(23, Math.max(0, Number(m[1])));
      const min = Math.min(59, Math.max(0, Number(m[2])));
      return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
    }
  }
  return fallbackTime;
}

function addOneHour(timeStr: string): string {
  const [hStr, mStr] = timeStr.split(":");
  const nextH = (Number(hStr || 9) + 1) % 24;
  return `${String(nextH).padStart(2, "0")}:${mStr || "00"}`;
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map((n) => Number(n));
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function minutesToTime(mins: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, mins));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function eventOccursOnDate(ev: CalendarEventRecord, targetDate: string): boolean {
  if (!isValidDateStr(targetDate)) return false;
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

export function listCalendarEvents(filters?: {
  query?: string;
  date?: string;
  startDate?: string;
  endDate?: string;
  upcomingOnly?: boolean;
  includeHolidays?: boolean;
  respectVisibility?: boolean;
  calendarId?: string;
}): CalendarEventRecord[] {
  const todayStr = new Date().toISOString().slice(0, 10);
  const thaiCal = calendarsStore.find((c) => c.id === THAI_HOLIDAYS_CALENDAR_ID);
  const includeHolidays =
    filters?.includeHolidays !== false &&
    (!filters?.respectVisibility || thaiCal?.visible !== false);

  const visibleMap = new Map(calendarsStore.map((c) => [c.id, c]));

  let results: CalendarEventRecord[] = eventsStore.map((ev) => {
    const matchedCal = ev.calendarId ? visibleMap.get(ev.calendarId) : undefined;
    return {
      ...ev,
      color: matchedCal?.color || ev.color || "#007AFF",
    };
  });

  if (includeHolidays) {
    results = [...results, ...getThaiHolidays()];
  }

  if (filters?.respectVisibility) {
    results = results.filter((ev) => {
      if (!ev.calendarId) return true;
      const cal = visibleMap.get(ev.calendarId);
      return cal ? cal.visible : true;
    });
  }

  if (filters?.calendarId) {
    results = results.filter((ev) => ev.calendarId === filters.calendarId);
  }

  if (filters?.date && isValidDateStr(filters.date)) {
    results = results.filter((ev) => eventOccursOnDate(ev, filters.date!));
  }

  if (filters?.startDate && filters?.endDate) {
    results = results.filter(
      (ev) =>
        (ev.endDate || ev.startDate) >= filters.startDate! &&
        ev.startDate <= filters.endDate!
    );
  }

  if (filters?.upcomingOnly) {
    results = results.filter(
      (ev) => (ev.endDate || ev.startDate) >= todayStr || ev.repeat !== "never"
    );
  }

  if (filters?.query && filters.query.trim()) {
    const q = filters.query.trim().toLowerCase();
    results = results.filter((ev) => {
      const calName = ev.calendarId ? visibleMap.get(ev.calendarId)?.name || "" : "";
      const hay = `${ev.title} ${ev.location || ""} ${ev.notes || ""} ${ev.startDate} ${calName}`.toLowerCase();
      return hay.includes(q);
    });
  }

  results.sort((a, b) => {
    const d = a.startDate.localeCompare(b.startDate);
    if (d !== 0) return d;
    if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
    return a.startTime.localeCompare(b.startTime);
  });

  return results;
}

export function createCalendarEvent(input: {
  title: string;
  startDate?: string;
  startTime?: string;
  endDate?: string;
  endTime?: string;
  allDay?: boolean;
  repeat?: CalendarRepeatOption;
  location?: string;
  alert?: CalendarAlertOption;
  travelTime?: CalendarTravelOption;
  notes?: string;
  calendarId?: string;
  color?: string;
  createdBy?: "user" | "nolan";
}): CalendarEventRecord {
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;

  const cleanTitle = (input.title || "").trim() || "New Event";
  let startDate = normalizeDateStr(input.startDate, todayStr);
  const yNum = Number(startDate.slice(0, 4));
  if (yNum >= 2400) {
    startDate = `${String(yNum - 543).padStart(4, "0")}${startDate.slice(4)}`;
  }

  let endDate = normalizeDateStr(input.endDate || startDate, startDate);
  const eyNum = Number(endDate.slice(0, 4));
  if (eyNum >= 2400) {
    endDate = `${String(eyNum - 543).padStart(4, "0")}${endDate.slice(4)}`;
  }
  if (endDate < startDate) endDate = startDate;

  const startTime = normalizeTimeStr(input.startTime, "09:00");
  const endTime = normalizeTimeStr(input.endTime, addOneHour(startTime));

  const validRepeat: CalendarRepeatOption[] = ["never", "daily", "weekly", "monthly", "yearly"];
  const validAlert: CalendarAlertOption[] = ["none", "5m", "at_time", "15m", "1h", "1d"];
  const validTravel: CalendarTravelOption[] = ["none", "15m", "30m", "1h"];

  const matchedCal = input.calendarId
    ? calendarsStore.find((c) => c.id === input.calendarId)
    : undefined;
  const resolvedColor =
    matchedCal?.color ||
    (input.color && /^#[0-9A-Fa-f]{6}$/.test(input.color.trim())
      ? input.color.trim()
      : "#007AFF");

  const record: CalendarEventRecord = {
    id: crypto.randomUUID(),
    title: cleanTitle,
    startDate,
    startTime,
    endDate,
    endTime,
    allDay: Boolean(input.allDay),
    repeat: validRepeat.includes(input.repeat as CalendarRepeatOption)
      ? (input.repeat as CalendarRepeatOption)
      : "never",
    ...(input.location?.trim() ? { location: input.location.trim() } : {}),
    alert: validAlert.includes(input.alert as CalendarAlertOption)
      ? (input.alert as CalendarAlertOption)
      : "5m",
    travelTime: validTravel.includes(input.travelTime as CalendarTravelOption)
      ? (input.travelTime as CalendarTravelOption)
      : "none",
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    ...(matchedCal ? { calendarId: matchedCal.id } : {}),
    color: resolvedColor,
    createdBy: input.createdBy || "user",
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  eventsStore.push(record);
  saveEventsToDisk();
  return record;
}

export function updateCalendarEvent(
  id: string,
  patch: Partial<Omit<CalendarEventRecord, "id" | "createdAt">>
): CalendarEventRecord | null {
  const idx = eventsStore.findIndex((e) => e.id === id);
  if (idx === -1) return null;
  const current = eventsStore[idx];
  const nextCal = patch.calendarId
    ? calendarsStore.find((c) => c.id === patch.calendarId)
    : undefined;
  const updated: CalendarEventRecord = {
    ...current,
    ...patch,
    id: current.id,
    createdAt: current.createdAt,
    ...(nextCal ? { color: nextCal.color } : {}),
    updatedAt: new Date().toISOString(),
  };
  eventsStore[idx] = updated;
  saveEventsToDisk();
  return updated;
}

export function deleteCalendarEvent(id: string): boolean {
  const before = eventsStore.length;
  eventsStore = eventsStore.filter((e) => e.id !== id);
  if (eventsStore.length !== before) {
    saveEventsToDisk();
    return true;
  }
  return false;
}

export function computeFreeSlotsForDate(targetDate: string): Array<{ start: string; end: string }> {
  const dayEvents = listCalendarEvents({ date: targetDate, includeHolidays: false }).filter(
    (e) => !e.allDay
  );
  const workStart = 8 * 60; // 08:00
  const workEnd = 22 * 60;  // 22:00

  const busy = dayEvents
    .map((e) => ({
      start: Math.max(workStart, timeToMinutes(e.startTime)),
      end: Math.min(workEnd, Math.max(timeToMinutes(e.startTime) + 30, timeToMinutes(e.endTime))),
    }))
    .filter((b) => b.end > b.start)
    .sort((a, b) => a.start - b.start);

  const merged: Array<{ start: number; end: number }> = [];
  for (const b of busy) {
    const last = merged[merged.length - 1];
    if (last && b.start <= last.end) {
      last.end = Math.max(last.end, b.end);
    } else {
      merged.push({ ...b });
    }
  }

  const free: Array<{ start: string; end: string }> = [];
  let cursor = workStart;
  for (const b of merged) {
    if (b.start - cursor >= 30) {
      free.push({ start: minutesToTime(cursor), end: minutesToTime(b.start) });
    }
    cursor = Math.max(cursor, b.end);
  }
  if (workEnd - cursor >= 30) {
    free.push({ start: minutesToTime(cursor), end: minutesToTime(workEnd) });
  }
  return free;
}

export function getCalendarContextSummaryForPrompt(): string {
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;
  const endWindowDate = new Date(now);
  endWindowDate.setDate(endWindowDate.getDate() + 14);
  const endWindowStr = `${endWindowDate.getFullYear()}-${String(
    endWindowDate.getMonth() + 1
  ).padStart(2, "0")}-${String(endWindowDate.getDate()).padStart(2, "0")}`;

  const cals = listCalendarCategories();
  const calNames = cals.map((c) => `${c.name}(${c.color}${c.visible ? "" : ",hidden"})`).join(", ");

  const upcoming = listCalendarEvents({
    startDate: todayStr,
    endDate: endWindowStr,
    includeHolidays: true,
  }).slice(0, 15);

  const upcomingSummary =
    upcoming.length > 0
      ? upcoming
          .map(
            (e) =>
              `- ${e.startDate} ${e.allDay ? "All-day" : `${e.startTime}-${e.endTime}`}: "${e.title}"${
                e.location ? ` @ ${e.location}` : ""
              }${e.isHoliday ? " [วันหยุดไทย]" : ""}${e.notes ? ` (${e.notes})` : ""}`
          )
          .join("\n")
      : "No scheduled events in the next 14 days.";

  return `Active Calendars: ${calNames}\nUpcoming 14-day Events & Thai Holidays:\n${upcomingSummary}`;
}

export function controlCalendarFromNolan(params: {
  action: string;
  title?: string;
  date?: string;
  startTime?: string;
  endDate?: string;
  endTime?: string;
  allDay?: boolean;
  repeat?: CalendarRepeatOption;
  location?: string;
  notes?: string;
  alert?: CalendarAlertOption;
  travelTime?: CalendarTravelOption;
  calendarName?: string;
  calendarColor?: string;
  query?: string;
  eventId?: string;
}): {
  success: boolean;
  action: string;
  message: string;
  event?: CalendarEventRecord | null;
  events: CalendarEventRecord[];
  calendars: CalendarCategory[];
  matchedEvents?: CalendarEventRecord[];
  freeSlots?: Array<{ start: string; end: string }>;
  conflicts?: CalendarEventRecord[];
} {
  const action = (params.action || "list_upcoming").toLowerCase();
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate()
  ).padStart(2, "0")}`;

  switch (action) {
    case "create_calendar": {
      const cal = createCalendarCategory({
        name: params.calendarName || params.title || "Custom Calendar",
        color: params.calendarColor,
      });
      return {
        success: true,
        action: "create_calendar",
        message: `Created calendar "${cal.name}" (${cal.color}).`,
        events: listCalendarEvents({ includeHolidays: false }),
        calendars: listCalendarCategories(),
      };
    }

    case "list_calendars": {
      const cals = listCalendarCategories();
      return {
        success: true,
        action: "list_calendars",
        message: `You have ${cals.length} calendars: ${cals.map((c) => c.name).join(", ")}.`,
        events: listCalendarEvents({ includeHolidays: false }),
        calendars: cals,
      };
    }

    case "create":
    case "add": {
      let targetCalId: string | undefined;
      let targetColor = params.calendarColor;
      if (params.calendarName) {
        const lower = params.calendarName.trim().toLowerCase();
        const found = calendarsStore.find((c) => c.name.toLowerCase() === lower);
        if (found) {
          targetCalId = found.id;
          targetColor = found.color;
        } else {
          const newCal = createCalendarCategory({
            name: params.calendarName.trim(),
            color: params.calendarColor,
          });
          targetCalId = newCal.id;
          targetColor = newCal.color;
        }
      }

      const targetDate = normalizeDateStr(params.date, todayStr);
      const startTime = normalizeTimeStr(params.startTime, "09:00");
      const endTime = normalizeTimeStr(params.endTime, addOneHour(startTime));

      // Check existing overlapping user events on that day
      const existingSameDay = listCalendarEvents({
        date: targetDate,
        includeHolidays: false,
      }).filter((e) => !e.allDay);

      const newStartMin = timeToMinutes(startTime);
      const newEndMin = Math.max(newStartMin + 30, timeToMinutes(endTime));
      const conflicts = !params.allDay
        ? existingSameDay.filter((e) => {
            const es = timeToMinutes(e.startTime);
            const ee = Math.max(es + 30, timeToMinutes(e.endTime));
            return newStartMin < ee && newEndMin > es;
          })
        : [];

      const created = createCalendarEvent({
        title: params.title || params.query || "New Event",
        startDate: targetDate,
        startTime,
        endDate: params.endDate,
        endTime,
        allDay: params.allDay,
        repeat: params.repeat,
        location: params.location,
        notes: params.notes,
        alert: params.alert || "5m",
        travelTime: params.travelTime,
        calendarId: targetCalId,
        color: targetColor,
        createdBy: "nolan",
      });

      const conflictNote =
        conflicts.length > 0
          ? ` Note: overlaps with ${conflicts.map((c) => `"${c.title}" (${c.startTime})`).join(", ")}.`
          : "";

      return {
        success: true,
        action: "create",
        message: `Added "${created.title}" on ${created.startDate}${
          created.allDay ? " (All-day)" : ` at ${created.startTime}`
        }.${conflictNote}`,
        event: created,
        conflicts,
        events: listCalendarEvents({ includeHolidays: false }),
        calendars: listCalendarCategories(),
      };
    }

    case "update":
    case "edit": {
      let targetId = params.eventId;
      if (!targetId && (params.title || params.query)) {
        const matches = listCalendarEvents({
          query: params.title || params.query,
          date: params.date,
          includeHolidays: false,
        });
        if (matches.length > 0) targetId = matches[0].id;
      }
      if (!targetId) {
        return {
          success: false,
          action: "update",
          message: "Could not find the event to update.",
          events: listCalendarEvents({ includeHolidays: false }),
          calendars: listCalendarCategories(),
        };
      }
      const updated = updateCalendarEvent(targetId, {
        ...(params.title ? { title: params.title } : {}),
        ...(params.date ? { startDate: params.date, endDate: params.endDate || params.date } : {}),
        ...(params.startTime ? { startTime: params.startTime } : {}),
        ...(params.endTime ? { endTime: params.endTime } : {}),
        ...(typeof params.allDay === "boolean" ? { allDay: params.allDay } : {}),
        ...(params.location ? { location: params.location } : {}),
        ...(params.notes ? { notes: params.notes } : {}),
        ...(params.alert ? { alert: params.alert } : {}),
      });
      if (!updated) {
        return {
          success: false,
          action: "update",
          message: "Event not found.",
          events: listCalendarEvents({ includeHolidays: false }),
          calendars: listCalendarCategories(),
        };
      }
      return {
        success: true,
        action: "update",
        message: `Updated "${updated.title}" on ${updated.startDate} at ${updated.startTime}.`,
        event: updated,
        events: listCalendarEvents({ includeHolidays: false }),
        calendars: listCalendarCategories(),
      };
    }

    case "get_day_detail":
    case "day": {
      const targetDate = normalizeDateStr(params.date, todayStr);
      const dayEvents = listCalendarEvents({ date: targetDate, includeHolidays: true });
      const freeSlots = computeFreeSlotsForDate(targetDate);
      return {
        success: true,
        action: "get_day_detail",
        message:
          dayEvents.length > 0
            ? `On ${targetDate}, there are ${dayEvents.length} item(s).`
            : `Your schedule on ${targetDate} is clear.`,
        matchedEvents: dayEvents,
        freeSlots,
        events: listCalendarEvents({ includeHolidays: false }),
        calendars: listCalendarCategories(),
      };
    }

    case "find_free_slots":
    case "free_slots": {
      const targetDate = normalizeDateStr(params.date, todayStr);
      const freeSlots = computeFreeSlotsForDate(targetDate);
      const dayEvents = listCalendarEvents({ date: targetDate, includeHolidays: true });
      return {
        success: true,
        action: "find_free_slots",
        message:
          freeSlots.length > 0
            ? `Available slots on ${targetDate}: ${freeSlots
                .map((s) => `${s.start}-${s.end}`)
                .join(", ")}.`
            : `No free 30+ minute slots between 08:00 and 22:00 on ${targetDate}.`,
        freeSlots,
        matchedEvents: dayEvents,
        events: listCalendarEvents({ includeHolidays: false }),
        calendars: listCalendarCategories(),
      };
    }

    case "search":
    case "find": {
      const matches = listCalendarEvents({
        query: params.query || params.title,
        date: params.date,
        includeHolidays: true,
      });
      return {
        success: true,
        action: "search",
        message:
          matches.length > 0
            ? `Found ${matches.length} event${matches.length > 1 ? "s" : ""}.`
            : "No matching events or holidays found in your calendar.",
        matchedEvents: matches,
        events: listCalendarEvents({ includeHolidays: false }),
        calendars: listCalendarCategories(),
      };
    }

    case "get_summary":
    case "list_upcoming":
    case "upcoming":
    case "list": {
      const upcoming = listCalendarEvents({
        upcomingOnly: true,
        date: params.date,
        includeHolidays: true,
      });
      return {
        success: true,
        action: "list_upcoming",
        message:
          upcoming.length > 0
            ? `You have ${upcoming.length} upcoming event${upcoming.length > 1 ? "s" : ""} or holiday${upcoming.length > 1 ? "s" : ""}.`
            : "No upcoming events on your calendar.",
        matchedEvents: upcoming,
        events: listCalendarEvents({ includeHolidays: false }),
        calendars: listCalendarCategories(),
      };
    }

    case "delete":
    case "remove": {
      let targetId = params.eventId;
      let removedTitle = "";
      if (!targetId && (params.title || params.query)) {
        const matches = listCalendarEvents({
          query: params.title || params.query,
          date: params.date,
          includeHolidays: false,
        });
        if (matches.length > 0) {
          targetId = matches[0].id;
          removedTitle = matches[0].title;
        }
      }
      if (!targetId || !deleteCalendarEvent(targetId)) {
        return {
          success: false,
          action: "delete",
          message: "Could not find that event to remove.",
          events: listCalendarEvents({ includeHolidays: false }),
          calendars: listCalendarCategories(),
        };
      }
      return {
        success: true,
        action: "delete",
        message: removedTitle
          ? `Removed "${removedTitle}" from your calendar.`
          : "Removed the event from your calendar.",
        events: listCalendarEvents({ includeHolidays: false }),
        calendars: listCalendarCategories(),
      };
    }

    default:
      return {
        success: true,
        action: "list_upcoming",
        message: "Retrieved calendar events.",
        matchedEvents: listCalendarEvents({ upcomingOnly: true, includeHolidays: true }),
        events: listCalendarEvents({ includeHolidays: false }),
        calendars: listCalendarCategories(),
      };
  }
}
