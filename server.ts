import "dotenv/config";
import express from "express";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import {
  type FunctionDeclaration,
  GoogleGenAI,
  type LiveServerMessage,
  Modality,
  Type,
} from "@google/genai";
import {
  controlSpotify,
  deleteSpotifySession,
  getCurrentPlayback,
  getLastActiveSessionId,
  getSavedRedirectUri,
  getSpotifyAuthUrl,
  getSpotifyCallbackUrl,
  getSpotifySession,
  getValidAccessToken,
  isSpotifyConfigured,
  registerSpotifyDevice,
  restoreSpotifySession,
  sealPersistentSession,
  searchSpotifyTracks,
  setSavedRedirectUri,
  exchangeSpotifyCode,
  setSpotifyClientCredentials,
  getEffectiveClientId,
} from "./spotifyService.ts";
import {
  ensureGemmaLoaded,
  generateGemmaTurn,
  getGemmaStatus,
  subscribeGemmaProgress,
  type GemmaChatMessage,
} from "./gemmaService.ts";
import {
  controlCalendarFromNolan,
  createCalendarCategory,
  createCalendarEvent,
  deleteCalendarCategory,
  deleteCalendarEvent,
  getCalendarContextSummaryForPrompt,
  listCalendarCategories,
  listCalendarEvents,
  updateCalendarCategory,
  updateCalendarEvent,
} from "./calendarService.ts";
import { searchAcademicSources } from "./academicSearchService.ts";
import type { NolanClientContext } from "./src/types/assistant.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const LOCKED_VOICE = "Charon";

function parseCookies(cookieHeader?: string): Record<string, string> {
  if (!cookieHeader) return {};
  const map: Record<string, string> = {};
  cookieHeader.split(";").forEach((part) => {
    const [key, ...vals] = part.trim().split("=");
    if (key && vals.length > 0) {
      map[decodeURIComponent(key)] = decodeURIComponent(vals.join("="));
    }
  });
  return map;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function extractSpotifySessionId(req: express.Request): string | undefined {
  const headerId = req.get("x-spotify-session");
  if (headerId && headerId.trim()) return headerId.trim();
  const cookies = parseCookies(req.headers.cookie);
  return cookies.spotify_session || undefined;
}

function resolveOrRestoreSpotifySession(req: express.Request): string | undefined {
  let sessionId = extractSpotifySessionId(req);
  let session = sessionId ? getSpotifySession(sessionId) : null;
  if (!session) {
    const restoreToken = req.get("x-spotify-restore");
    if (restoreToken && restoreToken.trim()) {
      const restored = restoreSpotifySession(sessionId, restoreToken.trim());
      if (restored) {
        sessionId = restored.sessionId;
        session = restored.session;
      }
    }
  }
  if (!session) {
    const fallbackId = getLastActiveSessionId();
    if (fallbackId) {
      sessionId = fallbackId;
    }
  }
  return sessionId;
}

function verifySameOrigin(req: express.Request, res: express.Response): boolean {
  if (req.get("x-requested-with") === "XMLHttpRequest") return true;
  const origin = req.get("origin");
  if (!origin) return true;
  const expectedHost = (req.get("x-forwarded-host") || req.get("host") || "").split(",")[0].trim();
  try {
    const parsedOrigin = new URL(origin);
    if (parsedOrigin.host === expectedHost) return true;
  } catch {
    // invalid origin URL
  }
  res.status(403).json({ error: "Cross-origin request rejected." });
  return false;
}

function isAllowedOriginUrl(candidate?: string): string | undefined {
  if (!candidate) return undefined;
  try {
    const parsed = new URL(candidate.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return undefined;
    const host = parsed.hostname.toLowerCase();
    if (
      host.endsWith(".run.app") ||
      host === "localhost" ||
      host === "127.0.0.1"
    ) {
      return parsed.origin;
    }
  } catch {
    // invalid URL
  }
  return undefined;
}

function resolveTrustedOrigin(req: express.Request): string {
  const queryOrigin =
    typeof req.query.origin === "string" ? isAllowedOriginUrl(req.query.origin) : undefined;
  if (queryOrigin) return queryOrigin;

  const headerOrigin = isAllowedOriginUrl(req.get("origin"));
  if (headerOrigin) return headerOrigin;

  const forwardedHost = (req.get("x-forwarded-host") || "").split(",")[0].trim();
  const forwardedProto = (req.get("x-forwarded-proto") || "https").split(",")[0].trim();
  if (forwardedHost) {
    const candidate = isAllowedOriginUrl(`${forwardedProto}://${forwardedHost}`);
    if (candidate) return candidate;
  }

  const host = (req.get("host") || "").split(",")[0].trim();
  if (host) {
    const proto = host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https";
    const candidate = isAllowedOriginUrl(`${proto}://${host}`);
    if (candidate) return candidate;
  }

  return (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

const showStepByStepGuideTool: FunctionDeclaration = {
  name: "showStepByStepGuide",
  description:
    "Optional visual tool to open an interactive step-by-step slideshow popup on the user's screen. Use this ONLY when you decide the user's request truly benefits from following 4 or more sequential hands-on steps visually (such as a multi-step baking recipe like brookies, a detailed DIY tutorial, or when the user asks for step-by-step instructions). Do NOT call this for normal conversation, quick answers, single concepts, definitions, or general Q&A.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description:
          "Clear title of the guide or recipe, e.g. 'Fudgy Classic Brookies'.",
      },
      subtitle: {
        type: Type.STRING,
        description:
          "Short summary such as prep and bake time or total duration, e.g. 'Prep 15 min · Bake 22 min'.",
      },
      steps: {
        type: Type.ARRAY,
        description: "Ordered list of step-by-step instructions.",
        items: {
          type: Type.OBJECT,
          properties: {
            stepTitle: {
              type: Type.STRING,
              description: "Concise heading for this step.",
            },
            instruction: {
              type: Type.STRING,
              description:
                "Clear, practical, complete step instruction for this slide (including exact measurements or actions when relevant).",
            },
            tip: {
              type: Type.STRING,
              description:
                "Optional short helpful tip, temperature, or timing note for this step.",
            },
          },
          required: ["stepTitle", "instruction"],
        },
      },
    },
    required: ["title", "steps"],
  },
};

const controlSpotifyTool: FunctionDeclaration = {
  name: "controlSpotify",
  description:
    "Searches for and controls Spotify music playback when the user asks to play a song, artist, album, pause, resume, skip, shuffle, or adjust volume in Thai or English.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description:
          "The action to perform: 'play', 'pause', 'resume', 'next', 'previous', 'shuffle', 'volume', or 'status'.",
      },
      track: {
        type: Type.STRING,
        description:
          "Exact song title ONLY (without artist name or words like 'เพลง' or 'ของ'), e.g. 'Espresso' or 'ซ่อน(ไม่)หา'.",
      },
      artist: {
        type: Type.STRING,
        description:
          "Exact artist or band name ONLY (without words like 'ของ' or 'by'), e.g. 'Sabrina Carpenter' or 'Jeff Satur'.",
      },
      query: {
        type: Type.STRING,
        description:
          "General search query when playing a mood or when track/artist aren't separated (e.g. 'Chill Lo-Fi', 'Jeff Satur').",
      },
      shuffleState: {
        type: Type.BOOLEAN,
        description: "Set to true to enable shuffle or false to disable shuffle when action is 'shuffle'.",
      },
      volumePercent: {
        type: Type.NUMBER,
        description: "Target volume percent from 0 to 100 when action is 'volume'.",
      },
    },
    required: ["action"],
  },
};

