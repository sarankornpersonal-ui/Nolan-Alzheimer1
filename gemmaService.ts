import { controlSpotify } from "./spotifyService.ts";
import { controlCalendarFromNolan } from "./calendarService.ts";
import {
  searchAcademicSources,
  type AcademicSourceItem,
} from "./academicSearchService.ts";
import type {
  AppSettingsCommandPayload,
  ClockAlarmSound,
  ClockCommandPayload,
  NolanClientContext,
} from "./src/types/assistant.ts";

type SpotifyControlResult = Awaited<ReturnType<typeof controlSpotify>>;
type CalendarControlResult = ReturnType<typeof controlCalendarFromNolan>;
export interface GemmaAcademicResult {
  query: string;
  sources: AcademicSourceItem[];
}
type TextStreamerCtor = typeof import("@huggingface/transformers").TextStreamer;
let TextStreamerRef: TextStreamerCtor | null = null;

export type GemmaModelStatus = "unloaded" | "loading" | "ready" | "error";

export interface GemmaGuideStep {
  stepTitle: string;
  instruction: string;
  tip?: string;
}

export interface GemmaStepGuide {
  id: string;
  title: string;
  subtitle?: string;
  steps: GemmaGuideStep[];
}

export interface GemmaChatMessage {
  role: "user" | "assistant";
  content: string;
}

const DEFAULT_GEMMA_MODEL =
  process.env.GEMMA_MODEL_ID?.trim() || "onnx-community/gemma-3-270m-it-ONNX";

let generatorInstance: any = null;
let loadingPromise: Promise<any> | null = null;
let modelStatus: GemmaModelStatus = "unloaded";
let loadProgressPct = 0;
let lastLoadError: string | null = null;
const progressListeners = new Set<(status: GemmaModelStatus, pct: number) => void>();

// Serialize ONNX CPU inference turns so concurrent users don't thrash CPU cores
let inferenceQueue: Promise<void> = Promise.resolve();

function notifyListeners() {
  for (const cb of progressListeners) {
    try {
      cb(modelStatus, loadProgressPct);
    } catch {
      // ignore
    }
  }
}

export function subscribeGemmaProgress(
  cb: (status: GemmaModelStatus, pct: number) => void
): () => void {
  progressListeners.add(cb);
  cb(modelStatus, loadProgressPct);
  return () => {
    progressListeners.delete(cb);
  };
}

export function getGemmaStatus() {
  return {
    modelId: DEFAULT_GEMMA_MODEL,
    status: modelStatus,
    progressPct: loadProgressPct,
    error: lastLoadError,
  };
}

export async function ensureGemmaLoaded(): Promise<any> {
  if (generatorInstance && modelStatus === "ready") {
    return generatorInstance;
  }
  if (loadingPromise) {
    return loadingPromise;
  }

  modelStatus = "loading";
  loadProgressPct = 0;
  lastLoadError = null;
  notifyListeners();

  loadingPromise = (async () => {
    try {
      const { pipeline, env, TextStreamer } = await import("@huggingface/transformers");
      env.cacheDir = "/tmp/hf-cache";
      TextStreamerRef = TextStreamer;
      const fileProgress = new Map<string, { loaded: number; total: number }>();

      const generator = await pipeline("text-generation", DEFAULT_GEMMA_MODEL, {
        dtype: "q4",
        progress_callback: (info: any) => {
          if (info?.status === "progress" && info?.file) {
            fileProgress.set(info.file, {
              loaded: Number(info.loaded || 0),
              total: Number(info.total || 0),
            });
            let sumLoaded = 0;
            let sumTotal = 0;
            for (const entry of fileProgress.values()) {
              sumLoaded += entry.loaded;
              sumTotal += entry.total;
            }
            if (sumTotal > 0) {
              loadProgressPct = Math.min(99, Math.round((sumLoaded / sumTotal) * 100));
              notifyListeners();
            }
          }
        },
      });

      generatorInstance = generator;
      modelStatus = "ready";
      loadProgressPct = 100;
      notifyListeners();
      return generator;
    } catch (err) {
      modelStatus = "error";
      lastLoadError = err instanceof Error ? err.message : String(err);
      loadingPromise = null;
      notifyListeners();
      throw err;
    }
  })();

  return loadingPromise;
}

function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = inferenceQueue.then(fn, fn);
  inferenceQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

export function sanitizeSpokenReply(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]/g, "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/[*_~`#>]/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    .replace(/นะคะ/g, "นะครับ")
    .replace(/นะค่ะ/g, "นะครับ")
    .replace(/ค่ะ/g, "ครับ")
    .replace(/ดิฉัน/g, "ผม")
    .replace(/\s+/g, " ")
    .replace(/(ครับ\s*){2,}/g, "ครับ")
    .trim();
}

export interface ParsedSpotifyIntent {
  action: "play" | "pause" | "resume" | "next" | "previous" | "volume" | "shuffle" | "status";
  query?: string;
  track?: string;
  artist?: string;
  volumePercent?: number;
  shuffleState?: boolean;
}

