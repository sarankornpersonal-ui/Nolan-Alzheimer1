import { useCallback, useEffect, useRef, useState } from "react";
import type {
  CalendarAlertOption,
  CalendarCategory,
  CalendarEvent,
  CalendarRepeatOption,
  CalendarTravelOption,
  SpokenLanguage,
} from "../types/assistant";

export interface CreateCalendarEventInput {
  title: string;
  startDate: string;
  startTime: string;
  endDate: string;
  endTime: string;
  allDay: boolean;
  repeat: CalendarRepeatOption;
  location?: string;
  alert: CalendarAlertOption;
  travelTime: CalendarTravelOption;
  notes?: string;
  calendarId?: string;
  color?: string;
}

function getAlertOffsetMinutes(alert: CalendarAlertOption): number | null {
  switch (alert) {
    case "5m":
      return 5;
    case "at_time":
      return 0;
    case "15m":
      return 15;
    case "1h":
      return 60;
    case "1d":
      return 1440;
    default:
      return null;
  }
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

function speakReminderFallback(text: string, lang: SpokenLanguage) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = lang === "th" ? "th-TH" : "en-US";
    utterance.rate = 1.0;
    utterance.pitch = 0.88;
    const voices = window.speechSynthesis.getVoices();
    const prefix = lang === "th" ? "th" : "en";
    const pool = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
    const maleRegex = /(niwat|pattara|male|daniel|aaron|alex|arthur|oliver|ryan|guy|david|mark)/i;
    const preferred =
      pool.find((v) => maleRegex.test(v.name)) ||
      pool[0] ||
      voices[0] ||
      null;
    if (preferred) utterance.voice = preferred;
    window.speechSynthesis.speak(utterance);
  } catch {
    // ignore speech synthesis errors
  }
}