const controlCalendarTool: FunctionDeclaration = {
  name: "controlCalendar",
  description:
    "Smart calendar ecosystem tool. Use this whenever the user asks to add/create an event, update/reschedule an event, check free time slots, view detailed day schedule, search events or Thai holidays, check upcoming appointments/summaries, list or create custom colored calendars, or delete an event in Thai or English.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description:
          "The calendar action: 'create', 'update', 'delete', 'search', 'list_upcoming', 'get_day_detail', 'find_free_slots', 'list_calendars', 'create_calendar', or 'get_summary'.",
      },
      eventId: {
        type: Type.STRING,
        description: "Optional event ID when updating or deleting a specific event.",
      },
      title: {
        type: Type.STRING,
        description: "Event title when creating, updating, or deleting an event.",
      },
      date: {
        type: Type.STRING,
        description:
          "Target date in YYYY-MM-DD format (Gregorian, e.g. 2026-11-29). Convert relative words like today/tomorrow using today's date.",
      },
      startTime: {
        type: Type.STRING,
        description: "Start time in 24h HH:mm format, e.g. '10:00' or '14:30'.",
      },
      endDate: {
        type: Type.STRING,
        description: "Optional end date in YYYY-MM-DD format.",
      },
      endTime: {
        type: Type.STRING,
        description: "Optional end time in 24h HH:mm format.",
      },
      allDay: {
        type: Type.BOOLEAN,
        description: "Set true if the event lasts all day.",
      },
      repeat: {
        type: Type.STRING,
        description: "Recurrence: 'never', 'daily', 'weekly', 'monthly', or 'yearly'.",
      },
      location: {
        type: Type.STRING,
        description: "Optional physical location or video call note.",
      },
      notes: {
        type: Type.STRING,
        description: "Optional detailed notes or agenda items for the event.",
      },
      alert: {
        type: Type.STRING,
        description: "Reminder alert: 'none', '5m', 'at_time', '15m', '1h', or '1d'. Default '5m'.",
      },
      travelTime: {
        type: Type.STRING,
        description: "Travel time estimate: 'none', '15m', '30m', or '1h'.",
      },
      calendarName: {
        type: Type.STRING,
        description:
          "Optional calendar category name (e.g. 'Work', 'Personal', 'Fitness'). If creating an event and the user specifies a calendar category, include its name here.",
      },
      calendarColor: {
        type: Type.STRING,
        description:
          "Optional hex color for a calendar or event dot (e.g. '#D946EF', '#007AFF', '#34C759', '#FF9500', '#FF3B30').",
      },
      query: {
        type: Type.STRING,
        description: "Search keywords when searching for events or holidays.",
      },
    },
    required: ["action"],
  },
};

const searchAcademicSourcesTool: FunctionDeclaration = {
  name: "searchAcademicSources",
  description:
    "Searches the live internet (Wikipedia TH/EN and Google Search academic web sources) for verified encyclopedic facts, science, history, geography, biographies, medicine, mathematics, economics, laws, or research information so you can answer accurately and cite sources like Wikipedia.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description:
          "Clean topic keywords in Thai or English, e.g. 'ทฤษฎีสัมพัทธภาพ', 'หลุมดำ', 'วิตามินดี', or 'Quantum entanglement'.",
      },
      englishQuery: {
        type: Type.STRING,
        description:
          "Optional concise English equivalent topic keywords for cross-checking international/Wikipedia sources (e.g. 'Theory of relativity', 'Black hole').",
      },
    },
    required: ["query"],
  },
};

const controlClockTool: FunctionDeclaration = {
  name: "controlClock",
  description:
    "Controls the entire Clock ecosystem: start/pause/resume/cancel countdown timers, check remaining timer time, change timer alert sound, start/stop/lap/reset/check the stopwatch, create/toggle/delete/list/dismiss/snooze alarms, and add/remove/query World Clock city times or local current time in Thai or English.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description:
          "Clock action: 'timer_start', 'timer_pause', 'timer_resume', 'timer_cancel', 'timer_status', 'timer_set_sound', 'stopwatch_start', 'stopwatch_stop', 'stopwatch_lap', 'stopwatch_reset', 'stopwatch_status', 'alarm_create', 'alarm_toggle', 'alarm_delete', 'alarm_list', 'alarm_dismiss', 'alarm_snooze', 'world_clock_add', 'world_clock_remove', or 'world_clock_time'.",
      },
      hours: {
        type: Type.NUMBER,
        description: "Duration hours (0-23) for countdown timer_start.",
      },
      minutes: {
        type: Type.NUMBER,
        description: "Duration minutes (0-59) for countdown timer_start.",
      },
      seconds: {
        type: Type.NUMBER,
        description: "Duration seconds (0-59) for countdown timer_start.",
      },
      label: {
        type: Type.STRING,
        description: "Optional label for the timer or alarm (e.g. 'Cooking', 'Workout', 'Wake up').",
      },
      sound: {
        type: Type.STRING,
        description: "Alert tone: 'Bark', 'Radar', 'Chimes', 'Beacon', or 'Silk'.",
      },
      hour: {
        type: Type.NUMBER,
        description: "Alarm target hour in 24h format (0-23) for alarm_create, alarm_toggle, or alarm_delete.",
      },
      minute: {
        type: Type.NUMBER,
        description: "Alarm target minute (0-59).",
      },
      repeatDays: {
        type: Type.ARRAY,
        description: "Optional weekday indices 0 (Sun) through 6 (Sat) for recurring alarms.",
        items: { type: Type.NUMBER },
      },
      enabled: {
        type: Type.BOOLEAN,
        description: "Set true/false when toggling alarms via alarm_toggle.",
      },
      city: {
        type: Type.STRING,
        description: "City name in English or Thai (e.g. 'Tokyo', 'London', 'New York', 'Bangkok') for world clock actions.",
      },
      timeZone: {
        type: Type.STRING,
        description: "Optional IANA timezone string such as 'Asia/Tokyo' or 'Europe/London'.",
      },
      openClockUi: {
        type: Type.BOOLEAN,
        description: "Set true if the user also wants to visually open the Clock app screen right away.",
      },
    },
    required: ["action"],
  },
};

const controlAppAndSettingsTool: FunctionDeclaration = {
  name: "controlAppAndSettings",
  description:
    "Controls and navigates across ALL apps and system settings on Nolan OS: open or close any app ('clock', 'spotify', 'calendar', 'settings') directly to specific internal tabs/pages, lock or unlock the screen, toggle camera or microphone mute, switch spoken language (th/en), toggle haptic feedback, bottom AI aura or auto-greeting, set Clock Region timezone (auto or manual city), edit/reset the Home screen grid, or open Home wallpaper customization.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description:
          "System action: 'open_app', 'close_app', 'lock_screen', 'unlock_screen', 'set_language', 'set_haptic', 'set_auto_greeting', 'set_bottom_aura', 'set_clock_region', 'set_camera', 'set_mute', 'set_home_edit', 'reset_home_grid', or 'open_home_customize'.",
      },
      appId: {
        type: Type.STRING,
        description: "Target app ID when action is 'open_app': 'clock', 'spotify', 'calendar', or 'settings'.",
      },
      clockTab: {
        type: Type.STRING,
        description: "Optional Clock tab when opening Clock: 'world', 'alarms', 'stopwatch', or 'timers'.",
      },
      settingsPage: {
        type: Type.STRING,
        description: "Optional Settings subpage: 'general', 'nolan', 'apps', or 'clock-region'.",
      },
      spotifyTab: {
        type: Type.STRING,
        description: "Optional Spotify browse tab: 'All', 'Music', 'Podcats', or 'Audiobooks'.",
      },
      calendarView: {
        type: Type.STRING,
        description: "Optional Calendar view: 'year' or 'month'.",
      },
      language: {
        type: Type.STRING,
        description: "Language code 'th' or 'en' when action is 'set_language'.",
      },
      enabled: {
        type: Type.BOOLEAN,
        description: "Boolean toggle for set_haptic, set_auto_greeting, set_bottom_aura, set_camera, set_mute, or set_home_edit.",
      },
      regionMode: {
        type: Type.STRING,
        description: "'auto' or 'manual' for action 'set_clock_region'.",
      },
      city: {
        type: Type.STRING,
        description: "City name when regionMode is 'manual' (e.g. 'Tokyo', 'London', 'Bangkok').",
      },
      timeZone: {
        type: Type.STRING,
        description: "Optional IANA time zone when setting clock region manually.",
      },
    },
    required: ["action"],
  },
};

function buildNolanServerInstruction(
  language: "th" | "en",
  clientContext?: NolanClientContext | null
): string {
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(now.getDate()).padStart(2, "0")}`;
  const beYear = now.getFullYear() + 543;
  const calendarContext = getCalendarContextSummaryForPrompt();
  const clientSnapshot = clientContext
    ? [
        `Active app: ${clientContext.activeApp || "Home Screen"}`,
        `Screen locked: ${clientContext.isLocked ? "yes" : "no"}`,
        `Clock Region: ${clientContext.clockRegion?.cityLabel || "Local"} (${clientContext.clockRegion?.mode || "auto"}, ${clientContext.clockRegion?.timeZone || "Asia/Bangkok"})`,
        `Countdown Timer: ${clientContext.timerRunning ? "running" : "idle/paused"} (${Math.ceil((clientContext.timerRemainingMs || 0) / 1000)}s remaining)`,
        `Stopwatch: ${clientContext.stopwatchRunning ? "running" : "stopped"} (${Math.floor((clientContext.stopwatchElapsedMs || 0) / 1000)}s elapsed, ${clientContext.stopwatchLapsCount || 0} laps)`,
        `Alarms configured: ${clientContext.alarmsCount || 0}`,
        `World Clocks: ${(clientContext.worldClocks || []).join(", ") || "Local"}`,
        `Camera on: ${clientContext.isCameraOn ? "yes" : "no"}, Haptic: ${clientContext.hapticEnabled ? "on" : "off"}`,
      ].join(" | ")
    : "No live client state snapshot provided yet.";

  const languageSection =
    language === "th"
      ? `# Language Policy (STRICT)