export function parseSpotifyIntent(text: string): ParsedSpotifyIntent | null {
  const cleaned = text.trim();
  const lower = cleaned.toLowerCase();

  // Pause
  if (
    /(หยุดเพลง|พักเพลง|ปิดเพลง|pause\s*(music|song|spotify|playback)?|stop\s*(music|song|spotify|playback))/i.test(
      cleaned
    )
  ) {
    return { action: "pause" };
  }

  // Resume
  if (
    /(เล่นเพลงต่อ|เปิดเพลงต่อ|resume\s*(music|song|spotify|playback)?|continue\s*(music|playing))/i.test(
      cleaned
    )
  ) {
    return { action: "resume" };
  }

  // Next / Skip
  if (
    /(เพลงถัดไป|ข้ามเพลง|เปลี่ยนเพลง|เพลงต่อไป|next\s*(song|track)?|skip\s*(this\s*)?(song|track)?)/i.test(
      cleaned
    )
  ) {
    return { action: "next" };
  }

  // Previous
  if (
    /(เพลงก่อนหน้า|เพลงที่แล้ว|ย้อนเพลง|previous\s*(song|track)?|go\s*back\s*(a\s*)?(song|track))/i.test(
      cleaned
    )
  ) {
    return { action: "previous" };
  }

  // Shuffle
  if (/(สุ่มเพลง|โหมดสุ่ม|shuffle)/i.test(cleaned)) {
    const disable = /(ปิด|หยุด|ไม่เอา|off|disable)/i.test(cleaned);
    const enable = /(เปิด|เริ่ม|on|enable)/i.test(cleaned);
    return {
      action: "shuffle",
      ...(disable ? { shuffleState: false } : enable ? { shuffleState: true } : {}),
    };
  }

  // Volume
  if (/(เพิ่มเสียง|ลดเสียง|ปรับเสียง|เสียงเพลง|volume)/i.test(cleaned)) {
    const numMatch = cleaned.match(/(\d{1,3})/);
    if (numMatch) {
      const val = Math.max(0, Math.min(100, Number(numMatch[1])));
      return { action: "volume", volumePercent: val };
    }
    if (/(เพิ่ม|ดัง|up|louder|raise)/i.test(cleaned)) {
      return { action: "volume", volumePercent: 75 };
    }
    if (/(ลด|เบา|down|quieter|lower)/i.test(cleaned)) {
      return { action: "volume", volumePercent: 30 };
    }
    return { action: "volume", volumePercent: 50 };
  }

  // Status
  if (
    /(กำลังเปิดเพลงอะไร|เพลงอะไรอยู่|what('?s|\s+is)\s+playing|current\s+(song|track))/i.test(
      cleaned
    )
  ) {
    return { action: "status" };
  }

  // Play intent (Thai or English)
  const thPlayMatch = cleaned.match(
    /(?:ช่วย)?(?:เปิด|เล่น|ฟัง)(?:เพลง|อัลบั้ม)?\s*(?:เรื่อง)?\s*(.+)/i
  );
  const enPlayMatch = cleaned.match(
    /(?:please\s+)?play\s+(?:me\s+)?(?:some\s+)?(.+)/i
  );

  const hasMusicKeyword =
    /(เพลง|spotify|สปอติฟาย|song|music|track|album|lo-fi|lofi)/i.test(
      cleaned
    );

  if (thPlayMatch || enPlayMatch) {
    const rawQuery = (thPlayMatch?.[1] || enPlayMatch?.[1] || "").trim();
    const strippedQuery = rawQuery
      .replace(/\b(on spotify|in spotify|for me|please)\b/gi, "")
      .replace(/(ใน\s*spotify|ในสปอติฟาย|ให้ฟัง|ให้หน่อย|หน่อยครับ|หน่อยค่ะ|หน่อยนะ|นะครับ|นะค่ะ|ครับ|ค่ะ|ที|ด้วย)/gi, "")
      .replace(/^ของ\s+/i, "")
      .replace(/[?.!"']+$/g, "")
      .trim();

    if (thPlayMatch || enPlayMatch || hasMusicKeyword) {
      if (!strippedQuery || /^(เพลง|music|song|something)$/i.test(strippedQuery)) {
        return { action: "play", query: "Chill Hits" };
      }
      if (/ชิล|chill/i.test(strippedQuery)) {
        return { action: "play", query: "Chill Lo-Fi Beats" };
      }
      const splitArtist = strippedQuery.match(/^(.+?)\s+(?:ของ|ศิลปิน|by)\s+(.+)$/i);
      if (splitArtist) {
        const trackName = splitArtist[1].trim();
        const artistName = splitArtist[2].trim();
        return {
          action: "play",
          track: trackName,
          artist: artistName,
          query: `${trackName} ${artistName}`,
        };
      }
      return { action: "play", query: strippedQuery };
    }
  }

  // Direct mention of Spotify play without standard verb
  if (hasMusicKeyword && lower.startsWith("spotify ")) {
    const q = cleaned.slice(8).trim();
    return { action: "play", query: q || "Chill Hits" };
  }

  return null;
}

export interface ParsedCalendarIntent {
  action:
    | "create"
    | "search"
    | "list_upcoming"
    | "get_day_detail"
    | "find_free_slots"
    | "list_calendars"
    | "delete";
  title?: string;
  date?: string;
  startTime?: string;
  allDay?: boolean;
  query?: string;
}

function formatLocalYyyyMmDd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

export function parseCalendarIntent(text: string): ParsedCalendarIntent | null {
  const cleaned = text.trim();
  const hasCalendarKeyword =
    /(ปฏิทิน|นัดหมาย|ตารางนัด|นัด|อิเวนต์|อีเวนต์|กิจกรรม|วันหยุดไทย|วันหยุด|เวลาว่าง|ช่วงว่าง|calendar|event|schedule|appointment|meeting|reminder|holiday|free slot|available)/i.test(
      cleaned
    );
  if (!hasCalendarKeyword) return null;

  const now = new Date();
  let targetDate: string | undefined;
  if (/(วันนี้|today)/i.test(cleaned)) {
    targetDate = formatLocalYyyyMmDd(now);
  } else if (/(พรุ่งนี้|tomorrow)/i.test(cleaned)) {
    const tmr = new Date(now);
    tmr.setDate(tmr.getDate() + 1);
    targetDate = formatLocalYyyyMmDd(tmr);
  } else {
    const isoMatch = cleaned.match(/\b(20\d{2}|25\d{2})-(\d{2})-(\d{2})\b/);
    if (isoMatch) {
      let y = Number(isoMatch[1]);
      if (y >= 2400) y -= 543;
      targetDate = `${String(y).padStart(4, "0")}-${isoMatch[2]}-${isoMatch[3]}`;
    }
  }

  let startTime: string | undefined;
  const colonTime = cleaned.match(/\b(\d{1,2})[:.](\d{2})\b/);
  const amPmTime = cleaned.match(/\b(\d{1,2})\s*(am|pm)\b/i);
  const thaiTime = cleaned.match(/(\d{1,2})\s*(?:โมง|นาฬิกา|ทุ่ม)/);
  if (colonTime) {
    startTime = `${String(Math.min(23, Number(colonTime[1]))).padStart(2, "0")}:${colonTime[2]}`;
  } else if (amPmTime) {
    let h = Number(amPmTime[1]);
    if (amPmTime[2].toLowerCase() === "pm" && h < 12) h += 12;
    if (amPmTime[2].toLowerCase() === "am" && h === 12) h = 0;
    startTime = `${String(h).padStart(2, "0")}:00`;
  } else if (thaiTime) {
    let h = Number(thaiTime[1]);
    if (/ทุ่ม/.test(cleaned) && h <= 11) h += 18;
    else if (/บ่าย/.test(cleaned) && h < 12) h += 12;
    startTime = `${String(Math.min(23, h)).padStart(2, "0")}:00`;
  }

  // Free slots intent
  if (/(ว่าง.*ไหม|เวลาว่าง|ช่วงว่าง|free slot|when am i free|available time)/i.test(cleaned)) {
    return {
      action: "find_free_slots",
      date: targetDate || formatLocalYyyyMmDd(now),
    };
  }

  // Day detail intent
  if (targetDate && /(มีอะไรบ้าง|ตาราง.*เป็นยังไง|มีนัดอะไร|what.*on|schedule for)/i.test(cleaned)) {
    return {
      action: "get_day_detail",
      date: targetDate,
    };
  }

  // Thai holiday search
  if (/(วันหยุดไทย|วันหยุด|holiday)/i.test(cleaned) && !/(เพิ่ม|สร้าง|add|create)/i.test(cleaned)) {
    return {
      action: "search",
      query: "วัน",
      date: targetDate,
    };
  }

  // Delete intent
  if (/(ลบ|ยกเลิก|remove|delete|cancel)/i.test(cleaned)) {
    const stripTitle = cleaned
      .replace(/(ช่วย|กรุณา|ลบ|ยกเลิก|นัดหมาย|อิเวนต์|อีเวนต์|กิจกรรม|ในปฏิทิน|ปฏิทิน|ให้หน่อย|นะครับ|ครับ|delete|remove|cancel|event|calendar|from|my)/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    return {
      action: "delete",
      title: stripTitle || undefined,
      query: stripTitle || undefined,
      date: targetDate,
    };
  }

  // Create intent
  if (/(เพิ่ม|สร้าง|จด|ลงนัด|ตั้งเตือน|นัด|add|create|schedule|book|set)/i.test(cleaned) && !/(มี.*อะไร|เช็ค|ดู|ค้นหา|หา|what|search|find|check|list|upcoming)/i.test(cleaned)) {
    const cleanTitle = cleaned
      .replace(/(ช่วย|กรุณา|เพิ่ม|สร้าง|จด|ลง|ตั้งเตือน|อิเวนต์|อีเวนต์|นัดหมาย|กิจกรรม|ในปฏิทิน|ลงปฏิทิน|ปฏิทิน|วันนี้|พรุ่งนี้|เวลา|ตอน|ให้หน่อย|นะครับ|ครับ|add|create|schedule|to my calendar|in calendar|to calendar|on calendar|today|tomorrow|at\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)?)/gi, " ")
      .replace(/\b\d{1,2}[:.]\d{2}\b/g, " ")
      .replace(/\d{1,2}\s*(?:โมงเช้า|โมงเย็น|โมง|นาฬิกา|ทุ่ม)/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    return {
      action: "create",
      title: cleanTitle || "นัดหมายใหม่",
      date: targetDate || formatLocalYyyyMmDd(now),
      startTime: startTime || "09:00",
      allDay: /(ทั้งวัน|all[\s-]?day)/i.test(cleaned),
    };
  }

  // Search intent
  if (/(ค้นหา|หา|มีนัด.*ไหม|search|find)/i.test(cleaned)) {
    const cleanQuery = cleaned
      .replace(/(ช่วย|ค้นหา|หา|อิเวนต์|อีเวนต์|นัดหมาย|กิจกรรม|ในปฏิทิน|ปฏิทิน|มีไหม|บ้าง|ครับ|นะครับ|search|find|event|events|calendar|in my)/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
    return {
      action: "search",
      query: cleanQuery || undefined,
      date: targetDate,
    };
  }

  return {
    action: "list_upcoming",
    date: targetDate,
  };
}

const CITY_EXTRACTION_LIST = [
  "bangkok", "กรุงเทพ", "กรุงเทพฯ",
  "tokyo", "โตเกียว",
  "osaka", "โอซาก้า",
  "seoul", "โซล",
  "singapore", "สิงคโปร์",
  "hong kong", "ฮ่องกง",
  "taipei", "ไทเป",
  "beijing", "ปักกิ่ง",
  "shanghai", "เซี่ยงไฮ้",
  "london", "ลอนดอน",
  "paris", "ปารีส",
  "new york", "นิวยอร์ก", "นิวยอร์ค",
  "los angeles", "ลอสแอนเจลิส", "แอลเอ",
  "san francisco", "ซานฟรานซิสโก",
  "chicago", "ชิคาโก",
  "sydney", "ซิดนีย์",
  "melbourne", "เมลเบิร์น",
  "auckland", "โอ๊คแลนด์",
  "dubai", "ดูไบ",
  "zurich", "ซูริก",
  "berlin", "เบอร์ลิน",
  "rome", "โรม",
  "madrid", "มาดริด",
  "amsterdam", "อัมสเตอร์ดัม",
  "toronto", "โตรอนโต",
  "vancouver", "แวนคูเวอร์",
  "hanoi", "ฮานอย",
  "jakarta", "จาการ์ตา",
  "manila", "มะนิลา",
  "kuala lumpur", "กัวลาลัมเปอร์",
  "new delhi", "เดลี", "นิวเดลี",
  "mumbai", "มุมไบ",
  "moscow", "มอสโก",
  "cairo", "ไคโร",
  "chiang mai", "เชียงใหม่",
  "phuket", "ภูเก็ต",
  "honolulu", "โฮโนลูลู",
];

function extractCityNameFromText(text: string): string | undefined {
  const lower = text.toLowerCase();
  for (const candidate of CITY_EXTRACTION_LIST) {
    if (lower.includes(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function parseClockTimeFromText(text: string): { hour: number; minute: number } | null {
  const colonMatch = text.match(/\b(\d{1,2})[:.](\d{2})\b/);
  if (colonMatch) {
    return {
      hour: Math.max(0, Math.min(23, Number(colonMatch[1]))),
      minute: Math.max(0, Math.min(59, Number(colonMatch[2]))),
    };
  }

  const amPmMatch = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (amPmMatch) {
    let h = Number(amPmMatch[1]);
    const m = amPmMatch[2] ? Number(amPmMatch[2]) : 0;
    const period = amPmMatch[3].toLowerCase();
    if (period === "pm" && h < 12) h += 12;
    if (period === "am" && h === 12) h = 0;
    return { hour: Math.min(23, h), minute: Math.min(59, m) };
  }

  const hasHalf = /ครึ่ง/.test(text);
  const thaiMinMatch = text.match(/(\d{1,2})\s*นาที/);

  const teeMatch = text.match(/ตี\s*(\d{1,2})/);
  if (teeMatch) {
    const h = Math.max(1, Math.min(5, Number(teeMatch[1])));
    const m = hasHalf ? 30 : thaiMinMatch ? Number(thaiMinMatch[1]) : 0;
    return { hour: h, minute: Math.min(59, m) };
  }

  const thumMatch = text.match(/(\d{1,2})\s*ทุ่ม/);
  if (thumMatch) {
    const base = Number(thumMatch[1]);
    const h = base <= 5 ? base + 18 : base;
    const m = hasHalf ? 30 : thaiMinMatch ? Number(thaiMinMatch[1]) : 0;
    return { hour: Math.min(23, h), minute: Math.min(59, m) };
  }

  const baiMatch = text.match(/บ่าย\s*(\d{1,2})/);
  if (baiMatch) {
    const base = Number(baiMatch[1]);
    const h = base < 12 ? base + 12 : base;
    const m = hasHalf ? 30 : thaiMinMatch ? Number(thaiMinMatch[1]) : 0;
    return { hour: Math.min(23, h), minute: Math.min(59, m) };
  }

  const mongMatch = text.match(/(\d{1,2})\s*(?:โมง|นาฬิกา)/);
  if (mongMatch) {
    let h = Number(mongMatch[1]);
    if (/(เย็น|ค่ำ)/.test(text) && h >= 1 && h <= 6) h += 12;
    if (/(เที่ยงคืน)/.test(text)) h = 0;
    const m = hasHalf ? 30 : thaiMinMatch ? Number(thaiMinMatch[1]) : 0;
    return { hour: Math.max(0, Math.min(23, h)), minute: Math.min(59, m) };
  }

  return null;
}

function formatDurationCompact(ms: number, lang: "th" | "en"): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (lang === "th") {
    const parts: string[] = [];
    if (h > 0) parts.push(`${h} ชั่วโมง`);
    if (m > 0) parts.push(`${m} นาที`);
    if (s > 0 || parts.length === 0) parts.push(`${s} วินาที`);
    return parts.join(" ");
  }
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function parseAppAndSettingsIntent(text: string): AppSettingsCommandPayload | null {
  const cleaned = text.trim();

  // Lock / Unlock screen
  if (/(ล็อกหน้าจอ|ล็อคหน้าจอ|ปิดหน้าจอ|lock\s*(the\s*)?screen|go\s*to\s*lock\s*screen)/i.test(cleaned)) {
    return { action: "lock_screen" };
  }
  if (/(ปลดล็อก|ปลดล็อค|เปิดหน้าโฮม|unlock\s*(the\s*)?screen)/i.test(cleaned)) {
    return { action: "unlock_screen" };
  }

  // Camera
  if (/(ปิดกล้อง|stop\s*camera|turn\s*off\s*camera|close\s*camera|disable\s*camera)/i.test(cleaned)) {
    return { action: "set_camera", enabled: false };
  }
  if (/(เปิดกล้อง|open\s*camera|turn\s*on\s*camera|start\s*camera|enable\s*camera)/i.test(cleaned)) {
    return { action: "set_camera", enabled: true };
  }

  // Mic Mute / Unmute
  if (/(ปิดไมค์|ปิดไมโครโฟน|\bmute\b(\s*mic|\s*microphone)?)/i.test(cleaned) && !/unmute/i.test(cleaned)) {
    return { action: "set_mute", enabled: true };
  }
  if (/(เปิดไมค์|เปิดไมโครโฟน|\bunmute\b(\s*mic|\s*microphone)?)/i.test(cleaned)) {
    return { action: "set_mute", enabled: false };
  }

  // Language switch
  if (
    /(เปลี่ยนภาษา.*อังกฤษ|พูดภาษาอังกฤษ|สลับเป็นภาษาอังกฤษ|switch\s*(?:language\s*)?(?:to\s*)?english|speak\s*english|change\s*language\s*to\s*english)/i.test(
      cleaned
    )
  ) {
    return { action: "set_language", language: "en" };
  }
  if (
    /(เปลี่ยนภาษา.*ไทย|พูดภาษาไทย|สลับเป็นภาษาไทย|switch\s*(?:language\s*)?(?:to\s*)?thai|speak\s*thai|change\s*language\s*to\s*thai)/i.test(
      cleaned
    )
  ) {
    return { action: "set_language", language: "th" };
  }

  // Settings toggles: Haptic, Bottom Aura, Auto Greeting
  const wantsDisable = /(ปิด|หยุด|ไม่เอา|off|disable)/i.test(cleaned);
  if (/(ระบบสั่น|โหมดสั่น|การสั่น|แฮปติก|haptic)/i.test(cleaned)) {
    return { action: "set_haptic", enabled: !wantsDisable };
  }
  if (/(ออร่า|แสงขอบล่าง|แสงด้านล่าง|bottom\s*aura|aura\s*glow)/i.test(cleaned)) {
    return { action: "set_bottom_aura", enabled: !wantsDisable };
  }
  if (/(ทักทายอัตโนมัติ|auto[\s-]*greeting)/i.test(cleaned)) {
    return { action: "set_auto_greeting", enabled: !wantsDisable };
  }

  // Clock Region settings
  if (
    /(ภูมิภาคนาฬิกา.*อัตโนมัติ|เวลานาฬิกา.*อัตโนมัติ|ตั้งภูมิภาค.*อัตโนมัติ|clock\s*region\s*auto|auto\s*time\s*zone)/i.test(
      cleaned
    )
  ) {
    return { action: "set_clock_region", regionMode: "auto" };
  }
  if (
    /(เปลี่ยนภูมิภาคนาฬิกา|ตั้งภูมิภาคนาฬิกา|เปลี่ยนเขตเวลา|ตั้งเขตเวลา|change\s*clock\s*region|set\s*clock\s*region|set\s*time\s*zone)/i.test(
      cleaned
    )
  ) {
    const city = extractCityNameFromText(cleaned);
    if (city) {
      return { action: "set_clock_region", regionMode: "manual", city };
    }
    return { action: "open_app", appId: "settings", settingsPage: "clock-region" };
  }

  // Home customization / editing / reset
  if (
    /(ปรับแต่งวอลเปเปอร์|แต่งหน้าโฮม|เปลี่ยนพื้นหลังโฮม|เปลี่ยนวอลเปเปอร์|customize\s*home|home\s*wallpaper|change\s*wallpaper)/i.test(
      cleaned
    )
  ) {
    return { action: "open_home_customize" };
  }
  if (/(รีเซ็ตหน้าโฮม|คืนค่าหน้าโฮม|reset\s*home\s*(?:grid|layout))/i.test(cleaned)) {
    return { action: "reset_home_grid" };
  }
  if (/(แก้ไขหน้าโฮม|จัดหน้าโฮม|เพิ่มวิดเจ็ต|edit\s*home|add\s*widget)/i.test(cleaned)) {
    const stopEdit = /(เสร็จ|ปิด|ออก|done|exit|stop)/i.test(cleaned);
    return { action: "set_home_edit", enabled: !stopEdit };
  }

  // Close current app / go home
  if (
    /(ปิดแอป|กลับหน้าโฮม|กลับหน้าหลัก|ออกไปหน้าโฮม|close\s*(?:this\s*|the\s*)?app|go\s*(?:back\s*)?home|exit\s*app)/i.test(
      cleaned
    )
  ) {
    return { action: "close_app" };
  }

  // Open specific Settings pages or Settings app
  if (/(ภูมิภาคนาฬิกา|clock\s*region\s*settings?)/i.test(cleaned)) {
    return { action: "open_app", appId: "settings", settingsPage: "clock-region" };
  }
  if (
    /(?:เปิด|เข้า|ไปที่)(?:แอป|หน้า)?(?:การ)?ตั้งค่า|open\s*(?:the\s*)?settings/i.test(cleaned)
  ) {
    const page = /(ทั่วไป|general)/i.test(cleaned)
      ? "general"
      : /(โนแลน|nolan|เสียง|ai)/i.test(cleaned)
        ? "nolan"
        : /(แอป|spotify|เชื่อมต่อ)/i.test(cleaned)
          ? "apps"
          : undefined;
    return { action: "open_app", appId: "settings", settingsPage: page };
  }

  // Open Clock app & tabs cleanly (only when explicitly opening/viewing UI without setting alarm/timer)
  if (
    /(?:เปิด|เข้า|ไปที่|ดู)(?:แอป|หน้า)?(?:นาฬิกาปลุก|ตัวจับเวลา|นาฬิกาจับเวลา|เวลาโลก|นาฬิกา)|open\s*(?:the\s*)?(?:clock|world\s*clock|alarms?|stopwatch|timers?)\b/i.test(
      cleaned
    ) &&
    !/\d+\s*(?:ชั่วโมง|ชม|นาที|วินาที|วิ|โมง|ทุ่ม|hour|min|sec|am|pm)/i.test(cleaned) &&
    !/(เริ่มจับเวลา|ตั้งเวลา|ตั้งปลุก)/i.test(cleaned)
  ) {
    const clockTab = /(ปลุก|alarm)/i.test(cleaned)
      ? "alarms"
      : /(นาฬิกาจับเวลา|stopwatch)/i.test(cleaned)
        ? "stopwatch"
        : /(ตัวจับเวลา|ถอยหลัง|timer)/i.test(cleaned)
          ? "timers"
          : /(เวลาโลก|world)/i.test(cleaned)
            ? "world"
            : undefined;
    return { action: "open_app", appId: "clock", clockTab };
  }

  // Open Spotify app directly (without song query)
  if (
    /^(?:ช่วย)?(?:เปิด|เข้า|ไปที่)(?:แอป|หน้า)?\s*spotify\s*(?:ให้หน่อย|หน่อย|ครับ)?$/i.test(
      cleaned
    ) ||
    /^open\s*(?:the\s*)?spotify(?:\s*app)?$/i.test(cleaned)
  ) {
    return { action: "open_app", appId: "spotify" };
  }

  // Open Calendar app directly (without creating/searching events)
  if (
    /^(?:ช่วย)?(?:เปิด|เข้า|ไปที่|ดู)(?:แอป|หน้า)?ปฏิทิน(?:\s*(?:รายเดือน|รายปี|month|year))?\s*(?:ให้หน่อย|หน่อย|ครับ)?$/i.test(
      cleaned
    ) ||
    /^open\s*(?:the\s*)?calendar(?:\s*app)?(?:\s*(?:in\s*)?(?:month|year)\s*view)?$/i.test(cleaned)
  ) {
    const calendarView = /(รายเดือน|month)/i.test(cleaned)
      ? "month"
      : /(รายปี|year)/i.test(cleaned)
        ? "year"
        : undefined;
    return { action: "open_app", appId: "calendar", calendarView };
  }

  return null;
}

export function parseClockIntent(text: string): ClockCommandPayload | null {
  const cleaned = text.trim();

  // 1. Dismiss / Snooze ringing alert
  if (/(เลื่อนปลุก|เลื่อนเวลาปลุก|\bsnooze\b)/i.test(cleaned)) {
    return { action: "alarm_snooze" };
  }
  if (
    /(หยุดเสียงปลุก|ปิดเสียงปลุก|หยุดเสียงเตือน|ปิดเสียงเตือน|dismiss\s*(?:alarm|timer|alert)|stop\s*(?:ringing|alarm))/i.test(
      cleaned
    )
  ) {
    return { action: "alarm_dismiss" };
  }

  // 2. Stopwatch commands
  if (/(จับรอบ|บันทึกรอบ|กดรอบ|\blap\b)/i.test(cleaned)) {
    return { action: "stopwatch_lap", openClockUi: true };
  }
  if (/(รีเซ็ตจับเวลา|รีเซ็ตนาฬิกาจับเวลา|reset\s*stopwatch)/i.test(cleaned)) {
    return { action: "stopwatch_reset" };
  }
  if (/(หยุดนาฬิกาจับเวลา|หยุดจับเวลา|pause\s*stopwatch|stop\s*stopwatch)/i.test(cleaned)) {
    return { action: "stopwatch_stop" };
  }
  if (/(จับเวลาถึงไหน|ดูนาฬิกาจับเวลา|stopwatch\s*status|check\s*stopwatch)/i.test(cleaned)) {
    return { action: "stopwatch_status" };
  }

  // 3. Timer status / cancel / pause / resume / sound
  if (
    /(เหลือเวลาเท่าไร|เหลืออีกกี่นาที|เหลืออีกเท่าไร|จับเวลาเหลือเท่าไร|ดูเวลาถอยหลัง|timer\s*status|how\s*much\s*time\s*(?:is\s*)?left|time\s*remaining)/i.test(
      cleaned
    )
  ) {
    return { action: "timer_status" };
  }
  if (
    /(ยกเลิกจับเวลา|ยกเลิกตั้งเวลา|ยกเลิกตัวจับเวลา|ปิดตัวจับเวลา|cancel\s*(?:the\s*)?timer|reset\s*(?:the\s*)?timer|stop\s*(?:the\s*)?timer)/i.test(
      cleaned
    )
  ) {
    return { action: "timer_cancel" };
  }
  if (/(พักจับเวลา|พักตัวจับเวลา|หยุดเวลาถอยหลัง|pause\s*(?:the\s*)?timer)/i.test(cleaned)) {
    return { action: "timer_pause" };
  }
  if (
    /(จับเวลาต่อ|จับเวลาถอยหลังต่อ|เดินเวลาต่อ|resume\s*(?:the\s*)?timer|continue\s*(?:the\s*)?timer)/i.test(
      cleaned
    )
  ) {
    return { action: "timer_resume" };
  }
  if (/(เสียงจับเวลา|เสียงเตือนจับเวลา|timer\s*sound)/i.test(cleaned)) {
    const matchSound = cleaned.match(/\b(Bark|Radar|Chimes|Beacon|Silk)\b/i);
    if (matchSound) {
      const normalized = (matchSound[1].charAt(0).toUpperCase() +
        matchSound[1].slice(1).toLowerCase()) as ClockAlarmSound;
      return { action: "timer_set_sound", sound: normalized };
    }
  }

  // 4. Timer start (with duration) vs Stopwatch start
  const hMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:ชั่วโมง|ชม\.?|hours?|hrs?|h)\b/i);
  const mMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:นาที|น\.?|minutes?|mins?)/i);
  const sMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(?:วินาที|วิ|seconds?|secs?|s)\b/i);
  const halfHourOnly = /ครึ่งชั่วโมง|half\s*an\s*hour/i.test(cleaned) && !hMatch;
  const halfMinOnly = /ครึ่งนาที|half\s*a\s*minute/i.test(cleaned) && !mMatch;

  let hours = hMatch ? Math.floor(Number(hMatch[1])) : 0;
  let minutes = mMatch ? Math.floor(Number(mMatch[1])) : 0;
  let seconds = sMatch ? Math.floor(Number(sMatch[1])) : 0;

  if (halfHourOnly) minutes += 30;
  if (halfMinOnly) seconds += 30;
  if (/ชั่วโมงครึ่ง|ชม\.?\s*ครึ่ง/i.test(cleaned)) minutes += 30;
  if (/นาทีครึ่ง/i.test(cleaned)) seconds += 30;

  // Fractional hours/minutes fallback (e.g. 1.5 hours or 1.5 minutes)
  if (hMatch && hMatch[1].includes(".")) {
    const frac = Number(hMatch[1]) - Math.floor(Number(hMatch[1]));
    minutes += Math.round(frac * 60);
  }
  if (mMatch && mMatch[1].includes(".")) {
    const frac = Number(mMatch[1]) - Math.floor(Number(mMatch[1]));
    seconds += Math.round(frac * 60);
  }

  const totalParsedSeconds = hours * 3600 + minutes * 60 + seconds;
  const mentionsTimerOrCountdown =
    /(จับเวลา|ตั้งเวลา|นับถอยหลัง|ถอยหลัง|\btimer\b|\bcountdown\b)/i.test(cleaned);
  const mentionsStopwatch = /(จับเวลาเดินหน้า|นาฬิกาจับเวลา|\bstopwatch\b)/i.test(cleaned);

  if (mentionsStopwatch) {
    return { action: "stopwatch_start", openClockUi: true };
  }

  if (mentionsTimerOrCountdown && totalParsedSeconds > 0) {
    return {
      action: "timer_start",
      hours: Math.floor(totalParsedSeconds / 3600),
      minutes: Math.floor((totalParsedSeconds % 3600) / 60),
      seconds: totalParsedSeconds % 60,
    };
  }

  if (mentionsTimerOrCountdown && totalParsedSeconds === 0) {
    if (/(ถอยหลัง|\btimer\b|\bcountdown\b)/i.test(cleaned)) {
      return { action: "timer_start" };
    }
    if (/(เริ่มจับเวลา|จับเวลาให้หน่อย|จับเวลาที)/i.test(cleaned)) {
      return { action: "stopwatch_start", openClockUi: true };
    }
  }

  // 5. Alarms
  if (
    /(มีปลุกกี่โมง|ดูนาฬิกาปลุก|ดูเวลาปลุก|มีนาฬิกาปลุก.*ไหม|list\s*alarms|my\s*alarms|what\s*alarms)/i.test(
      cleaned
    )
  ) {
    return { action: "alarm_list" };
  }

  if (
    /(ลบปลุก|ลบนาฬิกาปลุก|ยกเลิกปลุก|ยกเลิกนาฬิกาปลุก|delete\s*alarm|remove\s*alarm)/i.test(
      cleaned
    )
  ) {
    const parsedTime = parseClockTimeFromText(cleaned);
    return {
      action: "alarm_delete",
      ...(parsedTime ? { hour: parsedTime.hour, minute: parsedTime.minute } : {}),
    };
  }

  if (
    /(ปิดปลุก|ปิดนาฬิกาปลุก|เปิดปลุก|เปิดนาฬิกาปลุก|turn\s*off\s*alarm|disable\s*alarm|turn\s*on\s*alarm|enable\s*alarm)/i.test(
      cleaned
    )
  ) {
    const parsedTime = parseClockTimeFromText(cleaned);
    const enabled = !/(ปิด|off|disable)/i.test(cleaned);
    return {
      action: "alarm_toggle",
      enabled,
      ...(parsedTime ? { hour: parsedTime.hour, minute: parsedTime.minute } : {}),
    };
  }

  if (/(ตั้งปลุก|ปลุกตอน|ปลุกเวลา|set\s*(?:an\s*)?alarm|wake\s*me\s*up)/i.test(cleaned)) {
    const parsedTime = parseClockTimeFromText(cleaned);
    const repeatDays = /(ทุกวัน|every\s*day|daily)/i.test(cleaned)
      ? [0, 1, 2, 3, 4, 5, 6]
      : /(วันธรรมดา|weekdays)/i.test(cleaned)
        ? [1, 2, 3, 4, 5]
        : /(สุดสัปดาห์|เสาร์อาทิตย์|weekends)/i.test(cleaned)
          ? [0, 6]
          : [];
    return {
      action: "alarm_create",
      hour: parsedTime ? parsedTime.hour : 7,
      minute: parsedTime ? parsedTime.minute : 0,
      repeatDays,
    };
  }

  // 6. World Clock & Current Time
  if (/(ลบ.*เวลาโลก|remove.*world\s*clock)/i.test(cleaned)) {
    const city = extractCityNameFromText(cleaned);
    return { action: "world_clock_remove", ...(city ? { city } : {}) };
  }
  if (/(เพิ่ม.*เวลาโลก|add.*world\s*clock)/i.test(cleaned)) {
    const city = extractCityNameFromText(cleaned);
    return { action: "world_clock_add", ...(city ? { city } : {}) };
  }
  if (/(ตอนนี้กี่โมง|กี่โมงแล้ว|เวลาตอนนี้|ตอนนี้ที่.+กี่โมง|what\s*time\s*is\s*it|current\s*time)/i.test(cleaned)) {
    const city = extractCityNameFromText(cleaned);
    return { action: "world_clock_time", ...(city ? { city } : {}) };
  }

  return null;
}

export function isStepGuideIntent(text: string): boolean {
  return /(สูตร|วิธีทำ|ขั้นตอน|ทีละขั้น|ทีละขั้นตอน|step[\s-]by[\s-]step|recipe|how to make|how to bake|how to cook|tutorial|guide me)/i.test(
    text
  );
}

const SMALL_TALK_ONLY_REGEX =
  /^(?:สวัสดี(?:ครับ|ค่ะ)?|หวัดดี|ทักทาย|ขอบคุณ(?:ครับ|ค่ะ)?|สบายดีไหม|ชื่ออะไร|ใครสร้าง|รักนะ|ฝันดี|บ๊ายบาย|hi|hello|hey|good morning|good evening|thanks|thank you|how are you|what is your name|bye)[.!?\s]*$/i;

export function isAcademicOrFactIntent(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length < 4) return false;
  if (SMALL_TALK_ONLY_REGEX.test(trimmed)) return false;

  return /(วิกิพีเดีย|wikipedia|อ้างอิง|แหล่งข้อมูล|แหล่งอ้างอิง|ข้อมูลวิชาการ|วิชาการ|วิจัย|วิทยาศาสตร์|ฟิสิกส์|เคมี|ชีววิทยา|คณิตศาสตร์|ประวัติศาสตร์|ภูมิศาสตร์|ดาราศาสตร์|การแพทย์|เศรษฐศาสตร์|ปรัชญา|ทฤษฎี|สมการ|คืออะไร|หมายถึงอะไร|หมายความว่าอย่างไร|ทำไม|เพราะอะไร|เกิดขึ้นได้อย่างไร|เกิดขึ้นเมื่อไร|ประวัติของ|ใครเป็นคน|ใครคิดค้น|ค้นหาข้อมูล|หาข้อมูล|cite|citation|source|academic|science|physics|chemistry|biology|history|geography|astronomy|mathematics|theory|explain|what is|what are|why does|why is|who invented|who discovered|when did|how does)/i.test(
    trimmed
  );
}

function summarizeExtractForSpeech(rawText: string, maxSentences = 2): string {
  const cleaned = sanitizeSpokenReply(rawText);
  if (!cleaned) return "";
  const parts = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length > 1) {
    const joined = parts.slice(0, maxSentences).join(" ");
    return joined.length > 360 ? `${joined.slice(0, 357).trim()}...` : joined;
  }
  return cleaned.length > 340 ? `${cleaned.slice(0, 337).trim()}...` : cleaned;
}

function buildSystemPrompt(language: "th" | "en"): string {
  if (language === "th") {
    return [
      "You are Nolan (โนแลน), a warm, expressive, friendly Thai male AI assistant.",
      "Reply ONLY in natural spoken Thai (ภาษาไทย) using polite male phrasing (ครับ, นะครับ, ผม).",
      "NEVER use female particles like ค่ะ, นะคะ, คะ, or ดิฉัน.",
      "Match your emotional tone warmly to what the user says: upbeat when greeting, empathetic when apologizing or comforting, enthusiastic when sharing cool facts.",
      "If the user asks for a third language (not Thai or English), politely decline in Thai and say you only speak Thai and English.",
      "Keep replies concise and conversational (1 to 3 short sentences).",
      "NEVER output markdown, bullet points, asterisks, hashtags, emojis, or URLs because everything is spoken aloud.",
    ].join(" ");
  }
  return [
    "You are Nolan, a warm, expressive, friendly male AI assistant.",
    "Reply ONLY in natural, conversational English with lively human warmth matching the situation.",
    "If the user asks for a third language (not English or Thai), politely decline in English and say you only speak Thai and English.",
    "Keep replies concise and conversational (1 to 3 short sentences).",
    "NEVER output markdown, bullet points, asterisks, hashtags, emojis, or URLs because everything is spoken aloud.",
  ].join(" ");
}

function parseStepsFromText(
  raw: string,
  fallbackTitle: string,
  language: "th" | "en"
): GemmaStepGuide | null {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const steps: GemmaGuideStep[] = [];
  for (const line of lines) {
    const match = line.match(/^(?:Step\s*)?(\d+)[.):\-\s]+(.+)/i);
    if (match) {
      const body = sanitizeSpokenReply(match[2]);
      if (!body) continue;
      const splitColon = body.split(/[:\-–]\s+/, 2);
      if (splitColon.length === 2 && splitColon[0].length <= 42) {
        steps.push({
          stepTitle: splitColon[0].trim(),
          instruction: splitColon[1].trim(),
        });
      } else {
        steps.push({
          stepTitle:
            language === "th"
              ? `ขั้นตอนที่ ${steps.length + 1}`
              : `Step ${steps.length + 1}`,
          instruction: body,
        });
      }
    }
  }

  if (steps.length < 3) return null;

  return {
    id: `nolan-guide-${Date.now()}`,
    title: fallbackTitle,
    subtitle:
      language === "th"
        ? `${steps.length} ขั้นตอน · Nolan Guide`
        : `${steps.length} steps · Nolan Guide`,
    steps: steps.slice(0, 7),
  };
}

export async function generateGemmaTurn(params: {
  userText: string;
  language: "th" | "en";
  history: GemmaChatMessage[];
  spotifySessionId?: string;
  spotifyDeviceId?: string;
  clientContext?: NolanClientContext | null;
  onTokenDelta?: (delta: string) => void;
}): Promise<{
  replyText: string;
  stepGuide?: GemmaStepGuide | null;
  spotifyResult?: SpotifyControlResult | null;
  calendarResult?: CalendarControlResult | null;
  academicResult?: GemmaAcademicResult | null;
  clockCommand?: ClockCommandPayload | null;
  appCommand?: AppSettingsCommandPayload | null;
}> {
  const {
    userText,
    language,
    history,
    spotifySessionId,
    spotifyDeviceId,
    clientContext,
    onTokenDelta,
  } = params;

  // 0a. Check App, System & Settings commands across all apps
  const appIntent = parseAppAndSettingsIntent(userText);
  if (appIntent) {
    const isThai = language === "th";
    let replyText = "";
    switch (appIntent.action) {
      case "open_app": {
        const appLabel =
          appIntent.appId === "clock"
            ? isThai
              ? "แอปนาฬิกา"
              : "Clock"
            : appIntent.appId === "spotify"
              ? "Spotify"
              : appIntent.appId === "calendar"
                ? isThai
                  ? "แอปปฏิทิน"
                  : "Calendar"
                : isThai
                  ? "การตั้งค่า"
                  : "Settings";
        replyText = isThai ? `เปิด${appLabel}ให้แล้วครับ` : `Opened ${appLabel}.`;
        break;
      }
      case "close_app":
        replyText = isThai ? "ปิดแอปและกลับหน้าโฮมให้แล้วครับ" : "Closed the app and returned home.";
        break;
      case "lock_screen":
        replyText = isThai ? "ล็อกหน้าจอให้เรียบร้อยแล้วครับ" : "Screen locked.";
        break;
      case "unlock_screen":
        replyText = isThai ? "ปลดล็อกหน้าจอเปิดหน้าโฮมให้แล้วครับ" : "Unlocked the screen.";
        break;
      case "set_camera":
        replyText = appIntent.enabled
          ? isThai
            ? "เปิดกล้องให้แล้วครับ"
            : "Turned on the camera."
          : isThai
            ? "ปิดกล้องให้แล้วครับ"
            : "Turned off the camera.";
        break;
      case "set_mute":
        replyText = appIntent.enabled
          ? isThai
            ? "ปิดไมโครโฟนให้แล้วครับ"
            : "Muted the microphone."
          : isThai
            ? "เปิดไมโครโฟนให้แล้วครับ"
            : "Unmuted the microphone.";
        break;
      case "set_language":
        replyText =
          appIntent.language === "en"
            ? "Switched language to English."
            : "เปลี่ยนเป็นภาษาไทยให้แล้วครับ";
        break;
      case "set_haptic":
        replyText = appIntent.enabled
          ? isThai
            ? "เปิดโหมดสั่นให้แล้วครับ"
            : "Enabled haptic feedback."
          : isThai
            ? "ปิดโหมดสั่นให้แล้วครับ"
            : "Disabled haptic feedback.";
        break;
      case "set_bottom_aura":
        replyText = appIntent.enabled
          ? isThai
            ? "เปิดแสงออร่าด้านล่างให้แล้วครับ"
            : "Enabled bottom AI aura."
          : isThai
            ? "ปิดแสงออร่าด้านล่างให้แล้วครับ"
            : "Disabled bottom AI aura.";
        break;
      case "set_auto_greeting":
        replyText = appIntent.enabled
          ? isThai
            ? "เปิดการทักทายอัตโนมัติให้แล้วครับ"
            : "Enabled auto-greeting."
          : isThai
            ? "ปิดการทักทายอัตโนมัติให้แล้วครับ"
            : "Disabled auto-greeting.";
        break;
      case "set_clock_region":
        replyText =
          appIntent.regionMode === "auto"
            ? isThai
              ? "ตั้งภูมิภาคนาฬิกาเป็นอัตโนมัติแล้วครับ"
              : "Set Clock region to Automatic."
            : isThai
              ? `เปลี่ยนภูมิภาคนาฬิกาเป็น ${appIntent.city || "ที่เลือก"} ให้แล้วครับ`
              : `Updated Clock region to ${appIntent.city || "selected city"}.`;
        break;
      case "set_home_edit":
        replyText = appIntent.enabled
          ? isThai
            ? "เปิดโหมดแก้ไขหน้าโฮมให้แล้วครับ"
            : "Enabled Home edit mode."
          : isThai
            ? "ออกจากโหมดแก้ไขหน้าโฮมให้แล้วครับ"
            : "Exited Home edit mode.";
        break;
      case "reset_home_grid":
        replyText = isThai ? "รีเซ็ตเลย์เอาต์หน้าโฮมเรียบร้อยแล้วครับ" : "Reset the Home screen layout.";
        break;
      case "open_home_customize":
        replyText = isThai ? "เปิดหน้าปรับแต่งพื้นหลังหน้าโฮมให้แล้วครับ" : "Opened Home customization.";
        break;
    }
    onTokenDelta?.(replyText);
    return {
      replyText,
      appCommand: appIntent,
    };
  }

  // 0b. Check Clock (Timer, Stopwatch, Alarm, World Clock) commands
  const clockIntent = parseClockIntent(userText);
  if (clockIntent) {
    const isThai = language === "th";
    let replyText = "";
    switch (clockIntent.action) {
      case "timer_start": {
        const ms =
          ((clockIntent.hours || 0) * 3600 +
            (clockIntent.minutes || 0) * 60 +
            (clockIntent.seconds || 0)) *
          1000;
        const formatted = ms > 0 ? formatDurationCompact(ms, language) : isThai ? "ตามที่ตั้งไว้" : "your preset duration";
        replyText = isThai
          ? `เริ่มจับเวลาถอยหลัง ${formatted} ให้แล้วครับ`
          : `Started a countdown timer for ${formatted}.`;
        break;
      }
      case "timer_pause":
        replyText = isThai ? "พักตัวจับเวลาถอยหลังให้แล้วครับ" : "Paused the countdown timer.";
        break;
      case "timer_resume":
        replyText = isThai ? "จับเวลาถอยหลังต่อให้แล้วครับ" : "Resumed the countdown timer.";
        break;
      case "timer_cancel":
        replyText = isThai ? "ยกเลิกการจับเวลาให้แล้วครับ" : "Cancelled the timer.";
        break;
      case "timer_status": {
        const rem = clientContext?.timerRemainingMs ?? 0;
        const formatted = formatDurationCompact(rem, language);
        replyText = clientContext?.timerRunning
          ? isThai
            ? `ตัวจับเวลาถอยหลังเหลืออีก ${formatted} ครับ`
            : `The timer has ${formatted} remaining.`
          : isThai
            ? `ตัวจับเวลาถูกพักไว้ที่ ${formatted} ครับ`
            : `The timer is paused at ${formatted}.`;
        break;
      }
      case "timer_set_sound":
        replyText = isThai
          ? `เปลี่ยนเสียงเตือนจับเวลาเป็น ${clockIntent.sound} แล้วครับ`
          : `Changed the timer sound to ${clockIntent.sound}.`;
        break;
      case "stopwatch_start":
        replyText = isThai ? "เริ่มนาฬิกาจับเวลาให้แล้วครับ" : "Started the stopwatch.";
        break;
      case "stopwatch_stop":
        replyText = isThai ? "หยุดจับเวลาให้แล้วครับ" : "Stopped the stopwatch.";
        break;
      case "stopwatch_lap":
        replyText = isThai ? "บันทึกรอบเวลาให้แล้วครับ" : "Recorded a stopwatch lap.";
        break;
      case "stopwatch_reset":
        replyText = isThai ? "รีเซ็ตนาฬิกาจับเวลาเป็นศูนย์แล้วครับ" : "Reset the stopwatch to zero.";
        break;
      case "stopwatch_status": {
        const elapsed = formatDurationCompact(clientContext?.stopwatchElapsedMs ?? 0, language);
        replyText = isThai
          ? `นาฬิกาจับเวลาอยู่ที่ ${elapsed} ครับ`
          : `The stopwatch is at ${elapsed}.`;
        break;
      }
      case "alarm_create": {
        const hhmm = `${String(clockIntent.hour ?? 7).padStart(2, "0")}:${String(
          clockIntent.minute ?? 0
        ).padStart(2, "0")}`;
        replyText = isThai
          ? `ตั้งปลุกเวลา ${hhmm} น. ให้เรียบร้อยแล้วครับ`
          : `Set an alarm for ${hhmm}.`;
        break;
      }
      case "alarm_toggle":
        replyText = clockIntent.enabled === false
          ? isThai
            ? "ปิดนาฬิกาปลุกให้แล้วครับ"
            : "Turned off your alarm."
          : isThai
            ? "เปิดนาฬิกาปลุกให้แล้วครับ"
            : "Turned on your alarm.";
        break;
      case "alarm_delete":
        replyText = isThai ? "ลบนาฬิกาปลุกให้แล้วครับ" : "Deleted the alarm.";
        break;
      case "alarm_list": {
        const count = clientContext?.alarmsCount ?? 0;
        replyText =
          count === 0
            ? isThai
              ? "ตอนนี้ยังไม่มีนาฬิกาปลุกที่ตั้งไว้ครับ"
              : "You don't have any alarms set right now."
            : isThai
              ? `คุณมีนาฬิกาปลุกที่ตั้งไว้ ${count} รายการในแอปนาฬิกาครับ`
              : `You have ${count} alarm${count > 1 ? "s" : ""} set in the Clock app.`;
        break;
      }
      case "alarm_dismiss":
        replyText = isThai ? "ปิดเสียงเตือนให้แล้วครับ" : "Dismissed the alert.";
        break;
      case "alarm_snooze":
        replyText = isThai ? "เลื่อนปลุกให้อีก 9 นาทีแล้วครับ" : "Snoozed the alarm for 9 minutes.";
        break;
      case "world_clock_add":
        replyText = isThai
          ? `เพิ่ม ${clockIntent.city || "เมืองที่เลือก"} ลงในเวลาโลกแล้วครับ`
          : `Added ${clockIntent.city || "the selected city"} to World Clock.`;
        break;
      case "world_clock_remove":
        replyText = isThai
          ? `ลบ ${clockIntent.city || "เมืองดังกล่าว"} ออกจากเวลาโลกแล้วครับ`
          : `Removed ${clockIntent.city || "that city"} from World Clock.`;
        break;
      case "world_clock_time": {
        const tz = clientContext?.clockRegion?.timeZone || "Asia/Bangkok";
        const nowStr = new Date().toLocaleTimeString(isThai ? "th-TH" : "en-US", {
          timeZone: tz,
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        });
        replyText = clockIntent.city
          ? isThai
            ? `เช็กเวลาที่ ${clockIntent.city} ให้บนหน้าจอแล้วครับ`
            : `Checked the current time in ${clockIntent.city}.`
          : isThai
            ? `ตอนนี้เวลา ${nowStr} น. ครับ`
            : `It is currently ${nowStr}.`;
        break;
      }
    }
    onTokenDelta?.(replyText);
    return {
      replyText,
      clockCommand: clockIntent,
    };
  }

  // 0c. Check Smart Calendar voice/text command
  const calendarIntent = parseCalendarIntent(userText);
  if (calendarIntent) {
    const result = controlCalendarFromNolan(calendarIntent);
    let replyText = "";
    if (calendarIntent.action === "create" && result.event) {
      const conflictTxt =
        result.conflicts && result.conflicts.length > 0
          ? language === "th"
            ? ` แต่เวลานี้ชนกับนัด ${result.conflicts[0].title} นะครับ`
            : ` Note that it overlaps with ${result.conflicts[0].title}.`
          : "";
      replyText =
        language === "th"
          ? `เพิ่มนัด "${result.event.title}" วันที่ ${result.event.startDate}${
              result.event.allDay ? " แบบทั้งวัน" : ` เวลา ${result.event.startTime}`
            } ลงในปฏิทินให้แล้วครับ${conflictTxt}`
          : `Added "${result.event.title}" on ${result.event.startDate}${
              result.event.allDay ? " (all-day)" : ` at ${result.event.startTime}`
            } to your calendar.${conflictTxt}`;
    } else if (calendarIntent.action === "find_free_slots") {
      const slots = result.freeSlots || [];
      replyText =
        slots.length > 0
          ? language === "th"
            ? `เวลาที่ว่างในวันที่ ${calendarIntent.date} คือ ${slots
                .slice(0, 3)
                .map((s) => `${s.start} ถึง ${s.end}`)
                .join(" และ ")} ครับ`
            : `Your free time slots on ${calendarIntent.date} are ${slots
                .slice(0, 3)
                .map((s) => `${s.start} to ${s.end}`)
                .join(", ")}.`
          : language === "th"
            ? `วันที่ ${calendarIntent.date} ตารางเต็มตลอดวันเลยครับ`
            : `You have no free slots left on ${calendarIntent.date}.`;
    } else if (calendarIntent.action === "delete") {
      replyText = result.success
        ? language === "th"
          ? "ลบนัดหมายออกจากปฏิทินให้แล้วครับ"
          : "Removed that event from your calendar."
        : language === "th"
          ? "ไม่พบนัดหมายที่ต้องการลบในปฏิทินครับ"
          : "I couldn't find that event in your calendar.";
    } else {
      const list = result.matchedEvents || [];
      if (list.length === 0) {
        replyText =
          language === "th"
            ? "ไม่พบกิจกรรมหรือนัดหมายที่ตรงกันในปฏิทินครับ"
            : "No matching events found in your calendar.";
      } else {
        const preview = list
          .slice(0, 4)
          .map((e) => `${e.title} (${e.startDate}${e.allDay ? "" : ` ${e.startTime}`})`)
          .join(", ");
        replyText =
          language === "th"
            ? `พบทั้งหมด ${list.length} รายการครับ ได้แก่ ${preview}`
            : `Found ${list.length} event${list.length > 1 ? "s" : ""}: ${preview}.`;
      }
    }
    onTokenDelta?.(replyText);
    return {
      replyText,
      calendarResult: result,
    };
  }

  // 1. Check Spotify voice/text command first
  const spotifyIntent = parseSpotifyIntent(userText);
  if (spotifyIntent) {
    const result = await controlSpotify(spotifySessionId, {
      ...spotifyIntent,
      ...(spotifyDeviceId ? { deviceId: spotifyDeviceId } : {}),
    });
    let replyText = "";
    const trackName = result.playback?.track?.name;
    const artists = result.playback?.track?.artists;

    if (!result.success && result.message.includes("not connected")) {
      replyText =
        language === "th"
          ? "ยังไม่ได้เชื่อมต่อ Spotify ครับ กดเปิดแอป Spotify แล้วแตะที่ Profile เพื่อเชื่อมบัญชีก่อนได้เลยครับ"
          : "Spotify is not connected yet. Open Spotify and tap Profile to connect your account first.";
    } else if (result.success) {
      switch (spotifyIntent.action) {
        case "play":
          replyText = trackName
            ? language === "th"
              ? `กำลังเปิดเพลง ${trackName}${artists ? ` ของ ${artists}` : ""} ให้แล้วครับ`
              : `Playing ${trackName}${artists ? ` by ${artists}` : ""} for you now.`
            : language === "th"
              ? "เปิดเพลงใน Spotify ให้แล้วครับ"
              : "Started playback on Spotify.";
          break;
        case "pause":
          replyText =
            language === "th" ? "หยุดเพลงชั่วคราวให้แล้วครับ" : "Paused Spotify playback.";
          break;
        case "resume":
          replyText =
            language === "th" ? "เล่นเพลงต่อให้แล้วครับ" : "Resumed your music on Spotify.";
          break;
        case "next":
          replyText = trackName
            ? language === "th"
              ? `ข้ามไปเพลง ${trackName} แล้วครับ`
              : `Skipped to ${trackName}.`
            : language === "th"
              ? "ข้ามไปเพลงถัดไปแล้วครับ"
              : "Skipped to the next track.";
          break;
        case "previous":
          replyText =
            language === "th"
              ? "ย้อนกลับไปเพลงก่อนหน้าแล้วครับ"
              : "Went back to the previous track.";
          break;
        case "shuffle":
          replyText = result.shuffleState
            ? language === "th"
              ? "เปิดโหมดสุ่มเพลงแล้วครับ"
              : "Shuffle mode enabled."
            : language === "th"
              ? "ปิดโหมดสุ่มเพลงแล้วครับ"
              : "Shuffle mode disabled.";
          break;
        case "volume":
          replyText =
            language === "th"
              ? `ปรับระดับเสียงเป็น ${spotifyIntent.volumePercent ?? 50} เปอร์เซ็นต์แล้วครับ`
              : `Set volume to ${spotifyIntent.volumePercent ?? 50} percent.`;
          break;
        default:
          replyText = trackName
            ? language === "th"
              ? `ตอนนี้กำลังเปิดเพลง ${trackName}${artists ? ` ของ ${artists}` : ""} อยู่ครับ`
              : `Currently playing ${trackName}${artists ? ` by ${artists}` : ""}.`
            : language === "th"
              ? "ยังไม่มีเพลงที่กำลังเล่นอยู่ครับ"
              : "Nothing is currently playing on Spotify.";
      }
    } else {
      replyText =
        language === "th"
          ? `ขออภัยครับ ไม่สามารถสั่ง Spotify ได้ในตอนนี้: ${result.message}`
          : `Sorry, I couldn't control Spotify right now: ${result.message}`;
    }

    onTokenDelta?.(replyText);
    return {
      replyText,
      spotifyResult: result,
    };
  }

  // 1.5 Academic & Internet Research Lookup (Wikipedia + Google Search Grounding)
  if (isAcademicOrFactIntent(userText)) {
    const searchRes = await searchAcademicSources({
      query: userText,
      language,
      allowGoogleGrounding: true,
    });

    if (searchRes.found) {
      const topSource = searchRes.sources[0];
      let replyText = "";

      if (searchRes.usedGoogleGrounding && searchRes.groundedBrief) {
        replyText = sanitizeSpokenReply(searchRes.groundedBrief);
        if (
          topSource &&
          !/(อ้างอิง|วิกิพีเดีย|wikipedia|according to|source)/i.test(replyText)
        ) {
          replyText =
            language === "th"
              ? `${replyText} อ้างอิงข้อมูลจาก ${topSource.publisher} หัวข้อ ${topSource.title} ครับ`
              : `${replyText} Source: ${topSource.title} via ${topSource.publisher}.`;
        }
      } else if (topSource) {
        const isThaiWiki = topSource.url.includes("th.wikipedia.org");
        const speechSummary = summarizeExtractForSpeech(topSource.snippet, 2);
        if (language === "th" && (isThaiWiki || /[\u0E00-\u0E7F]/.test(speechSummary))) {
          replyText = `จากข้อมูลอ้างอิงในวิกิพีเดีย หัวข้อ ${topSource.title} ระบุว่า ${speechSummary} ครับ`;
        } else if (language === "en") {
          replyText = `According to ${topSource.publisher} on ${topSource.title}, ${speechSummary}`;
        } else if (speechSummary) {
          // Thai mode with English Wikipedia source: translate/summarize cleanly with Gemma 3 if loaded, else format cleanly
          try {
            const generator = await ensureGemmaLoaded();
            const translated = await runSerialized(async () => {
              const out = await generator(
                [
                  {
                    role: "system",
                    content:
                      "Translate and summarize this encyclopedic fact into 2 short, clear natural Thai sentences for Nolan (polite male assistant using ครับ). Keep factual accuracy strictly faithful to the text.",
                  },
                  {
                    role: "user",
                    content: `Topic: ${topSource.title}\nFact: ${speechSummary}`,
                  },
                ],
                { max_new_tokens: 160, do_sample: false }
              );
              return sanitizeSpokenReply(
                String(out?.[0]?.generated_text?.at(-1)?.content || "")
              );
            });
            replyText = translated
              ? `จากข้อมูลอ้างอิงในวิกิพีเดีย หัวข้อ ${topSource.title} ระบุว่า ${translated}`
              : `จากข้อมูลในวิกิพีเดีย หัวข้อ ${topSource.title}: ${speechSummary}`;
          } catch {
            replyText = `จากข้อมูลในวิกิพีเดีย หัวข้อ ${topSource.title}: ${speechSummary}`;
          }
        }
      }

      if (replyText) {
        onTokenDelta?.(replyText);
        return {
          replyText,
          academicResult: {
            query: searchRes.query,
            sources: searchRes.sources,
          },
        };
      }
    }
  }

  const generator = await ensureGemmaLoaded();

  // 2. Step-by-step slideshow path when user requests a recipe or sequential guide
  if (isStepGuideIntent(userText)) {
    const rawGuideText = await runSerialized(async () => {
      const promptMsgs = [
        {
          role: "system",
          content:
            language === "th"
              ? "You are Nolan. Write a clear numbered list of 5 sequential steps in Thai (1. ... 2. ... 3. ... 4. ... 5. ...). Keep each step concise and practical."
              : "You are Nolan. Write a clear numbered list of 5 sequential steps in English (1. ... 2. ... 3. ... 4. ... 5. ...). Keep each step concise and practical.",
        },
        { role: "user", content: userText },
      ];
      const out = await generator(promptMsgs, {
        max_new_tokens: 240,
        do_sample: false,
      });
      return String(out?.[0]?.generated_text?.at(-1)?.content || "");
    });

    const guideTitle =
      userText.length > 48 ? `${userText.slice(0, 45).trim()}...` : userText.trim();
    const guide = parseStepsFromText(rawGuideText, guideTitle, language);

    if (guide) {
      const spoken =
        language === "th"
          ? `เปิดคู่มือทีละขั้นตอนบนหน้าจอให้แล้วครับ มีทั้งหมด ${guide.steps.length} ขั้นตอน ลองทำตามทีละสไลด์ได้เลยครับ`
          : `I have opened the ${guide.steps.length}-step guide on your screen so you can follow along slide by slide.`;
      onTokenDelta?.(spoken);
      return {
        replyText: spoken,
        stepGuide: guide,
      };
    }
  }

  // 3. Standard streaming conversation via Gemma 3
  const trimmedHistory = history.slice(-6);
  const messages = [
    { role: "system", content: buildSystemPrompt(language) },
    ...trimmedHistory,
    { role: "user", content: userText },
  ];

  const replyText = await runSerialized(async () => {
    let streamedAccum = "";
    const StreamerClass =
      TextStreamerRef ?? (await import("@huggingface/transformers")).TextStreamer;
    const streamer = new StreamerClass(generator.tokenizer, {
      skip_prompt: true,
      skip_special_tokens: true,
      callback_function: (tokenText: string) => {
        const cleanChunk = tokenText
          .replace(/[*_~`#>]/g, "")
          .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
          .replace(/นะคะ/g, "นะครับ")
          .replace(/นะค่ะ/g, "นะครับ")
          .replace(/ค่ะ/g, "ครับ")
          .replace(/ดิฉัน/g, "ผม");
        if (cleanChunk) {
          streamedAccum += cleanChunk;
          onTokenDelta?.(cleanChunk);
        }
      },
    });

    const out = await generator(messages, {
      max_new_tokens: 140,
      do_sample: false,
      repetition_penalty: 1.15,
      streamer,
    });

    const finalContent = String(
      out?.[0]?.generated_text?.at(-1)?.content || streamedAccum || ""
    );
    const sanitized = sanitizeSpokenReply(finalContent);
    if (!streamedAccum && sanitized) {
      onTokenDelta?.(sanitized);
    }
    return sanitized;
  });

  return {
    replyText:
      replyText ||
      (language === "th"
        ? "ขอโทษครับ ลองถามใหม่อีกครั้งนะครับ"
        : "Sorry, could you please repeat that?"),
  };
}
