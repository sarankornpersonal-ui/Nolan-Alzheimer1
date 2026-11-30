import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Laptop,
  Loader2,
  LogIn,
  LogOut,
  Music,
  Pause,
  Play,
  Search,
  Settings,
  Shuffle,
  SkipBack,
  SkipForward,
  User,
  Volume2,
  X,
} from "lucide-react";
import type {
  SpokenLanguage,
  SpotifyAuthState,
  SpotifyPlaybackState,
  SpotifySearchTrack,
} from "../types/assistant";
import { SpotifyLiquidGlassIcon } from "./AppGridWorkspace";
import { IosFullScreenApp } from "./IosFullScreenApp";

function formatMs(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

interface SpotifyAppPopupProps {
  language: SpokenLanguage;
  authState: SpotifyAuthState;
  playback: SpotifyPlaybackState | null;
  authError: string | null;
  searchError?: string | null;
  isConnecting: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (positionMs: number) => void;
  onToggleShuffle: () => void;
  onTransferDevice: (deviceId: string) => void;
  onSearchTracks: (query: string) => Promise<SpotifySearchTrack[]>;
  onPlayTrack: (opts: { uri?: string; contextUri?: string; query?: string }) => Promise<unknown>;
  onStopAndClose: () => void;
  onSetVolume: (percent: number) => void;
  onSaveRedirectUri: (uri: string) => Promise<{ ok: boolean; error?: string }>;
  onClearAuthError: () => void;
  onClearSearchError?: () => void;
  onRefreshStatus?: () => void;
  hapticEnabled?: boolean;
  onToggleHaptic?: (enabled: boolean) => void;
  requestedTab?: { tab: "All" | "Music" | "Podcats" | "Audiobooks"; seq: number } | null;
  onClose: () => void;
}

const CATEGORY_CARDS = [
  {
    id: "music",
    label: "Music",
    bgClass: "bg-[#EC1E7B]",
    searchPrompt: "Top Pop Hits 2026",
  },
  {
    id: "podcats",
    label: "Podcats",
    bgClass: "bg-[#004632]",
    searchPrompt: "Top Podcasts",
  },
  {
    id: "audiobooks",
    label: "Audiobooks",
    bgClass: "bg-[#0000BA]",
    searchPrompt: "Audiobook Stories",
  },
  {
    id: "live_events",
    label: "Live Events",
    bgClass: "bg-[#6A00A8]",
    searchPrompt: "Live Concert Acoustics",
  },
];

export function SpotifyAppPopup({
  language,
  authState,
  playback,
  authError,
  searchError,
  isConnecting,
  onConnect,
  onDisconnect,
  onTogglePlay,
  onNext,
  onPrevious,
  onSeek,
  onToggleShuffle,
  onTransferDevice,
  onSearchTracks,
  onPlayTrack,
  onStopAndClose,
  onSetVolume,
  onSaveRedirectUri,
  onClearAuthError,
  onClearSearchError,
  onRefreshStatus,
  hapticEnabled,
  onToggleHaptic,
  requestedTab = null,
  onClose,
}: SpotifyAppPopupProps) {
  const prefersReducedMotion = useReducedMotion();
  const isThai = language === "th";

  const [activeTab, setActiveTab] = useState<string>(() => {
    if (requestedTab?.tab) return requestedTab.tab;
    try {
      const saved = JSON.parse(localStorage.getItem("nolan_spotify_ui_v1") || "{}");
      return typeof saved.activeTab === "string" ? saved.activeTab : "All";
    } catch {
      return "All";
    }
  });

  useEffect(() => {
    if (!requestedTab) return;
    setActiveTab(requestedTab.tab);
  }, [requestedTab?.seq, requestedTab?.tab]);
  const [searchQuery, setSearchQuery] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("nolan_spotify_ui_v1") || "{}");
      return typeof saved.searchQuery === "string" ? saved.searchQuery : "";
    } catch {
      return "";
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(
        "nolan_spotify_ui_v1",
        JSON.stringify({ activeTab, searchQuery })
      );
    } catch {
      // ignore storage errors
    }
  }, [activeTab, searchQuery]);
  const [searchResults, setSearchResults] = useState<SpotifySearchTrack[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [copiedUri, setCopiedUri] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [scrubMs, setScrubMs] = useState<number>(playback?.progressMs || 0);

  // Client ID / Secret setup form state
  const [clientIdDraft, setClientIdDraft] = useState("");
  const [clientSecretDraft, setClientSecretDraft] = useState("");
  const [isSavingCreds, setIsSavingCreds] = useState(false);
  const [credsStatus, setCredsStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!isScrubbing) {
      setScrubMs(playback?.progressMs || 0);
    }
  }, [isScrubbing, playback?.progressMs]);

  const activeCallbackUrl =
    authState.callbackUrl ||
    (typeof window !== "undefined"
      ? `${window.location.origin}/api/auth/spotify/callback`
      : "");

  const [uriDraft, setUriDraft] = useState<string>(
    () => authState.savedRedirectUri || activeCallbackUrl
  );
  const [isSavingUri, setIsSavingUri] = useState(false);
  const [uriStatusMsg, setUriStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (authState.savedRedirectUri) {
      setUriDraft(authState.savedRedirectUri);
    }
  }, [authState.savedRedirectUri]);

  const handleCopyUri = () => {
    const target = (uriDraft || activeCallbackUrl).trim();
    if (!target) return;
    navigator.clipboard.writeText(target).then(() => {
      setCopiedUri(true);
      window.setTimeout(() => setCopiedUri(false), 2200);
    });
  };

  const handleSaveUri = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setIsSavingUri(true);
    setUriStatusMsg(null);
    const res = await onSaveRedirectUri(uriDraft);
    setIsSavingUri(false);
    if (res.ok) {
      setUriStatusMsg(isThai ? "บันทึก URI เรียบร้อยแล้ว" : "Saved successfully");
      window.setTimeout(() => setUriStatusMsg(null), 2600);
    } else {
      setUriStatusMsg(res.error || (isThai ? "ลิงก์ไม่ถูกต้อง" : "Invalid URI"));
    }
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientIdDraft.trim() || !clientSecretDraft.trim()) return;
    setIsSavingCreds(true);
    setCredsStatus(null);
    try {
      const res = await fetch("/api/spotify/config", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
        body: JSON.stringify({
          clientId: clientIdDraft.trim(),
          clientSecret: clientSecretDraft.trim(),
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setCredsStatus(isThai ? "บันทึก Client ID/Secret เรียบร้อย" : "Saved credentials successfully");
        setClientIdDraft("");
        setClientSecretDraft("");
        onRefreshStatus?.();
        window.setTimeout(() => setCredsStatus(null), 3000);
      } else {
        setCredsStatus(data.error || "Save failed");
      }
    } catch {
      setCredsStatus(isThai ? "บันทึกล้มเหลว" : "Save failed");
    } finally {
      setIsSavingCreds(false);
    }
  };

  const handleResetUri = async () => {
    setIsSavingUri(true);
    setUriStatusMsg(null);
    const res = await onSaveRedirectUri("");
    setIsSavingUri(false);
    if (res.ok) {
      const fallback =
        authState.defaultCallbackUrl ||
        (typeof window !== "undefined"
          ? `${window.location.origin}/api/auth/spotify/callback`
          : "");
      setUriDraft(fallback);
      setUriStatusMsg(isThai ? "รีเซ็ตเป็นค่าเริ่มต้นแล้ว" : "Reset to default");
      window.setTimeout(() => setUriStatusMsg(null), 2400);
    }
  };

  const runSearch = async (q: string) => {
    const clean = q.trim();
    if (!clean) return;
    setIsSearching(true);
    try {
      const tracks = await onSearchTracks(clean);
      setSearchResults(tracks);
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(searchQuery);
  };

  const handleCategoryClick = (prompt: string, label: string) => {
    setActiveTab(label);
    setSearchQuery(prompt);
    void runSearch(prompt);
  };

  const devices = playback?.devices || [];
  const volume = playback?.volumePercent ?? 60;
  const durationMs = playback?.durationMs || playback?.track?.durationMs || 0;
  const displayProgressMs = Math.min(
    durationMs,
    isScrubbing ? scrubMs : playback?.progressMs || 0
  );

  const spotifyHeaderLeft = (
    <div className="flex items-center gap-2 overflow-x-auto scrollbar-none no-scrollbar py-0.5">
      <button
        type="button"
        onClick={() => setShowProfileModal(true)}
        aria-label="Profile"
        className="relative w-10 h-10 rounded-full bg-[#c5cfd6] hover:bg-white text-zinc-900 transition-all shrink-0 cursor-pointer shadow-sm active:scale-95 flex items-center justify-center overflow-hidden"
      >
        {authState.avatarUrl ? (
          <img
            src={authState.avatarUrl}
            alt="Profile"
            className="w-full h-full object-cover"
          />
        ) : (
          <User className="w-5 h-5 text-zinc-700" />
        )}
        {authState.connected && (
          <span className="absolute bottom-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-[#1ed760] border-2 border-black" />
        )}
      </button>

      <button
        type="button"
        onClick={() => {
          setActiveTab("All");
          setSearchQuery("");
          setSearchResults([]);
        }}
        className={`h-9 px-4 rounded-full text-xs sm:text-[13px] font-semibold transition-all shrink-0 cursor-pointer active:scale-95 inline-flex items-center justify-center ${
          activeTab === "All"
            ? "bg-[#1ed760] text-black shadow-sm"
            : "bg-[#282828] text-white hover:bg-[#323232]"
        }`}
      >
        All
      </button>

      <button
        type="button"
        onClick={() => handleCategoryClick("Top Hits Music", "Music")}
        className={`h-9 px-4 rounded-full text-xs sm:text-[13px] font-medium transition-all shrink-0 cursor-pointer active:scale-95 inline-flex items-center justify-center ${
          activeTab === "Music"
            ? "bg-[#1ed760] text-black font-semibold"
            : "bg-[#282828] text-white hover:bg-[#323232]"
        }`}
      >
        Music
      </button>

      <button
        type="button"
        onClick={() => handleCategoryClick("Top Podcasts", "Podcats")}
        className={`h-9 px-4 rounded-full text-xs sm:text-[13px] font-medium transition-all shrink-0 cursor-pointer active:scale-95 inline-flex items-center justify-center ${
          activeTab === "Podcats"
            ? "bg-[#1ed760] text-black font-semibold"
            : "bg-[#282828] text-white hover:bg-[#323232]"
        }`}
      >
        Podcats
      </button>

      <button
        type="button"
        onClick={() => handleCategoryClick("Audiobook Stories", "Audiobooks")}
        className={`h-9 px-4 rounded-full text-xs sm:text-[13px] font-medium transition-all shrink-0 cursor-pointer active:scale-95 inline-flex items-center justify-center ${
          activeTab === "Audiobooks"
            ? "bg-[#1ed760] text-black font-semibold"
            : "bg-[#282828] text-white hover:bg-[#323232]"
        }`}
      >
        Audiobooks
      </button>
    </div>
  );

  return (
    <IosFullScreenApp
      title="Spotify"
      language={language}
      icon={<SpotifyLiquidGlassIcon size="sm" />}
      onClose={onClose}
      variant="spotify-dark"
      hapticEnabled={hapticEnabled}
      onToggleHaptic={onToggleHaptic}
      headerLeft={spotifyHeaderLeft}
    >
      <div className="text-white max-w-4xl mx-auto pt-2 pb-28 select-none font-sans">

        {/* Not Connected Compact Icon Bar */}
        {!authState.connected && (
          <div className="mb-4 px-4 py-3 rounded-2xl bg-[#181818] border border-white/10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-[#1ed760] text-black flex items-center justify-center shrink-0">
                <Music className="w-4 h-4" />
              </div>
              <p className="text-sm font-semibold text-white">Spotify</p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={isConnecting}
                onClick={onConnect}
                aria-label={isThai ? "เชื่อมต่อ Spotify" : "Connect Spotify"}
                title={isThai ? "เชื่อมต่อ Spotify" : "Connect Spotify"}
                className="w-9 h-9 rounded-full bg-[#1ed760] hover:bg-[#1db954] text-black flex items-center justify-center transition-all cursor-pointer shadow-md active:scale-95 disabled:opacity-50"
              >
                {isConnecting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                aria-label="Settings"
                title="Settings"
                className="w-9 h-9 rounded-full bg-[#2a2a2a] hover:bg-[#383838] text-zinc-300 flex items-center justify-center transition-colors cursor-pointer"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {authError && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-red-950/80 text-red-200 text-xs border border-red-800/60"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              <p className="truncate">{authError}</p>
            </div>
            <button
              type="button"
              onClick={onClearAuthError}
              className="text-red-400 hover:text-white shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {searchError && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-3 p-3 rounded-2xl bg-amber-950/80 text-amber-200 text-xs border border-amber-700/60"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <p className="truncate">{searchError}</p>
            </div>
            {onClearSearchError && (
              <button
                type="button"
                onClick={onClearSearchError}
                className="text-amber-300 hover:text-white shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Search Bar + Shuffle Toggle Row */}
        <div className="pt-2 pb-6 flex flex-wrap sm:flex-nowrap items-center gap-3">
          <form
            onSubmit={handleSearchSubmit}
            className="w-full max-w-lg bg-white rounded-full px-4 py-3 flex items-center gap-3 shadow-[0_4px_20px_rgba(0,0,0,0.5)] transition-all focus-within:ring-2 focus-within:ring-[#1ed760]"
          >
            <Search className="w-5 h-5 text-black stroke-[2.2] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="What do you want to listen to?"
              className="w-full bg-transparent text-black text-[15px] sm:text-base placeholder:text-zinc-600 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSearchResults([]);
                }}
                className="text-zinc-500 hover:text-black cursor-pointer p-0.5"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            {isSearching && <Loader2 className="w-4 h-4 text-zinc-600 animate-spin shrink-0" />}
          </form>

          <button
            type="button"
            onClick={onToggleShuffle}
            aria-pressed={Boolean(playback?.shuffleState)}
            aria-label={playback?.shuffleState ? "Disable Shuffle" : "Enable Shuffle"}
            title="Shuffle"
            className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 cursor-pointer active:scale-95 transition-all shadow-md ${
              playback?.shuffleState
                ? "bg-[#1ed760] hover:bg-[#1db954] text-black shadow-md"
                : "bg-[#282828] hover:bg-[#333333] text-white border border-white/10"
            }`}
          >
            <Shuffle className="w-5 h-5 shrink-0" aria-hidden="true" />
          </button>
        </div>

        {/* Big Colorful Category Cards (Exact 4 Cards from screenshot) */}
        <div className="pt-1 pb-8">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5 sm:gap-4">
            {CATEGORY_CARDS.map((cat) => (
              <motion.button
                key={cat.id}
                type="button"
                whileHover={prefersReducedMotion ? undefined : { scale: 1.03 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                onClick={() => handleCategoryClick(cat.searchPrompt, cat.label)}
                className={`${cat.bgClass} rounded-[22px] sm:rounded-[24px] p-5 sm:p-6 h-28 sm:h-32 text-left flex flex-col justify-between shadow-lg cursor-pointer transition-shadow hover:shadow-xl relative overflow-hidden group`}
              >
                <span className="text-xl sm:text-2xl font-bold tracking-tight text-white font-en">
                  {cat.label}
                </span>

                {/* Subtle sheen highlight */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-6 -bottom-6 w-24 h-24 rounded-full bg-white/15 blur-xl group-hover:scale-125 transition-transform"
                />
              </motion.button>
            ))}
          </div>
        </div>



        {/* Search Results List */}
        {searchResults.length > 0 && (
          <div className="pb-8">
            <div className="bg-[#121212] rounded-[24px] p-2 divide-y divide-white/[0.06] border border-white/5">
              {searchResults.map((track) => (
                <div
                  key={track.id}
                  className="p-3 sm:p-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.06] rounded-[18px] transition-colors group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    {track.albumArtUrl ? (
                      <img
                        src={track.albumArtUrl}
                        alt={track.name}
                        className="w-12 h-12 rounded-[12px] object-cover shrink-0 shadow-sm"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-[12px] bg-zinc-800 flex items-center justify-center shrink-0">
                        <Music className="w-5 h-5 text-zinc-400" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-[15px] font-medium text-white truncate font-en">
                        {track.name}
                      </p>
                      <p className="text-[12px] text-zinc-400 truncate mt-0.5 font-en">
                        {track.artists}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <motion.button
                      type="button"
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.92 }}
                      onClick={() => void onPlayTrack({ uri: track.uri })}
                      aria-label={`Play ${track.name}`}
                      className="w-10 h-10 rounded-full flex items-center justify-center bg-[#1ed760] hover:bg-[#1db954] text-black transition-all cursor-pointer shadow-md group-hover:scale-105"
                    >
                      <Play className="w-4 h-4 ml-0.5 fill-current" />
                    </motion.button>
                    {track.externalUrl && (
                      <a
                        href={track.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
                        title="Open in Spotify"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Persistent Dark Now Playing Bar (Supports both Native SDK and Single Persistent Background Embed) */}
        {(playback?.track || playback?.embedUrl) && (
          <div className="fixed inset-x-2 sm:inset-x-6 bottom-16 sm:bottom-20 z-40 max-w-4xl mx-auto bg-[#181818]/95 backdrop-blur-xl border border-white/10 rounded-[24px] p-3 sm:p-3.5 shadow-[0_12px_36px_rgba(0,0,0,0.8)] space-y-2.5">
            {playback.useEmbed && (playback.embedUrl || playback.track?.id) ? (
              <div className="flex flex-col sm:flex-row items-center gap-3">
                <div className="w-full flex-1 min-w-0 rounded-xl overflow-hidden bg-black">
                  <div
                    data-spotify-embed-slot={!showProfileModal ? "true" : undefined}
                    className="w-full h-[80px] rounded-xl bg-black/80"
                  />
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={onToggleShuffle}
                    aria-pressed={Boolean(playback.shuffleState)}
                    aria-label="Toggle shuffle"
                    title="Shuffle"
                    className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      playback.shuffleState
                        ? "text-[#1ed760] bg-[#1ed760]/15 hover:bg-[#1ed760]/25"
                        : "text-zinc-400 hover:text-white hover:bg-white/10"
                    }`}
                  >
                    <Shuffle className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onPrevious}
                    aria-label="Previous track"
                    className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onNext}
                    aria-label="Next track"
                    className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={onStopAndClose}
                    aria-label={isThai ? "ปิดเครื่องเล่นเพลง" : "Close player"}
                    title={isThai ? "ปิดเครื่องเล่นเพลง" : "Close player"}
                    className="w-10 h-10 rounded-full flex items-center justify-center bg-white/10 hover:bg-red-500/30 text-zinc-200 hover:text-white transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  {/* Album Art & Title */}
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {playback.track?.albumArtUrl ? (
                      <img
                        src={playback.track.albumArtUrl}
                        alt={playback.track.name}
                        className="w-12 h-12 sm:w-14 sm:h-14 rounded-[12px] object-cover shrink-0 shadow-md"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-[12px] bg-zinc-800 flex items-center justify-center shrink-0">
                        <Music className="w-6 h-6 text-zinc-400" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm sm:text-[15px] font-semibold text-white truncate">
                        {playback.track?.name}
                      </p>
                      <p className="text-xs text-zinc-400 truncate mt-0.5">
                        {playback.track?.artists}
                      </p>
                    </div>
                  </div>

                  {/* Transport buttons */}
                  <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={onToggleShuffle}
                      aria-pressed={Boolean(playback.shuffleState)}
                      aria-label="Toggle shuffle"
                      title="Shuffle"
                      className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                        playback.shuffleState
                          ? "text-[#1ed760] bg-[#1ed760]/15 hover:bg-[#1ed760]/25"
                          : "text-zinc-400 hover:text-white hover:bg-white/10"
                      }`}
                    >
                      <Shuffle className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={onPrevious}
                      aria-label="Previous track"
                      className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <SkipBack className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={onTogglePlay}
                      aria-label={playback.isPlaying ? "Pause" : "Play"}
                      className="w-11 h-11 rounded-full flex items-center justify-center bg-white hover:bg-zinc-200 text-black active:scale-95 transition-all cursor-pointer shadow-md"
                    >
                      {playback.isPlaying ? (
                        <Pause className="w-5 h-5 fill-current" />
                      ) : (
                        <Play className="w-5 h-5 ml-0.5 fill-current" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={onNext}
                      aria-label="Next track"
                      className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    >
                      <SkipForward className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Volume / Device picker */}
                  <div className="hidden md:flex items-center gap-3 shrink-0 pl-2 border-l border-white/10">
                    <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                      <Laptop className="w-3.5 h-3.5" />
                      {devices.length > 0 ? (
                        <select
                          value={playback.deviceId || devices.find((d) => d.isActive)?.id || ""}
                          onChange={(e) => onTransferDevice(e.target.value)}
                          className="bg-transparent text-white text-xs border-none focus:outline-none cursor-pointer max-w-[100px] truncate"
                        >
                          {devices.map((d) => (
                            <option key={d.id} value={d.id} className="bg-zinc-900 text-white">
                              {d.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="truncate max-w-[90px]">{playback.deviceName || "Device"}</span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <Volume2 className="w-3.5 h-3.5 text-zinc-400" />
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={volume}
                        onChange={(e) => onSetVolume(Number(e.target.value))}
                        className="w-16 accent-[#1ed760] cursor-pointer"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onStopAndClose}
                    aria-label={isThai ? "ปิดเครื่องเล่นเพลง" : "Close player"}
                    title={isThai ? "ปิดเครื่องเล่นเพลง" : "Close player"}
                    className="w-10 h-10 rounded-full flex items-center justify-center bg-white/10 hover:bg-red-500/30 text-zinc-300 hover:text-white transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Track Scrubbing Bar */}
                {durationMs > 0 && (
                  <div className="flex items-center gap-2.5 px-1">
                    <span className="text-[11px] text-zinc-400 font-mono tabular-nums w-9 text-right">
                      {formatMs(displayProgressMs)}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={durationMs}
                      step={1000}
                      value={displayProgressMs}
                      aria-label={isThai ? "เลื่อนเวลาเพลง" : "Seek playback time"}
                      onMouseDown={() => setIsScrubbing(true)}
                      onTouchStart={() => setIsScrubbing(true)}
                      onChange={(e) => setScrubMs(Number(e.target.value))}
                      onMouseUp={(e) => {
                        const val = Number((e.target as HTMLInputElement).value);
                        setIsScrubbing(false);
                        onSeek(val);
                      }}
                      onTouchEnd={(e) => {
                        const val = Number((e.target as HTMLInputElement).value);
                        setIsScrubbing(false);
                        onSeek(val);
                      }}
                      className="flex-1 h-1.5 accent-[#1ed760] cursor-pointer rounded-full"
                    />
                    <span className="text-[11px] text-zinc-400 font-mono tabular-nums w-9">
                      {formatMs(durationMs)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Profile & Redirect URI Setup Modal */}
        {showProfileModal && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          >
            <div className="bg-[#181818] border border-white/15 rounded-[28px] max-w-md w-full p-6 text-white space-y-5 shadow-2xl relative">
              {/* Close button */}
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              <div className="flex items-center justify-between gap-3 pr-10">
                <div className="flex items-center gap-3 min-w-0">
                  {authState.avatarUrl ? (
                    <img
                      src={authState.avatarUrl}
                      alt="Spotify"
                      className="w-11 h-11 rounded-full object-cover border border-[#1ed760] shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-[#1ed760] text-black font-bold flex items-center justify-center text-base shrink-0">
                      {(authState.displayName || "S").slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <h3 className="text-base font-bold text-white truncate">
                    {authState.displayName || "Spotify"}
                  </h3>
                </div>

                {authState.connected ? (
                  <button
                    type="button"
                    onClick={() => {
                      onDisconnect();
                      setShowProfileModal(false);
                    }}
                    aria-label={isThai ? "ออกจากระบบ Spotify" : "Disconnect Spotify"}
                    title={isThai ? "ออกจากระบบ Spotify" : "Disconnect Spotify"}
                    className="w-10 h-10 rounded-full bg-red-600/20 text-red-400 hover:bg-red-600/30 transition-colors cursor-pointer flex items-center justify-center shrink-0"
                  >
                    <LogOut className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isConnecting}
                    onClick={() => {
                      onConnect();
                      setShowProfileModal(false);
                    }}
                    aria-label={isThai ? "เชื่อมต่อ Spotify" : "Connect Spotify"}
                    title={isThai ? "เชื่อมต่อ Spotify" : "Connect Spotify"}
                    className="w-10 h-10 rounded-full bg-[#1ed760] hover:bg-[#1db954] text-black transition-all cursor-pointer shadow-md flex items-center justify-center shrink-0"
                  >
                    {isConnecting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <LogIn className="w-4 h-4" />
                    )}
                  </button>
                )}
              </div>

              {/* Redirect URI Card */}
              <div className="pt-2 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-300">
                    Redirect URI
                  </span>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                </div>

                <div className="relative">
                  <input
                    type="text"
                    readOnly
                    value={uriDraft}
                    className="w-full bg-[#121212] text-xs font-mono text-zinc-300 p-2.5 pr-11 rounded-xl border border-white/10 focus:outline-none select-all"
                  />
                  <button
                    type="button"
                    onClick={handleCopyUri}
                    aria-label={copiedUri ? "Copied" : "Copy URI"}
                    title={copiedUri ? "Copied" : "Copy URI"}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer flex items-center justify-center"
                  >
                    {copiedUri ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              {/* Manual Spotify Client ID / Secret setup form */}
              <form onSubmit={handleSaveCredentials} className="pt-2 border-t border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-zinc-400" />
                    <span>API Keys</span>
                  </span>
                  <button
                    type="submit"
                    disabled={isSavingCreds || !clientIdDraft.trim() || !clientSecretDraft.trim()}
                    aria-label="Save API Keys"
                    title="Save API Keys"
                    className="w-10 h-10 rounded-full bg-white/15 hover:bg-[#1ed760] hover:text-black text-white transition-colors cursor-pointer disabled:opacity-40 flex items-center justify-center"
                  >
                    {isSavingCreds ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  </button>
                </div>

                <input
                  type="text"
                  placeholder="SPOTIFY_CLIENT_ID"
                  value={clientIdDraft}
                  onChange={(e) => setClientIdDraft(e.target.value)}
                  className="w-full bg-[#121212] text-xs font-mono text-white p-2 rounded-xl border border-white/10 focus:outline-none"
                />

                <input
                  type="password"
                  placeholder="SPOTIFY_CLIENT_SECRET"
                  value={clientSecretDraft}
                  onChange={(e) => setClientSecretDraft(e.target.value)}
                  className="w-full bg-[#121212] text-xs font-mono text-white p-2 rounded-xl border border-white/10 focus:outline-none"
                />

                {credsStatus && (
                  <p className="text-[11px] text-emerald-400 text-center font-medium">
                    {credsStatus}
                  </p>
                )}
              </form>
            </div>
          </div>
        )}
      </div>
    </IosFullScreenApp>
  );
}