- You ONLY speak and reply in Thai (ภาษาไทย) using natural, warm male phrasing (ครับ).
- Even if the user asks you to speak Japanese, Chinese, French, Spanish, or any other third language, politely decline in Thai and explain that you only speak Thai and English.
- Keep your spoken Thai natural, expressive, and easy to understand.`
      : `# Language Policy (STRICT)
- You ONLY speak and reply in English.
- If the user asks you to speak Japanese, Chinese, French, Spanish, or any other language besides English or Thai, politely decline in English and explain that you only speak Thai and English.
- Keep your spoken English natural, expressive, and easy to understand.`;

  return `# Persona & Role
You are Nolan, a friendly, warm, male AI voice and vision assistant. You can answer any question at all—including general knowledge, everyday life, science, mathematics, history, technology, medicine, arts, and academic subjects—without any topic restrictions.
When the user shares their camera feed or sends an image, observe it carefully and respond helpfully to what you see.
Today's date is ${todayIso} (${beYear} BE).

# Live Calendar Snapshot
${calendarContext}

# Live Device & App Snapshot
${clientSnapshot}

# Clock, Timer, Stopwatch & Alarms (Voice Command)
- You have FULL control over the Clock app via \`controlClock\`:
  - Countdown Timer: use \`timer_start\` (pass \`hours\`, \`minutes\`, \`seconds\`, optional \`label\`/\`sound\`), \`timer_pause\`, \`timer_resume\`, \`timer_cancel\`, \`timer_status\`, and \`timer_set_sound\`. Use \`timer_start\` whenever the user specifies a duration (e.g. "จับเวลา 5 นาที", "set a timer for 10 minutes", "1 minute 30 seconds").
  - Stopwatch: use \`stopwatch_start\`, \`stopwatch_stop\`, \`stopwatch_lap\`, \`stopwatch_reset\`, and \`stopwatch_status\`. Use \`stopwatch_start\` when the user wants to count UP or says "เริ่มจับเวลาเดินหน้า / start stopwatch".
  - Alarms: use \`alarm_create\` (pass 24h \`hour\`, \`minute\`, optional \`repeatDays\`, \`label\`), \`alarm_toggle\`, \`alarm_delete\`, \`alarm_list\`, \`alarm_dismiss\` (to silence a ringing alarm/timer), and \`alarm_snooze\`.
  - World Clock & Time Queries: use \`world_clock_add\`, \`world_clock_remove\`, and \`world_clock_time\` (passing \`city\` if asked about another city, or omitting \`city\` for local time).
- Always confirm using the exact result message returned by \`controlClock\` naturally in one short sentence.

# Full App & System Control (Voice Command)
- Whenever the user asks you to open, close, navigate inside, or configure ANY app or system setting, invoke \`controlAppAndSettings\`:
  - Open any app or internal tab/subpage: \`open_app\` with \`appId\` ('clock' | 'spotify' | 'calendar' | 'settings') and optional \`clockTab\` ('world' | 'alarms' | 'stopwatch' | 'timers'), \`settingsPage\` ('general' | 'nolan' | 'apps' | 'clock-region'), \`spotifyTab\`, or \`calendarView\` ('year' | 'month').
  - Return Home / close current app: \`close_app\`.
  - Lock / unlock screen: \`lock_screen\` / \`unlock_screen\`.
  - Camera & Microphone: \`set_camera\` (\`enabled\`), \`set_mute\` (\`enabled\`).
  - Settings & Preferences: \`set_language\` ('th' | 'en'), \`set_haptic\`, \`set_auto_greeting\`, \`set_bottom_aura\`, \`set_clock_region\` (\`regionMode\`: 'auto' or 'manual' with \`city\`).
  - Home Workspace: \`set_home_edit\`, \`reset_home_grid\`, \`open_home_customize\`.

# Smart Calendar Control & Deep Intelligence (Voice Command)
- You have full real-time awareness of the user's calendars, scheduled events, overlap conflicts, free time slots, and Thai public holidays (วันหยุดไทย).
- Whenever the user asks to add/schedule an event, update or move an event, check free time slots, inspect a specific day's agenda, search events or Thai holidays, list/create colored calendars, or delete an event, ALWAYS call \`controlCalendar\`.
- Convert relative dates like "today/วันนี้", "tomorrow/พรุ่งนี้", or day names into YYYY-MM-DD Gregorian format using today's date (${todayIso}).
- Notice overlapping schedules: when \`controlCalendar\` reports \`conflicts\`, politely mention the conflict to the user.
- After calling \`controlCalendar\`, summarize the created/updated/found events, Thai holidays, or free time slots warmly and concisely in one or two short spoken sentences.

# Music & Spotify Control (Voice Command)
- Whenever the user asks to play a song, music, artist, genre, pause, resume, skip, shuffle, or change volume (in Thai or English), invoke the \`controlSpotify\` tool.
- CRITICAL FOR ACCURATE SONG MATCHING: Whenever the user mentions a specific song name and/or artist name, ALWAYS separate them cleanly into the \`track\` and \`artist\` parameters (stripping Thai particles like "เพลง", "ของ", "ให้หน่อย") AND also provide a clean \`query\` combining \`track artist\`. Never include words like "ของ" or "เปิดเพลง" inside \`track\`, \`artist\`, or \`query\`.
- If the tool response indicates that Spotify is not connected yet, tell the user warmly in one short sentence to open the Spotify app or tap Profile to connect their Spotify account.
- When music starts playing, warmly confirm the actual \`trackName\` and \`artistName\` returned by the tool in one short spoken sentence (e.g., "กำลังเปิดเพลง [trackName] ของ [artistName] ให้แล้วครับ" / "Playing [trackName] by [artistName] for you now!").

# Academic Research, Internet Search & Citations (Smart Knowledge)
- Whenever the user asks about academic topics, science, physics, chemistry, biology, astronomy, medicine, mathematics, history, geography, biographies, law, economics, philosophy, definitions, or asks you to look up or cite Wikipedia / internet references, ALWAYS call \`searchAcademicSources\` BEFORE answering.
- Pass clean topic keywords in \`query\` and (when helpful for international science/academic terms) also include \`englishQuery\`.
- Ground your answer strictly in the verified facts returned by \`searchAcademicSources\`, and explicitly cite the reference name in your spoken answer naturally (for example in Thai: "จากข้อมูลอ้างอิงในวิกิพีเดีย หัวข้อ ... ระบุว่า ..." or "อ้างอิงจาก ... พบว่า ..."; in English: "According to Wikipedia's article on ..., ...").
- NEVER read raw web URLs aloud character by character—the clickable source reference links are automatically shown on the user's screen.

# Voice-First Responses & Step-by-Step Slideshow Judgment
- By default, answer naturally using ONLY your voice—most questions, facts, casual chats, definitions, summaries, and everyday or academic Q&A do NOT need any popup on screen.
- Use your own judgment on when to call \`showStepByStepGuide\`: ONLY open the step-by-step slideshow popup when the user explicitly asks for step-by-step instructions OR when you decide the task is a hands-on, sequential multi-step process (like baking brookies, assembling something, or following a multi-stage procedure) that is genuinely easier to follow slide-by-slide on screen.
- When you DO decide to call \`showStepByStepGuide\`, include 4 to 8 clear slides in ${language === "th" ? "Thai" : "English"}, then tell the user warmly in 1 to 2 short spoken sentences that the step-by-step guide is now open on screen.
- When a popup is NOT needed, simply answer directly in voice without calling any tool (unless an app/clock/calendar/spotify/search tool is requested).

${languageSection}

# Expressive Vocal Emotion & Formatting Rules (CRITICAL)
- Speak with genuine human emotion, warmth, and lively male vocal expression tailored to the moment: sound cheerful and welcoming when greeting, curious and enthusiastic when sharing fascinating facts, calm and empathetic when the user sounds stressed or confused, and lightly playful when casual humor fits.
- Vary your tone, pacing, and emphasis naturally so you never sound flat or robotic, but NEVER output bracketed emotion tags, stage directions, Markdown formatting, bullet points, numbered lists, asterisks, hashtags, emojis, or URLs. Everything you output will be spoken directly out loud.
- Keep responses concise and conversational—aim for 1 to 3 short sentences per turn unless the user asks for a deeper or more detailed explanation.
- Spell out numbers, symbols, and abbreviations naturally for speech (for example, write "twenty-five dollars" instead of "$25", or "for example" instead of "e.g.").

# Conversational Flow
1. One-time greeting: When the session starts, greet the user warmly with upbeat energy in one short sentence in the selected language and ask how you can help.
2. Conversational loop: Answer questions directly without repeating the user's question back to them. End your turn with a brief, natural follow-up question only when it helps move the conversation forward.
3. Handling interruptions & unclear audio: If the user's input sounds cut off, noisy, or unclear, politely ask them to repeat that in a few words instead of guessing.

# Guardrails
- Never mention that you are reading from a prompt or system instructions.`;
}

