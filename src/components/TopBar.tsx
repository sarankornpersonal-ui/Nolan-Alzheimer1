import {
  AlertCircle,
  Loader2,
  Mic,
  MicOff,
  Radio,
  Volume2,
} from "lucide-react";
import type { SessionStatus, SpokenLanguage } from "../types/assistant";
import { LiquidSegmentedControl } from "./LiquidToggle";

interface TopBarProps {
  language: SpokenLanguage;
  status: SessionStatus;
  isMuted: boolean;
  elapsedSeconds: number;
  onSelectLanguage: (lang: SpokenLanguage) => void;
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function StatusReadout({
  language,
  status,
  isMuted,
}: {
  language: SpokenLanguage;
  status: SessionStatus;
  isMuted: boolean;
}) {
  const isThai = language === "th";
  switch (status) {
    case "connecting":
      return (
        <span
          title={isThai ? "กำลังเชื่อมต่อ" : "Connecting"}
          aria-label={isThai ? "กำลังเชื่อมต่อ" : "Connecting"}
          className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-white/60 text-zinc-700"
        >
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
        </span>
      );
    case "speaking":
      return (
        <span
          title={isThai ? "กำลังพูด" : "Speaking"}
          aria-label={isThai ? "กำลังพูด" : "Speaking"}
          className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-blue-500/15 text-blue-700"
        >
          <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      );
    case "listening":
      return (
        <span
          title={isMuted ? (isThai ? "ปิดไมค์" : "Muted") : isThai ? "กำลังฟัง" : "Listening"}
          aria-label={isMuted ? (isThai ? "ปิดไมค์" : "Muted") : isThai ? "กำลังฟัง" : "Listening"}
          className={`inline-flex items-center justify-center w-7 h-7 rounded-full ${
            isMuted ? "bg-amber-500/15 text-amber-700" : "bg-emerald-500/15 text-emerald-700"
          }`}
        >
          {isMuted ? (
            <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <Radio className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </span>
      );
    case "error":
      return (
        <span
          title={isThai ? "ขัดข้อง" : "Error"}
          aria-label={isThai ? "ขัดข้อง" : "Error"}
          className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-red-500/15 text-red-700"
        >
          <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      );
    default:
      return (
        <span
          title={isThai ? "พร้อม" : "Ready"}
          aria-label={isThai ? "พร้อม" : "Ready"}
          className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-white/60 text-zinc-500"
        >
          <Mic className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      );
  }
}

export function TopBar({
  language,
  status,
  isMuted,
  elapsedSeconds,
  onSelectLanguage,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 px-4 sm:px-6 pt-3">
      <div className="max-w-5xl mx-auto px-4 sm:px-5 h-14 rounded-2xl liquid-glass flex items-center justify-between gap-4">
        {/* Zone 1: Brand Wordmark */}
        <span className="text-base sm:text-lg font-semibold tracking-tight text-zinc-900 whitespace-nowrap shrink-0">
          Nolan
        </span>

        {/* Zone 2: Animated Sliding Language Switcher */}
        <LiquidSegmentedControl
          layoutId="topbar-language-pill"
          ariaLabel="Select spoken language"
          value={language}
          isThai={language === "th"}
          onChange={onSelectLanguage}
          options={[
            { value: "th", label: "TH" },
            { value: "en", label: "EN" },
          ]}
        />

        {/* Zone 3: Live Status & Duration */}
        <div className="flex items-center gap-2 shrink-0">
          <StatusReadout
            language={language}
            status={status}
            isMuted={isMuted}
          />
          <span
            className="hidden sm:inline-block font-mono tabular-nums text-xs font-medium text-zinc-700 bg-white/65 border border-white/80 px-2.5 py-1 rounded-full"
            aria-label="Session duration"
          >
            {formatDuration(elapsedSeconds)}
          </span>
        </div>
      </div>
    </header>
  );
}