export function useCalendar(language: SpokenLanguage = "th") {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [calendars, setCalendars] = useState<CalendarCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [calendarNotice, setCalendarNotice] = useState<string | null>(null);
  const [highlightedEventId, setHighlightedEventId] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission>(
    () => (typeof window !== "undefined" && "Notification" in window ? Notification.permission : "default")
  );

  const triggeredAlertsRef = useRef<Set<string>>(new Set());
  const noticeTimerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const showNotice = useCallback((msg: string, duration = 6000) => {
    setCalendarNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setCalendarNotice(null);
    }, duration);
  }, []);

  const dismissCalendarNotice = useCallback(() => {
    setCalendarNotice(null);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
  }, []);

  const requestNotificationPermission = useCallback(async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return "denied" as NotificationPermission;
    try {
      const perm = await Notification.requestPermission();
      setNotificationPermission(perm);
      return perm;
    } catch {
      return notificationPermission;
    }
  }, [notificationPermission]);

  const speakNolanReminder = useCallback(
    async (text: string, title?: string) => {
      showNotice(text, 7500);

      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        try {
          new Notification(title || "Nolan Calendar Reminder", {
            body: text,
            icon: "/assets/aistudio/Carlendar_Icon_db9f592c.png",
          });
        } catch {
          // ignore browser notification error
        }
      }

      try {
        const res = await fetch("/api/calendar/announce", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify({ text, language }),
        });
        if (res.ok) {
          const data = (await res.json()) as { audioBase64?: string | null };
          if (data.audioBase64) {
            const Ctx =
              window.AudioContext ||
              (window as unknown as { webkitAudioContext: typeof AudioContext })
                .webkitAudioContext;
            if (!audioCtxRef.current) {
              audioCtxRef.current = new Ctx();
            }
            const ctx = audioCtxRef.current;
            if (ctx.state === "suspended") {
              await ctx.resume().catch(() => {});
            }
            const buffer = await ctx.decodeAudioData(base64ToArrayBuffer(data.audioBase64));
            const src = ctx.createBufferSource();
            src.buffer = buffer;
            src.connect(ctx.destination);
            src.start(0);
            return;
          }
        }
      } catch {
        // fallback to browser speech synthesis below
      }

      speakReminderFallback(text, language);
    },
    [language, showNotice]
  );

  const testVoiceReminder = useCallback(
    async (sampleEvent?: CalendarEvent) => {
      const evTitle = sampleEvent?.title || (language === "th" ? "ประชุมทีม" : "Team Meeting");
      const evTime = sampleEvent?.startTime || "14:00";
      const prompt =
        language === "th"
          ? `แจ้งเตือนล่วงหน้า 5 นาทีครับ อีก 5 นาทีจะถึงเวลา ${evTitle} ตอน ${evTime} น. แล้วนะครับ`
          : `Five-minute heads up! Your event ${evTitle} starts in five minutes at ${evTime}.`;
      await speakNolanReminder(prompt, `5m Alert · ${evTitle}`);
    },
    [language, speakNolanReminder]
  );

  const fetchEvents = useCallback(async () => {
    try {
      const res = await fetch("/api/calendar/events", {
        headers: { "X-Requested-With": "XMLHttpRequest" },
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.events)) {
          setEvents(data.events);
        }
        if (Array.isArray(data.calendars)) {
          setCalendars(data.calendars);
        }
      }
    } catch (err) {
      console.error("Failed to fetch calendar events:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchEvents();
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [fetchEvents]);

  // 5-Minute Pre-Event Nolan Voice Alert + Custom Alert Offset Watcher (every 15 seconds)
  useEffect(() => {
    if (events.length === 0) return;

    const checkReminders = () => {
      const nowMs = Date.now();

      for (const ev of events) {
        if (ev.allDay || ev.isHoliday) continue;

        const eventStart = new Date(`${ev.startDate}T${ev.startTime || "09:00"}:00`);
        if (Number.isNaN(eventStart.getTime())) continue;

        const diffToStartMs = eventStart.getTime() - nowMs;

        // 1. Mandatory local 5-minute pre-event Nolan voice notification
        const fiveMinKey = `${ev.id}:${ev.startDate}:${ev.startTime}:auto5m`;
        if (
          diffToStartMs > 0 &&
          diffToStartMs <= 5 * 60_000 &&
          !triggeredAlertsRef.current.has(fiveMinKey)
        ) {
          triggeredAlertsRef.current.add(fiveMinKey);
          const minsLeft = Math.max(1, Math.round(diffToStartMs / 60_000));
          const voiceLine =
            language === "th"
              ? `แจ้งเตือนจากโนแลนครับ อีก ${minsLeft} นาทีจะถึงนัด ${ev.title} เวลา ${ev.startTime} น.${
                  ev.location ? ` ที่ ${ev.location}` : ""
                } ครับ`
              : `Nolan reminder: your event ${ev.title} starts in ${minsLeft} minutes at ${ev.startTime}${
                  ev.location ? ` at ${ev.location}` : ""
                }.`;
          void speakNolanReminder(voiceLine, ev.title);
          continue;
        }

        // 2. Additional user-selected alert offset (e.g. 15m, 1h, 1d, at_time)
        const offsetMin = getAlertOffsetMinutes(ev.alert);
        if (offsetMin === null || offsetMin === 5) continue;

        const alertAtMs = eventStart.getTime() - offsetMin * 60_000;
        const diffFromAlert = nowMs - alertAtMs;
        const customKey = `${ev.id}:${ev.startDate}:${ev.startTime}:${ev.alert}`;
        if (
          diffFromAlert >= 0 &&
          diffFromAlert <= 75_000 &&
          !triggeredAlertsRef.current.has(customKey)
        ) {
          triggeredAlertsRef.current.add(customKey);
          const voiceLine =
            language === "th"
              ? `เตือนกำหนดการครับ ${ev.title} เวลา ${ev.startTime} น.${
                  ev.location ? ` ที่ ${ev.location}` : ""
                }`
              : `Calendar alert: ${ev.title} at ${ev.startTime}${
                  ev.location ? ` · ${ev.location}` : ""
                }`;
          void speakNolanReminder(voiceLine, ev.title);
        }
      }
    };

    checkReminders();
    const timer = window.setInterval(checkReminders, 15_000);
    return () => window.clearInterval(timer);
  }, [events, language, speakNolanReminder]);

  const createEvent = useCallback(
    async (input: CreateCalendarEventInput): Promise<CalendarEvent | null> => {
      try {
        const res = await fetch("/api/calendar/events", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify(input),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          if (Array.isArray(data.events)) {
            setEvents(data.events);
          }
          if (Array.isArray(data.calendars)) {
            setCalendars(data.calendars);
          }
          if (data.event?.id) {
            setHighlightedEventId(data.event.id);
          }
          showNotice(`Saved "${data.event?.title || input.title}"`);
          return data.event || null;
        }
      } catch (err) {
        console.error("Create calendar event error:", err);
      }
      return null;
    },
    [showNotice]
  );

  const updateEvent = useCallback(
    async (
      id: string,
      patch: Partial<CreateCalendarEventInput>
    ): Promise<CalendarEvent | null> => {
      try {
        const res = await fetch(`/api/calendar/events/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify(patch),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          if (Array.isArray(data.events)) {
            setEvents(data.events);
          }
          if (Array.isArray(data.calendars)) {
            setCalendars(data.calendars);
          }
          showNotice("Updated event");
          return data.event || null;
        }
      } catch (err) {
        console.error("Update calendar event error:", err);
      }
      return null;
    },
    [showNotice]
  );

  const deleteEvent = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const res = await fetch(`/api/calendar/events/${encodeURIComponent(id)}`, {
          method: "DELETE",
          headers: { "X-Requested-With": "XMLHttpRequest" },
        });
        const data = await res.json();
        if (res.ok && data.success) {
          if (Array.isArray(data.events)) {
            setEvents(data.events);
          } else {
            setEvents((prev) => prev.filter((e) => e.id !== id));
          }
          showNotice("Removed event");
          return true;
        }
      } catch (err) {
        console.error("Delete calendar event error:", err);
      }
      return false;
    },
    [showNotice]
  );

  const createCalendar = useCallback(
    async (name: string, color: string): Promise<CalendarCategory | null> => {
      try {
        const res = await fetch("/api/calendar/calendars", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify({ name, color }),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          if (Array.isArray(data.calendars)) setCalendars(data.calendars);
          if (Array.isArray(data.events)) setEvents(data.events);
          showNotice(`Created calendar "${data.calendar?.name || name}"`);
          return data.calendar || null;
        }
      } catch (err) {
        console.error("Create calendar category error:", err);
      }
      return null;
    },
    [showNotice]
  );

  const updateCalendar = useCallback(
    async (
      id: string,
      patch: Partial<Pick<CalendarCategory, "name" | "color" | "visible">>
    ): Promise<CalendarCategory | null> => {
      try {
        const res = await fetch(`/api/calendar/calendars/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "XMLHttpRequest",
          },
          body: JSON.stringify(patch),
        });
        const data = await res.json();
        if (res.ok && data.success) {
          if (Array.isArray(data.calendars)) setCalendars(data.calendars);
          if (Array.isArray(data.events)) setEvents(data.events);
          return data.calendar || null;
        }
      } catch (err) {
        console.error("Update calendar category error:", err);
      }
      return null;
    },
    []
  );

  const deleteCalendar = useCallback(
    async (id: string): Promise<boolean> => {
      try {
        const res = await fetch(`/api/calendar/calendars/${encodeURIComponent(id)}`, {
          method: "DELETE",
          headers: { "X-Requested-With": "XMLHttpRequest" },
        });
        const data = await res.json();
        if (res.ok && data.success) {
          if (Array.isArray(data.calendars)) setCalendars(data.calendars);
          if (Array.isArray(data.events)) setEvents(data.events);
          showNotice("Deleted calendar");
          return true;
        }
      } catch (err) {
        console.error("Delete calendar category error:", err);
      }
      return false;
    },
    [showNotice]
  );

  const handleCalendarStateFromWs = useCallback(
    (payload: {
      events?: CalendarEvent[];
      calendars?: CalendarCategory[];
      event?: CalendarEvent | null;
      notice?: string;
    }) => {
      if (Array.isArray(payload.events)) {
        setEvents(payload.events);
      }
      if (Array.isArray(payload.calendars)) {
        setCalendars(payload.calendars);
      }
      if (payload.event?.id) {
        setHighlightedEventId(payload.event.id);
      }
      if (payload.notice) {
        showNotice(payload.notice, 5000);
      }
    },
    [showNotice]
  );

  return {
    events,
    calendars,
    isLoading,
    calendarNotice,
    highlightedEventId,
    notificationPermission,
    fetchEvents,
    createEvent,
    updateEvent,
    deleteEvent,
    createCalendar,
    updateCalendar,
    deleteCalendar,
    handleCalendarStateFromWs,
    dismissCalendarNotice,
    requestNotificationPermission,
    testVoiceReminder,
  };
}