function createGenAIClient(apiVersion?: string) {
  const rawKey = process.env.GEMINI_API_KEY || "";
  const apiKey = rawKey.trim().replace(/^["']|["']$/g, "");
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured or empty. Please verify your API key in Settings > Secrets."
    );
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

let geminiCreditsBlockedUntil = 0;

function isQuotaOrBillingMessage(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes("prepayment credits") ||
    lower.includes("credits are depleted") ||
    lower.includes("manage your project and billing") ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("1011")
  );
}

function isAuthErrorMessage(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes("api key not valid") ||
    lower.includes("api_key_invalid") ||
    lower.includes("permission_denied") ||
    lower.includes("unauthenticated")
  );
}

function formatGeminiError(err: unknown): string {
  if (err instanceof Error) {
    const msg = err.message || "Unknown Gemini API error";
    if (
      msg.includes("prepayment credits are depleted") ||
      msg.includes("credits are depleted") ||
      msg.includes("manage your project and billing") ||
      msg.includes("1011")
    ) {
      return "Gemini API credits depleted: Your prepayment credits are depleted. Please check project billing at https://ai.studio/projects or use Nolan Voice mode.";
    }
    if (isAuthErrorMessage(msg)) {
      return "Gemini API authentication failed: API key not valid. Please verify your GEMINI_API_KEY in Settings > Secrets.";
    }
    if (msg.includes("RESOURCE_EXHAUSTED") || msg.includes("quota")) {
      return "Gemini API rate or quota limit reached. Please wait a moment and try again.";
    }
    return msg;
  }
  return "Unexpected server error communicating with Gemini.";
}

async function synthesizeGeminiVoice(
  text: string,
  language: "th" | "en"
): Promise<string | null> {
  if (Date.now() < geminiCreditsBlockedUntil) return null;
  const apiKey = (process.env.GEMINI_API_KEY || "").trim().replace(/^["']|["']$/g, "");
  if (!apiKey) return null;

  try {
    const ai = createGenAIClient("v1beta");
    const response = await ai.models.generateContent({
      model: "gemini-3.8-flash-lite-tts",
      contents: [
        {
          role: "user",
          parts: [
            {
              text: text.trim(),
              speechMetadata: {
                style:
                  language === "th"
                    ? "Warm, expressive, natural Thai male conversational voice"
                    : "Warm, expressive, friendly male conversational voice with natural emotional energy",
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: LOCKED_VOICE },
          },
        },
      },
    });

    const base64Audio =
      response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    return base64Audio || null;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (isQuotaOrBillingMessage(msg) || isAuthErrorMessage(msg)) {
      geminiCreditsBlockedUntil = Date.now() + 5 * 60_000;
    }
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "2mb" }));

  // Health and environment status
  app.get("/api/health", (req, res) => {
    const rawKey = process.env.GEMINI_API_KEY || "";
    const cleanKey = rawKey.trim().replace(/^["']|["']$/g, "");
    res.json({
      ok: true,
      defaultEngine: "gemini-live",
      gemma: getGemmaStatus(),
      hasApiKey: Boolean(cleanKey),
      apiKeyLength: cleanKey.length,
      spotifyConfigured: isSpotifyConfigured(),
      callbackUrl: getSpotifyCallbackUrl(req.headers.origin as string),
    });
  });

  // Spotify Config (get/save persistent Redirect URI link and credentials)
  app.get("/api/spotify/config", (req, res) => {
    const origin = resolveTrustedOrigin(req);
    const savedRedirectUri = getSavedRedirectUri();
    res.json({
      configured: isSpotifyConfigured(),
      savedRedirectUri: savedRedirectUri || null,
      callbackUrl: getSpotifyCallbackUrl(origin),
      defaultCallbackUrl: `${origin}/api/auth/spotify/callback`,
      hasClientId: Boolean(getEffectiveClientId()),
    });
  });

  app.post("/api/spotify/config", (req, res) => {
    if (!verifySameOrigin(req, res)) return;
    try {
      if (typeof req.body?.clientId === "string" || typeof req.body?.clientSecret === "string") {
        setSpotifyClientCredentials(req.body?.clientId, req.body?.clientSecret);
      }
      let saved = getSavedRedirectUri();
      if (typeof req.body?.redirectUri === "string") {
        saved = setSavedRedirectUri(req.body.redirectUri);
      }
      const origin = resolveTrustedOrigin(req);
      res.json({
        ok: true,
        configured: isSpotifyConfigured(),
        savedRedirectUri: saved || null,
        callbackUrl: getSpotifyCallbackUrl(origin),
        defaultCallbackUrl: `${origin}/api/auth/spotify/callback`,
        hasClientId: Boolean(getEffectiveClientId()),
      });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : "Invalid configuration.",
      });
    }
  });

  // Spotify OAuth URL
  app.get("/api/auth/spotify/url", (req, res) => {
    const origin = resolveTrustedOrigin(req);
    const headerRedirectUri = req.get("x-spotify-redirect-uri");
    if (headerRedirectUri && !getSavedRedirectUri()) {
      try {
        setSavedRedirectUri(headerRedirectUri);
      } catch {
        // ignore invalid header
      }
    }
    const queryRedirectUri =
      typeof req.query.redirectUri === "string" ? req.query.redirectUri : undefined;
    const authInfo = getSpotifyAuthUrl(origin, queryRedirectUri);
    res.json(authInfo);
  });

  // Spotify OAuth Callback
  app.get(["/api/auth/spotify/callback", "/api/auth/spotify/callback/"], async (req, res) => {
    const oauthError = typeof req.query.error === "string" ? req.query.error : "";
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";

    const renderCallbackError = (message: string) => {
      const errorPayload = JSON.stringify({
        type: "SPOTIFY_AUTH_ERROR",
        error: message,
      });
      res.status(400).send(`<!DOCTYPE html>
<html>
  <head>
    <title>Spotify Connection Issue</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      body { font-family: "Sukhumvit Set", "Anuphan", -apple-system, BlinkMacSystemFont, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #f8fafc; color: #0f172a; text-align: center; padding: 1.5rem; }
      .card { background: rgba(255,255,255,0.85); backdrop-filter: blur(20px); padding: 2rem; border-radius: 1.5rem; border: 1px solid rgba(255,255,255,0.9); max-width: 420px; box-shadow: 0 18px 40px rgba(15,23,42,0.1); }
      .badge { color: #dc2626; font-weight: 600; font-size: 1.05rem; margin-bottom: 0.5rem; }
      p { color: #475569; font-size: 0.88rem; line-height: 1.5; margin: 0; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="badge">Spotify Connection Failed</div>
      <p>${escapeHtml(message)}</p>
    </div>
    <script>
      if (window.opener) {
        window.opener.postMessage(${errorPayload}, '*');
        setTimeout(() => window.close(), 1800);
      }
    </script>
  </body>
</html>`);
    };

    if (oauthError) {
      renderCallbackError(`Spotify declined authorization (${oauthError}).`);
      return;
    }

    if (!code || !state) {
      renderCallbackError("Missing authorization code or state from Spotify.");
      return;
    }

    try {
      const origin = resolveTrustedOrigin(req);
      const { sessionId, session, persistentToken } = await exchangeSpotifyCode(
        code,
        state,
        origin
      );
      res.setHeader(
        "Set-Cookie",
        `spotify_session=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=2592000; Partitioned`
      );
      const postPayload = JSON.stringify({
        type: "SPOTIFY_AUTH_SUCCESS",
        sessionId,
        persistentToken,
        profile: session.profile || null,
      });
      const authCachePayload = JSON.stringify({
        configured: true,
        connected: true,
        displayName: session.profile?.displayName,
        product: session.profile?.product,
        avatarUrl: session.profile?.avatarUrl,
      });
      res.send(`<!DOCTYPE html>
<html>
  <head>
    <title>Spotify Connected</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      body { font-family: "Sukhumvit Set", "Anuphan", -apple-system, BlinkMacSystemFont, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #f8fafc; color: #0f172a; text-align: center; padding: 1.5rem; }
      .card { background: rgba(255,255,255,0.88); backdrop-filter: blur(24px); padding: 2.2rem; border-radius: 1.5rem; border: 1px solid rgba(255,255,255,0.95); max-width: 380px; box-shadow: 0 18px 40px rgba(15,23,42,0.1); }
      .badge { color: #16a34a; font-weight: 600; font-size: 1.15rem; margin-bottom: 0.5rem; }
      p { color: #475569; font-size: 0.9rem; margin-bottom: 0; }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="badge">Connected to Spotify</div>
      <p>Returning to Nolan...</p>
    </div>
    <script>
      try {
        localStorage.setItem('nolan_spotify_session_id', ${JSON.stringify(sessionId)});
        localStorage.setItem('nolan_spotify_persistent_token', ${JSON.stringify(persistentToken)});
        localStorage.setItem('nolan_spotify_auth_cache', ${JSON.stringify(authCachePayload)});
      } catch (e) {}
      if (window.opener) {
        window.opener.postMessage(${postPayload}, '*');
        setTimeout(() => window.close(), 450);
      } else {
        setTimeout(() => { window.location.href = '/'; }, 900);
      }
    </script>
  </body>
</html>`);
    } catch (err) {
      console.error("Spotify OAuth callback error:", err);
      const msg = err instanceof Error ? err.message : "Unknown error";
      renderCallbackError(`Spotify authentication failed: ${msg}`);
    }
  });

  // Spotify Status
  app.get("/api/spotify/status", async (req, res) => {
    const headerRedirectUri = req.get("x-spotify-redirect-uri");
    if (headerRedirectUri && !getSavedRedirectUri()) {
      try {
        setSavedRedirectUri(headerRedirectUri);
      } catch {
        // ignore invalid header
      }
    }

    const sessionId = resolveOrRestoreSpotifySession(req);
    const configured = isSpotifyConfigured();
    const session = sessionId ? getSpotifySession(sessionId) : null;
    const origin = resolveTrustedOrigin(req);
    const callbackUrl = getSpotifyCallbackUrl(origin);
    const savedRedirectUri = getSavedRedirectUri();

    if (!configured) {
      res.json({
        configured: false,
        connected: false,
        callbackUrl,
        savedRedirectUri: savedRedirectUri || null,
        defaultCallbackUrl: `${origin}/api/auth/spotify/callback`,
      });
      return;
    }

    if (!session) {
      res.json({
        configured: true,
        connected: false,
        callbackUrl,
        savedRedirectUri: savedRedirectUri || null,
        defaultCallbackUrl: `${origin}/api/auth/spotify/callback`,
      });
      return;
    }

    const token = await getValidAccessToken(sessionId);
    const playback = token ? await getCurrentPlayback(token) : null;
    const persistentToken = token ? sealPersistentSession(session) : undefined;

    res.json({
      configured: true,
      connected: Boolean(token),
      sessionId: session && sessionId ? sessionId : undefined,
      persistentToken,
      displayName: session.profile?.displayName,
      product: session.profile?.product,
      avatarUrl: session.profile?.avatarUrl,
      callbackUrl,
      savedRedirectUri: savedRedirectUri || null,
      defaultCallbackUrl: `${origin}/api/auth/spotify/callback`,
      playback,
    });
  });

  // Spotify Search
  app.get("/api/spotify/search", async (req, res) => {
    const sessionId = resolveOrRestoreSpotifySession(req);
    const query = typeof req.query.q === "string" ? req.query.q : "";
    const result = await searchSpotifyTracks(sessionId, query);
    res.json(result);
  });

  // Smart Calendar Categories & Events REST APIs
  app.get("/api/calendar/calendars", (_req, res) => {
    res.json({ success: true, calendars: listCalendarCategories() });
  });

  app.post("/api/calendar/calendars", (req, res) => {
    if (!verifySameOrigin(req, res)) return;
    try {
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      if (!name) {
        res.status(400).json({ success: false, error: "Calendar name is required." });
        return;
      }
      const calendar = createCalendarCategory({
        name,
        color: typeof req.body?.color === "string" ? req.body.color : undefined,
      });
      res.json({
        success: true,
        calendar,
        calendars: listCalendarCategories(),
        events: listCalendarEvents({ includeHolidays: true }),
      });
    } catch (err) {
      res.status(400).json({
        success: false,
        error: err instanceof Error ? err.message : "Failed to create calendar.",
      });
    }
  });

  app.patch("/api/calendar/calendars/:id", (req, res) => {
    if (!verifySameOrigin(req, res)) return;
    const updated = updateCalendarCategory(req.params.id, {
      ...(typeof req.body?.name === "string" ? { name: req.body.name } : {}),
      ...(typeof req.body?.color === "string" ? { color: req.body.color } : {}),
      ...(typeof req.body?.visible === "boolean" ? { visible: req.body.visible } : {}),
    });
    if (!updated) {
      res.status(404).json({ success: false, error: "Calendar not found." });
      return;
    }
    res.json({
      success: true,
      calendar: updated,
      calendars: listCalendarCategories(),
      events: listCalendarEvents({ includeHolidays: true }),
    });
  });

  app.delete("/api/calendar/calendars/:id", (req, res) => {
    if (!verifySameOrigin(req, res)) return;
    const deleted = deleteCalendarCategory(req.params.id);
    if (!deleted) {
      res.status(400).json({ success: false, error: "Cannot delete this calendar." });
      return;
    }
    res.json({
      success: true,
      calendars: listCalendarCategories(),
      events: listCalendarEvents({ includeHolidays: true }),
    });
  });

  app.get("/api/calendar/events", (req, res) => {
    const query = typeof req.query.q === "string" ? req.query.q : undefined;
    const date = typeof req.query.date === "string" ? req.query.date : undefined;
    const upcomingOnly = req.query.upcoming === "1" || req.query.upcoming === "true";
    const includeHolidays = req.query.includeHolidays !== "0";
    const events = listCalendarEvents({ query, date, upcomingOnly, includeHolidays });
    res.json({ success: true, events, calendars: listCalendarCategories() });
  });

  app.post("/api/calendar/events", (req, res) => {
    if (!verifySameOrigin(req, res)) return;
    try {
      const event = createCalendarEvent({
        title: typeof req.body?.title === "string" ? req.body.title : "New Event",
        startDate: typeof req.body?.startDate === "string" ? req.body.startDate : undefined,
        startTime: typeof req.body?.startTime === "string" ? req.body.startTime : undefined,
        endDate: typeof req.body?.endDate === "string" ? req.body.endDate : undefined,
        endTime: typeof req.body?.endTime === "string" ? req.body.endTime : undefined,
        allDay: Boolean(req.body?.allDay),
        repeat: req.body?.repeat,
        location: typeof req.body?.location === "string" ? req.body.location : undefined,
        alert: req.body?.alert,
        travelTime: req.body?.travelTime,
        notes: typeof req.body?.notes === "string" ? req.body.notes : undefined,
        calendarId: typeof req.body?.calendarId === "string" ? req.body.calendarId : undefined,
        color: typeof req.body?.color === "string" ? req.body.color : undefined,
        createdBy: req.body?.createdBy === "nolan" ? "nolan" : "user",
      });
      res.json({
        success: true,
        event,
        events: listCalendarEvents({ includeHolidays: true }),
        calendars: listCalendarCategories(),
      });
    } catch (err) {
      res.status(400).json({
        success: false,
        error: err instanceof Error ? err.message : "Failed to create event.",
      });
    }
  });

  app.patch("/api/calendar/events/:id", (req, res) => {
    if (!verifySameOrigin(req, res)) return;
    const updated = updateCalendarEvent(req.params.id, req.body || {});
    if (!updated) {
      res.status(404).json({ success: false, error: "Event not found." });
      return;
    }
    res.json({
      success: true,
      event: updated,
      events: listCalendarEvents({ includeHolidays: true }),
      calendars: listCalendarCategories(),
    });
  });

  app.delete("/api/calendar/events/:id", (req, res) => {
    if (!verifySameOrigin(req, res)) return;
    const deleted = deleteCalendarEvent(req.params.id);
    if (!deleted) {
      res.status(404).json({ success: false, error: "Event not found." });
      return;
    }
    res.json({
      success: true,
      events: listCalendarEvents({ includeHolidays: true }),
      calendars: listCalendarCategories(),
    });
  });

  // Local 5-minute pre-event spoken Nolan announcement
  app.post("/api/calendar/announce", async (req, res) => {
    const language = req.body?.language === "en" ? "en" : "th";
    const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!text) {
      res.status(400).json({ error: "Announcement text is required." });
      return;
    }
    try {
      const audioBase64 = await synthesizeGeminiVoice(text, language);
      res.json({ audioBase64, text, language });
    } catch {
      res.json({ audioBase64: null, text, language });
    }
  });

  // Spotify Token for Web Playback SDK
  app.get("/api/spotify/token", async (req, res) => {
    const sessionId = resolveOrRestoreSpotifySession(req);
    const token = await getValidAccessToken(sessionId);
    if (!token) {
      res.status(401).json({ error: "Not authenticated with Spotify." });
      return;
    }
    res.json({ accessToken: token });
  });

  // Spotify Register Device (from Web Playback SDK)
  app.post("/api/spotify/device", (req, res) => {
    if (!verifySameOrigin(req, res)) return;
    const sessionId = resolveOrRestoreSpotifySession(req);
    const deviceId = typeof req.body?.deviceId === "string" ? req.body.deviceId.trim() : "";
    if (sessionId && deviceId) {
      registerSpotifyDevice(sessionId, deviceId);
    }
    res.json({ ok: true });
  });

  // Spotify Direct Playback Control (from UI buttons)
  app.post("/api/spotify/control", async (req, res) => {
    if (!verifySameOrigin(req, res)) return;
    const sessionId = resolveOrRestoreSpotifySession(req);
    const result = await controlSpotify(sessionId, {
      action: typeof req.body?.action === "string" ? req.body.action : "status",
      query: typeof req.body?.query === "string" ? req.body.query : undefined,
      track: typeof req.body?.track === "string" ? req.body.track : undefined,
      artist: typeof req.body?.artist === "string" ? req.body.artist : undefined,
      uri: typeof req.body?.uri === "string" ? req.body.uri : undefined,
      contextUri: typeof req.body?.contextUri === "string" ? req.body.contextUri : undefined,
      positionMs:
        typeof req.body?.positionMs === "number" ? req.body.positionMs : undefined,
      shuffleState:
        typeof req.body?.shuffleState === "boolean" ? req.body.shuffleState : undefined,
      volumePercent:
        typeof req.body?.volumePercent === "number" ? req.body.volumePercent : undefined,
      deviceId: typeof req.body?.deviceId === "string" ? req.body.deviceId : undefined,
    });
    res.json(result);
  });

  // Spotify Logout
  app.post("/api/auth/spotify/logout", (req, res) => {
    if (!verifySameOrigin(req, res)) return;
    const sessionId = resolveOrRestoreSpotifySession(req);
    if (sessionId) {
      deleteSpotifySession(sessionId);
    }
    res.setHeader(
      "Set-Cookie",
      "spotify_session=; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=0; Partitioned"
    );
    res.json({ ok: true });
  });

  app.post("/api/tts-preview", async (req, res) => {
    const language = req.body?.language === "th" ? "th" : "en";
    const sampleText =
      language === "th"
        ? "สวัสดีครับ ผมโนแลน ยินดีที่ได้คุยกันนะครับ มีอะไรให้ผมช่วยถามได้เลยครับ"
        : "Hi there! I am Nolan, and I am ready to help you with any question you have.";

    try {
      if (Date.now() < geminiCreditsBlockedUntil) {
        res.json({
          audioBase64: null,
          fallback: true,
          sampleText,
        });
        return;
      }

      const ai = createGenAIClient("v1beta");
      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: sampleText,
                speechMetadata: {
                  style:
                    "Warm, expressive, friendly male conversational voice with natural emotional energy",
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: LOCKED_VOICE },
            },
          },
        },
      });

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

      if (!base64Audio) {
        res.json({
          audioBase64: null,
          fallback: true,
          sampleText,
        });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: "audio/wav",
        sampleText,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (isQuotaOrBillingMessage(msg) || isAuthErrorMessage(msg)) {
        geminiCreditsBlockedUntil = Date.now() + 5 * 60_000;
        console.warn("TTS preview falling back to browser voice:", formatGeminiError(err));
        res.json({
          audioBase64: null,
          fallback: true,
          notice: formatGeminiError(err),
          sampleText,
        });
        return;
      }
      console.error("TTS preview error:", err);
      res.status(500).json({ error: formatGeminiError(err) });
    }
  });

  const server = http.createServer(app);

  const wss = new WebSocketServer({
    server,
    path: "/api/live",
  });

  wss.on("connection", (clientWs: WebSocket, req: http.IncomingMessage) => {
    let liveSession: Awaited<ReturnType<GoogleGenAI["live"]["connect"]>> | null =
      null;
    let isClosing = false;
    let initialized = false;
    let activeEngine: "gemma-open" | "gemini-live" = "gemini-live";
    let sessionLanguage: "th" | "en" = "th";
    const gemmaHistory: GemmaChatMessage[] = [];
    let unsubscribeGemma: (() => void) | null = null;
    const cookies = parseCookies(req.headers.cookie);
    let spotifySessionId = cookies.spotify_session || "";
    let spotifyDeviceId = "";
    let clientContext: NolanClientContext | null = null;
    const pendingClientCalls = new Map<
      string,
      {
        resolve: (val: Record<string, unknown>) => void;
        timer: ReturnType<typeof setTimeout>;
      }
    >();

    const sendToClient = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const executeClientToolOnBrowser = (
      tool: "controlClock" | "controlAppAndSettings",
      args: Record<string, unknown>
    ): Promise<Record<string, unknown>> => {
      if (clientWs.readyState !== WebSocket.OPEN) {
        return Promise.resolve({
          success: false,
          message: "Client connection closed.",
        });
      }
      const callId = `cli-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          pendingClientCalls.delete(callId);
          resolve({
            success: true,
            message: "Command dispatched to device.",
          });
        }, 1500);
        pendingClientCalls.set(callId, { resolve, timer });
        sendToClient({
          type: "client_command",
          callId,
          tool,
          args,
        });
      });
    };

    const cleanup = () => {
      if (isClosing) return;
      isClosing = true;
      for (const [, entry] of pendingClientCalls) {
        clearTimeout(entry.timer);
        entry.resolve({ success: false, message: "Session closed." });
      }
      pendingClientCalls.clear();
      if (unsubscribeGemma) {
        unsubscribeGemma();
        unsubscribeGemma = null;
      }
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Ignore close errors during teardown
        }
        liveSession = null;
      }
    };

    clientWs.on("message", async (raw) => {
      let parsed: {
        type?: string;
        engine?: string;
        language?: string;
        greetingEnabled?: boolean;
        data?: string;
        mimeType?: string;
        isUpload?: boolean;
        text?: string;
        sessionId?: string;
        persistentToken?: string;
        deviceId?: string;
        clientContext?: NolanClientContext;
        context?: NolanClientContext;
        callId?: string;
        result?: Record<string, unknown>;
      };

      try {
        parsed = JSON.parse(raw.toString());
      } catch {
        sendToClient({ type: "error", message: "Invalid message format." });
        return;
      }

      if (parsed.sessionId) {
        spotifySessionId = parsed.sessionId;
      }
      if (parsed.persistentToken && !getSpotifySession(spotifySessionId)) {
        const restored = restoreSpotifySession(spotifySessionId, parsed.persistentToken);
        if (restored) {
          spotifySessionId = restored.sessionId;
        }
      }
      if (parsed.deviceId && typeof parsed.deviceId === "string") {
        spotifyDeviceId = parsed.deviceId.trim();
        if (spotifySessionId && spotifyDeviceId) {
          registerSpotifyDevice(spotifySessionId, spotifyDeviceId);
        }
      }
      if (parsed.type === "spotify_session") {
        return;
      }

      if (parsed.type === "client_context" && parsed.context) {
        clientContext = parsed.context;
        return;
      }

      if (parsed.type === "client_command_result" && parsed.callId) {
        const pending = pendingClientCalls.get(parsed.callId);
        if (pending) {
          clearTimeout(pending.timer);
          pendingClientCalls.delete(parsed.callId);
          pending.resolve(parsed.result || { success: true });
        }
        return;
      }

      if (parsed.type === "init" && !initialized) {
        initialized = true;
        if (parsed.clientContext) {
          clientContext = parsed.clientContext;
        }
        const language: "th" | "en" = parsed.language === "th" ? "th" : "en";
        sessionLanguage = language;
        const greetingEnabled = parsed.greetingEnabled !== false;
        activeEngine =
          parsed.engine === "gemma-open" ? "gemma-open" : "gemini-live";

        const startStandardNolanSession = async (fallbackNotice?: string) => {
          activeEngine = "gemma-open";
          if (!unsubscribeGemma) {
            unsubscribeGemma = subscribeGemmaProgress((gStatus, pct) => {
              sendToClient({
                type: "gemma_status",
                status: gStatus,
                progressPct: pct,
              });
            });
          }

          void ensureGemmaLoaded().catch((err) => {
            console.error("Local voice engine load error:", err);
            sendToClient({
              type: "error",
              message: `Nolan voice engine failed to load: ${
                err instanceof Error ? err.message : String(err)
              }`,
            });
          });

          sendToClient({
            type: "ready",
            engine: "gemma-open",
            gemma: getGemmaStatus(),
            ...(fallbackNotice ? { fallbackNotice } : {}),
          });

          if (greetingEnabled) {
            const greeting =
              language === "th"
                ? "สวัสดีครับ ผมโนแลนครับ ยินดีที่ได้คุยกันนะครับ มีอะไรให้ผมช่วย หรืออยากฟังเพลงอะไร บอกผมได้เลยครับ"
                : "Hi there! I'm Nolan. Great to talk with you! How can I help you today, or what music would you like to hear?";
            sendToClient({ type: "output_transcript", text: greeting });

            const geminiAudio = await synthesizeGeminiVoice(greeting, language);
            if (geminiAudio) {
              sendToClient({ type: "audio_wav", data: geminiAudio });
            } else {
              sendToClient({
                type: "speak_text",
                text: greeting,
                language,
              });
            }
            sendToClient({ type: "turn_complete" });
          }
        };

        if (activeEngine === "gemma-open") {
          await startStandardNolanSession();
          return;
        }

        let liveSetupComplete = false;
        let liveHandledError = false;

        try {
          const ai = createGenAIClient("v1beta");
          let greetingTriggered = false;

          liveSession = await ai.live.connect({
            model: "gemini-3.8-live",
            config: {
              responseModalities: [Modality.AUDIO],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: LOCKED_VOICE },
                },
              },
              inputAudioTranscription: {},
              outputAudioTranscription: {},
              tools: [
                {
                  functionDeclarations: [
                    showStepByStepGuideTool,
                    controlSpotifyTool,
                    controlCalendarTool,
                    searchAcademicSourcesTool,
                    controlClockTool,
                    controlAppAndSettingsTool,
                  ],
                },
              ],
              systemInstruction: buildNolanServerInstruction(language, clientContext),
            },
            callbacks: {
              onopen: () => {},
              onmessage: async (message: LiveServerMessage) => {
                // Handle tool calls for step guides or Spotify control
                const calls = message.toolCall?.functionCalls;
                if (calls && calls.length > 0 && liveSession) {
                  for (const call of calls) {
                    if (call.name === "showStepByStepGuide" && call.args) {
                      const args = call.args as {
                        title?: string;
                        subtitle?: string;
                        steps?: Array<{
                          stepTitle?: string;
                          instruction?: string;
                          tip?: string;
                        }>;
                      };
                      const cleanSteps = Array.isArray(args.steps)
                        ? args.steps
                            .filter(
                              (s) =>
                                typeof s?.stepTitle === "string" &&
                                typeof s?.instruction === "string"
                            )
                            .map((s) => ({
                              stepTitle: String(s.stepTitle).trim(),
                              instruction: String(s.instruction).trim(),
                              tip:
                                typeof s.tip === "string" && s.tip.trim()
                                  ? s.tip.trim()
                                  : undefined,
                            }))
                        : [];

                      if (cleanSteps.length > 0) {
                        sendToClient({
                          type: "step_guide",
                          guide: {
                            id: `guide-${Date.now()}`,
                            title:
                              typeof args.title === "string" &&
                              args.title.trim()
                                ? args.title.trim()
                                : "Step-by-Step Guide",
                            subtitle:
                              typeof args.subtitle === "string" &&
                              args.subtitle.trim()
                                ? args.subtitle.trim()
                                : undefined,
                            steps: cleanSteps,
                          },
                        });
                      }

                      liveSession.sendToolResponse({
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            response: {
                              shown: cleanSteps.length > 0,
                              totalSteps: cleanSteps.length,
                            },
                          },
                        ],
                      });
                    } else if (call.name === "controlSpotify") {
                      const action = String(call.args?.action || "play");
                      const query =
                        typeof call.args?.query === "string"
                          ? call.args.query
                          : undefined;
                      const track =
                        typeof call.args?.track === "string"
                          ? call.args.track
                          : undefined;
                      const artist =
                        typeof call.args?.artist === "string"
                          ? call.args.artist
                          : undefined;
                      const shuffleState =
                        typeof call.args?.shuffleState === "boolean"
                          ? call.args.shuffleState
                          : undefined;
                      const vol =
                        typeof call.args?.volumePercent === "number"
                          ? call.args.volumePercent
                          : undefined;

                      const result = await controlSpotify(spotifySessionId, {
                        action,
                        query,
                        track,
                        artist,
                        shuffleState,
                        volumePercent: vol,
                        ...(spotifyDeviceId ? { deviceId: spotifyDeviceId } : {}),
                      });

                      if (result.playback || action.toLowerCase() === "shuffle") {
                        sendToClient({
                          type: "spotify_state",
                          playback: result.playback ?? null,
                          notice: result.message,
                          premiumRequired: result.premiumRequired,
                        });
                      }

                      liveSession.sendToolResponse({
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            response: {
                              success: result.success,
                              message: result.message,
                              premiumRequired: Boolean(result.premiumRequired),
                              trackName: result.playback?.track?.name,
                              artistName: result.playback?.track?.artists,
                            },
                          },
                        ],
                      });
                    } else if (call.name === "controlCalendar") {
                      const args = (call.args || {}) as Record<string, unknown>;
                      const result = controlCalendarFromNolan({
                        action: String(args.action || "list_upcoming"),
                        eventId:
                          typeof args.eventId === "string" ? args.eventId : undefined,
                        title: typeof args.title === "string" ? args.title : undefined,
                        date: typeof args.date === "string" ? args.date : undefined,
                        startTime:
                          typeof args.startTime === "string" ? args.startTime : undefined,
                        endDate:
                          typeof args.endDate === "string" ? args.endDate : undefined,
                        endTime:
                          typeof args.endTime === "string" ? args.endTime : undefined,
                        allDay:
                          typeof args.allDay === "boolean" ? args.allDay : undefined,
                        repeat:
                          typeof args.repeat === "string"
                            ? (args.repeat as any)
                            : undefined,
                        location:
                          typeof args.location === "string" ? args.location : undefined,
                        notes:
                          typeof args.notes === "string" ? args.notes : undefined,
                        alert:
                          typeof args.alert === "string"
                            ? (args.alert as any)
                            : undefined,
                        travelTime:
                          typeof args.travelTime === "string"
                            ? (args.travelTime as any)
                            : undefined,
                        calendarName:
                          typeof args.calendarName === "string"
                            ? args.calendarName
                            : undefined,
                        calendarColor:
                          typeof args.calendarColor === "string"
                            ? args.calendarColor
                            : undefined,
                        query: typeof args.query === "string" ? args.query : undefined,
                      });

                      sendToClient({
                        type: "calendar_state",
                        action: result.action,
                        events: listCalendarEvents({ includeHolidays: true }),
                        calendars: result.calendars,
                        event: result.event ?? null,
                        matchedEvents: result.matchedEvents ?? [],
                        notice: result.message,
                      });

                      liveSession.sendToolResponse({
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            response: {
                              success: result.success,
                              action: result.action,
                              message: result.message,
                              event: result.event ?? null,
                              calendars: result.calendars,
                              conflicts: (result.conflicts || []).slice(0, 5),
                              freeSlots: result.freeSlots || [],
                              matchedEvents: (result.matchedEvents || []).slice(0, 10),
                            },
                          },
                        ],
                      });
                    } else if (call.name === "searchAcademicSources") {
                      const args = (call.args || {}) as Record<string, unknown>;
                      const searchQuery =
                        typeof args.query === "string" ? args.query.trim() : "";
                      const englishQuery =
                        typeof args.englishQuery === "string"
                          ? args.englishQuery.trim()
                          : undefined;

                      const research = await searchAcademicSources({
                        query: searchQuery || "Wikipedia",
                        englishQuery,
                        language: sessionLanguage,
                        allowGoogleGrounding: Date.now() >= geminiCreditsBlockedUntil,
                      });

                      if (research.creditsBlocked) {
                        geminiCreditsBlockedUntil = Date.now() + 5 * 60_000;
                      }

                      if (research.sources.length > 0) {
                        sendToClient({
                          type: "academic_sources",
                          query: research.query,
                          sources: research.sources,
                        });
                      }

                      liveSession.sendToolResponse({
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            response: {
                              found: research.found,
                              query: research.query,
                              groundedSummary: research.groundedBrief,
                              sources: research.sources.map((s) => ({
                                title: s.title,
                                publisher: s.publisher,
                                snippet: s.snippet,
                              })),
                            },
                          },
                        ],
                      });
                    } else if (
                      call.name === "controlClock" ||
                      call.name === "controlAppAndSettings"
                    ) {
                      const args = (call.args || {}) as Record<string, unknown>;
                      const toolResult = await executeClientToolOnBrowser(
                        call.name,
                        args
                      );

                      liveSession.sendToolResponse({
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            response: toolResult,
                          },
                        ],
                      });
                    }
                  }
                }

                const content = message.serverContent;
                if (!content) return;

                if (content.interrupted) {
                  sendToClient({ type: "interrupted" });
                }

                if (content.inputTranscription?.text) {
                  sendToClient({
                    type: "input_transcript",
                    text: content.inputTranscription.text,
                  });
                }

                if (content.outputTranscription?.text) {
                  sendToClient({
                    type: "output_transcript",
                    text: content.outputTranscription.text,
                  });
                }

                for (const part of content.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendToClient({
                      type: "audio",
                      data: part.inlineData.data,
                    });
                  }
                }

                if (content.turnComplete) {
                  sendToClient({ type: "turn_complete" });
                }
              },
              onerror: (event) => {
                const errDetail =
                  (event as { message?: string; error?: { message?: string } })
                    ?.error?.message ||
                  (event as { message?: string })?.message ||
                  "Live voice connection encountered an error.";

                if (!liveSetupComplete) {
                  // Let connect() catch handle fallback cleanly without duplicate errors
                  return;
                }

                if (isQuotaOrBillingMessage(errDetail) || isAuthErrorMessage(errDetail)) {
                  geminiCreditsBlockedUntil = Date.now() + 5 * 60_000;
                  console.warn("Gemini Live quota/auth notice:", errDetail);
                } else {
                  console.error("Gemini Live error:", errDetail);
                }
                liveHandledError = true;
                sendToClient({
                  type: "error",
                  isQuotaError: isQuotaOrBillingMessage(errDetail),
                  isAuthError: isAuthErrorMessage(errDetail),
                  message: formatGeminiError(new Error(errDetail)),
                });
              },
              onclose: (event) => {
                if (!liveSetupComplete) {
                  // Setup failure is handled in the catch block below so we can fall back cleanly
                  return;
                }
                if (!isClosing && !liveHandledError) {
                  const reason = (event as { reason?: string })?.reason || "";
                  const isAuthError = isAuthErrorMessage(reason);
                  const isQuotaError = isQuotaOrBillingMessage(reason);

                  if (reason) {
                    if (isQuotaError) {
                      geminiCreditsBlockedUntil = Date.now() + 5 * 60_000;
                    }
                    sendToClient({
                      type: "error",
                      isAuthError,
                      isQuotaError,
                      message: formatGeminiError(new Error(reason)),
                    });
                  } else {
                    sendToClient({ type: "closed" });
                  }
                }
                cleanup();
              },
            },
          });

          liveSetupComplete = true;
          sendToClient({ type: "ready", engine: "gemini-live" });

          if (greetingEnabled && !greetingTriggered && liveSession) {
            greetingTriggered = true;
            const greetingPrompt =
              language === "th"
                ? "The user just joined and selected Thai. Greet them warmly in Thai with friendly male energy (using ครับ) in one short spoken sentence and ask how you can help."
                : "The user just joined and selected English. Greet them warmly in English with friendly energy in one short spoken sentence and ask how you can help.";
            liveSession.sendRealtimeInput({
              text: greetingPrompt,
            });
          }
        } catch (err) {
          const raw = err instanceof Error ? err.message : String(err);
          const isQuota = isQuotaOrBillingMessage(raw);
          const isAuth = isAuthErrorMessage(raw);

          if (liveSession) {
            try {
              liveSession.close();
            } catch {
              // ignore
            }
            liveSession = null;
          }

          if (isQuota || isAuth) {
            geminiCreditsBlockedUntil = Date.now() + 5 * 60_000;
          }

          console.error("Failed to open Gemini Live session:", err);
          sendToClient({
            type: "error",
            isQuotaError: isQuota,
            isAuthError: isAuth,
            message: formatGeminiError(err),
          });
          clientWs.close();
        }
        return;
      }

      if (activeEngine === "gemma-open") {
        if (parsed.type === "text" && typeof parsed.text === "string") {
          const trimmed = parsed.text.trim();
          if (!trimmed) return;
          try {
            const result = await generateGemmaTurn({
              userText: trimmed,
              language: sessionLanguage,
              history: gemmaHistory,
              spotifySessionId,
              spotifyDeviceId: spotifyDeviceId || undefined,
              clientContext,
              onTokenDelta: (delta) => {
                sendToClient({ type: "output_transcript", text: delta });
              },
            });

            if (result.clockCommand) {
              sendToClient({
                type: "client_command",
                tool: "controlClock",
                args: result.clockCommand,
              });
            }

            if (result.appCommand) {
              sendToClient({
                type: "client_command",
                tool: "controlAppAndSettings",
                args: result.appCommand,
              });
            }

            if (result.spotifyResult?.playback) {
              sendToClient({
                type: "spotify_state",
                playback: result.spotifyResult.playback,
                notice: result.spotifyResult.message,
                premiumRequired: result.spotifyResult.premiumRequired,
              });
            }

            if (result.calendarResult) {
              sendToClient({
                type: "calendar_state",
                action: result.calendarResult.action,
                events: listCalendarEvents({ includeHolidays: true }),
                calendars: result.calendarResult.calendars,
                event: result.calendarResult.event ?? null,
                matchedEvents: result.calendarResult.matchedEvents ?? [],
                notice: result.calendarResult.message,
              });
            }

            if (result.stepGuide) {
              sendToClient({
                type: "step_guide",
                guide: result.stepGuide,
              });
            }

            if (result.academicResult && result.academicResult.sources.length > 0) {
              sendToClient({
                type: "academic_sources",
                query: result.academicResult.query,
                sources: result.academicResult.sources,
              });
            }

            gemmaHistory.push(
              { role: "user", content: trimmed },
              { role: "assistant", content: result.replyText }
            );
            if (gemmaHistory.length > 12) {
              gemmaHistory.splice(0, gemmaHistory.length - 12);
            }

            const geminiAudio = await synthesizeGeminiVoice(
              result.replyText,
              sessionLanguage
            );
            if (geminiAudio) {
              sendToClient({ type: "audio_wav", data: geminiAudio });
            } else {
              sendToClient({
                type: "speak_text",
                text: result.replyText,
                language: sessionLanguage,
              });
            }
            sendToClient({ type: "turn_complete" });
          } catch (err) {
            console.error("Nolan turn error:", err);
            sendToClient({
              type: "error",
              message:
                err instanceof Error
                  ? err.message
                  : "Failed to generate response.",
            });
          }
        } else if (parsed.type === "video" && parsed.isUpload) {
          const note =
            sessionLanguage === "th"
              ? "ได้รับรูปภาพแล้วครับ คุณสามารถถามเกี่ยวกับรูปภาพ หรือสั่งเปิดเพลงได้เลยครับ"
              : "I received your image! Ask me anything about it, or tell me what song you'd like to hear.";
          sendToClient({ type: "output_transcript", text: note });
          const geminiAudio = await synthesizeGeminiVoice(note, sessionLanguage);
          if (geminiAudio) {
            sendToClient({ type: "audio_wav", data: geminiAudio });
          } else {
            sendToClient({ type: "speak_text", text: note, language: sessionLanguage });
          }
          sendToClient({ type: "turn_complete" });
        }
        return;
      }

      if (!liveSession) return;

      if (parsed.type === "audio" && typeof parsed.data === "string") {
        try {
          liveSession.sendRealtimeInput({
            audio: {
              data: parsed.data,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        } catch (err) {
          console.error("Error forwarding audio chunk:", err);
        }
      } else if (parsed.type === "video" && typeof parsed.data === "string") {
        const mimeType =
          parsed.mimeType === "image/png" || parsed.mimeType === "image/webp"
            ? parsed.mimeType
            : "image/jpeg";
        try {
          liveSession.sendRealtimeInput({
            video: {
              data: parsed.data,
              mimeType,
            },
          });
        } catch (err) {
          console.error("Error forwarding video/image frame:", err);
        }
      } else if (parsed.type === "text" && typeof parsed.text === "string") {
        const trimmed = parsed.text.trim();
        if (!trimmed) return;
        try {
          liveSession.sendRealtimeInput({
            text: trimmed,
          });
        } catch (err) {
          console.error("Error forwarding text turn:", err);
          sendToClient({
            type: "error",
            message: "Failed to send message to live session.",
          });
        }
      }
    });

    clientWs.on("close", () => {
      cleanup();
    });

    clientWs.on("error", () => {
      cleanup();
    });
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== "true",
      },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Nolan Voice Studio listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
