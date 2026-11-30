import { useCallback, useEffect, useRef, useState } from "react";
import type {
  SpotifyAuthState,
  SpotifyPlaybackState,
  SpotifySearchTrack,
} from "../types/assistant";

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void;
    Spotify?: {
      Player: new (options: {
        name: string;
        getOAuthToken: (cb: (token: string) => void) => void;
        volume?: number;
      }) => SpotifyPlayerInstance;
    };
  }
}

interface SpotifyPlayerInstance {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  activateElement?: () => Promise<void>;
  addListener: (event: string, cb: (...args: any[]) => void) => void;
  removeListener: (event: string, cb: (...args: any[]) => void) => void;
  togglePlay: () => Promise<void>;
  nextTrack: () => Promise<void>;
  previousTrack: () => Promise<void>;
  seek?: (positionMs: number) => Promise<void>;
  setVolume: (volume: number) => Promise<void>;
}

const STORAGE_KEY = "nolan_spotify_session_id";
const PERSISTENT_TOKEN_KEY = "nolan_spotify_persistent_token";
const AUTH_CACHE_KEY = "nolan_spotify_auth_cache";
const REDIRECT_URI_KEY = "nolan_spotify_redirect_uri";

function readStorage(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (value === null) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, value);
    }
  } catch {
    // ignore storage errors
  }
}

function readCachedAuthState(): SpotifyAuthState {
  const raw = readStorage(AUTH_CACHE_KEY);
  const savedUri = readStorage(REDIRECT_URI_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<SpotifyAuthState>;
      if (parsed && typeof parsed === "object" && parsed.connected) {
        return {
          configured: Boolean(parsed.configured ?? true),
          connected: true,
          displayName: parsed.displayName,
          product: parsed.product,
          avatarUrl: parsed.avatarUrl,
          callbackUrl: savedUri || parsed.callbackUrl,
          savedRedirectUri: savedUri,
        };
      }
    } catch {
      // ignore invalid cache
    }
  }
  return {
    configured: false,
    connected: false,
    ...(savedUri ? { callbackUrl: savedUri, savedRedirectUri: savedUri } : {}),
  };
}

export function useSpotify() {
  const [authState, setAuthState] = useState<SpotifyAuthState>(readCachedAuthState);
  const [playback, setPlayback] = useState<SpotifyPlaybackState | null>(null);
  const [playerNotice, setPlayerNotice] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSdkReady, setIsSdkReady] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [spotifySessionId, setSpotifySessionId] = useState<string | null>(() =>
    readStorage(STORAGE_KEY)
  );
  const [persistentToken, setPersistentToken] = useState<string | null>(() =>
    readStorage(PERSISTENT_TOKEN_KEY)
  );

  const playerRef = useRef<SpotifyPlayerInstance | null>(null);
  const deviceIdRef = useRef<string | null>(null);
  const lastSearchTracksRef = useRef<SpotifySearchTrack[]>([]);
  const sessionIdRef = useRef<string | null>(spotifySessionId);
  const persistentTokenRef = useRef<string | null>(persistentToken);
  const popupWatcherRef = useRef<number | null>(null);
  const isTogglingRef = useRef(false);

  const activatePlayerAudio = useCallback(() => {
    try {
      void playerRef.current?.activateElement?.();
    } catch {
      // ignore if browser/SDK doesn't support activateElement
    }
  }, []);

  useEffect(() => {
    sessionIdRef.current = spotifySessionId;
  }, [spotifySessionId]);

  useEffect(() => {
    persistentTokenRef.current = persistentToken;
  }, [persistentToken]);

  const clearPopupWatcher = useCallback(() => {
    if (popupWatcherRef.current !== null) {
      window.clearInterval(popupWatcherRef.current);
      popupWatcherRef.current = null;
    }
  }, []);

  const getSpotifyHeaders = useCallback((includeJsonContentType = false): HeadersInit => {
    const headers: Record<string, string> = {
      "X-Requested-With": "XMLHttpRequest",
    };
    if (includeJsonContentType) {
      headers["Content-Type"] = "application/json";
    }
    const activeSessionId = sessionIdRef.current || readStorage(STORAGE_KEY);
    if (activeSessionId) {
      headers["x-spotify-session"] = activeSessionId;
    }
    const activeRestoreToken =
      persistentTokenRef.current || readStorage(PERSISTENT_TOKEN_KEY);
    if (activeRestoreToken) {
      headers["x-spotify-restore"] = activeRestoreToken;
    }
    const savedRedirectUri = readStorage(REDIRECT_URI_KEY);
    if (savedRedirectUri) {
      headers["x-spotify-redirect-uri"] = savedRedirectUri;
    }
    return headers;
  }, []);

  const fetchStatus = useCallback(async () => {
    try {
      const originParam = encodeURIComponent(window.location.origin);
      const res = await fetch(`/api/spotify/status?origin=${originParam}`, {
        headers: getSpotifyHeaders(),
      });
      if (res.ok) {
        const data = (await res.json()) as any;
        const localSavedUri = readStorage(REDIRECT_URI_KEY);
        const resolvedSavedUri = data.savedRedirectUri ?? localSavedUri ?? null;
        if (data.savedRedirectUri && typeof data.savedRedirectUri === "string") {
          writeStorage(REDIRECT_URI_KEY, data.savedRedirectUri);
        }

        const nextAuthState: SpotifyAuthState = {
          configured: Boolean(data.configured),
          connected: Boolean(data.connected),
          displayName: data.displayName,
          product: data.product,
          avatarUrl: data.avatarUrl,
          callbackUrl: data.callbackUrl || resolvedSavedUri || undefined,
          savedRedirectUri: resolvedSavedUri,
          defaultCallbackUrl: data.defaultCallbackUrl,
        };
        setAuthState(nextAuthState);

        if (data.connected) {
          writeStorage(
            AUTH_CACHE_KEY,
            JSON.stringify({
              configured: nextAuthState.configured,
              connected: true,
              displayName: nextAuthState.displayName,
              product: nextAuthState.product,
              avatarUrl: nextAuthState.avatarUrl,
              callbackUrl: nextAuthState.callbackUrl,
            })
          );
        } else {
          writeStorage(AUTH_CACHE_KEY, null);
        }

        if (data.sessionId && typeof data.sessionId === "string") {
          sessionIdRef.current = data.sessionId;
          setSpotifySessionId(data.sessionId);
          writeStorage(STORAGE_KEY, data.sessionId);
        }
        if (data.persistentToken && typeof data.persistentToken === "string") {
          persistentTokenRef.current = data.persistentToken;
          setPersistentToken(data.persistentToken);
          writeStorage(PERSISTENT_TOKEN_KEY, data.persistentToken);
        }
        if (data.playback) {
          setPlayback(data.playback);
        }
      }
    } catch (err) {
      console.error("Failed to fetch Spotify status:", err);
    }
  }, [getSpotifyHeaders]);

  // Initialize status on mount
  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    return () => clearPopupWatcher();
  }, [clearPopupWatcher]);

  // Smooth 1-second playback progress ticker for track seek bar
  useEffect(() => {
    if (!playback?.isPlaying || playback?.useEmbed || !playback?.durationMs) {
      return;
    }
    const timer = window.setInterval(() => {
      setPlayback((prev) => {
        if (!prev || !prev.isPlaying || !prev.durationMs) return prev;
        const nextPos = Math.min(prev.durationMs, (prev.progressMs || 0) + 1000);
        return { ...prev, progressMs: nextPos };
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [playback?.isPlaying, playback?.useEmbed, playback?.durationMs]);

  // Sync login written by OAuth popup via localStorage storage events
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (
        e.key === STORAGE_KEY ||
        e.key === PERSISTENT_TOKEN_KEY ||
        e.key === AUTH_CACHE_KEY
      ) {
        const sid = readStorage(STORAGE_KEY);
        const ptok = readStorage(PERSISTENT_TOKEN_KEY);
        if (sid) {
          sessionIdRef.current = sid;
          setSpotifySessionId(sid);
        }
        if (ptok) {
          persistentTokenRef.current = ptok;
          setPersistentToken(ptok);
        }
        if (sid || ptok) {
          setIsConnecting(false);
          clearPopupWatcher();
          void fetchStatus();
        }
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [clearPopupWatcher, fetchStatus]);

  // Listen for OAuth popup completion or error with strict origin check
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      try {
        const origin = event.origin || "";
        const isTrustedOrigin =
          origin === window.location.origin ||
          origin.endsWith(".run.app") ||
          origin.includes("localhost");
        if (!isTrustedOrigin) {
          return;
        }
      } catch {
        return;
      }

      if (event.data?.type === "SPOTIFY_AUTH_SUCCESS") {
        clearPopupWatcher();
        setAuthError(null);
        if (typeof event.data.sessionId === "string" && event.data.sessionId.trim()) {
          const cleanSessionId = event.data.sessionId.trim();
          sessionIdRef.current = cleanSessionId;
          setSpotifySessionId(cleanSessionId);
          writeStorage(STORAGE_KEY, cleanSessionId);
        }
        if (
          typeof event.data.persistentToken === "string" &&
          event.data.persistentToken.trim()
        ) {
          const cleanToken = event.data.persistentToken.trim();
          persistentTokenRef.current = cleanToken;
          setPersistentToken(cleanToken);
          writeStorage(PERSISTENT_TOKEN_KEY, cleanToken);
        }
        if (event.data.profile) {
          const cached = {
            configured: true,
            connected: true,
            displayName: event.data.profile.displayName,
            product: event.data.profile.product,
            avatarUrl: event.data.profile.avatarUrl,
          };
          writeStorage(AUTH_CACHE_KEY, JSON.stringify(cached));
          setAuthState((prev) => ({ ...prev, ...cached }));
        }
        setIsConnecting(false);
        void fetchStatus();
        setPlayerNotice("Connected to Spotify!");
        setTimeout(() => setPlayerNotice(null), 3500);
      } else if (event.data?.type === "SPOTIFY_AUTH_ERROR") {
        clearPopupWatcher();
        setIsConnecting(false);
        const msg =
          typeof event.data.error === "string" && event.data.error.trim()
            ? event.data.error.trim()
            : "Failed to authorize Spotify.";
        setAuthError(msg);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [clearPopupWatcher, fetchStatus]);

  // Initialize Spotify Web Playback SDK when connected
  useEffect(() => {
    if (!authState.connected) {
      if (playerRef.current) {
        try {
          playerRef.current.disconnect();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }
      return;
    }

    const initPlayer = () => {
      try {
        if (!window.Spotify || playerRef.current) return;

        const player = new window.Spotify.Player({
          name: "Nolan Voice Player",
          getOAuthToken: async (cb) => {
            try {
              const res = await fetch("/api/spotify/token", {
                headers: getSpotifyHeaders(),
              });
              if (res.ok) {
                const data = await res.json();
                cb(data.accessToken);
              }
            } catch (err) {
              console.error("Failed to fetch Spotify token for SDK:", err);
            }
          },
          volume: 0.5,
        });

        player.addListener("ready", ({ device_id }) => {
          deviceIdRef.current = device_id;
          setDeviceId(device_id);
          setIsSdkReady(true);
          fetch("/api/spotify/device", {
            method: "POST",
            headers: getSpotifyHeaders(true),
            body: JSON.stringify({ deviceId: device_id }),
          }).catch(() => {});
        });

        player.addListener("not_ready", () => {
          setIsSdkReady(false);
        });

        player.addListener("initialization_error", ({ message }: { message?: string }) => {
          setIsSdkReady(false);
          console.warn("Spotify SDK init fallback (using in-app embed player):", message);
        });

        player.addListener("authentication_error", ({ message }: { message?: string }) => {
          setIsSdkReady(false);
          console.warn("Spotify SDK auth note:", message);
        });

        player.addListener("account_error", ({ message }: { message?: string }) => {
          setIsSdkReady(false);
          console.warn("Spotify SDK account note (using in-app embed player):", message);
        });

        player.addListener("playback_error", ({ message }: { message?: string }) => {
          console.warn("Spotify SDK playback note:", message);
        });

        player.addListener("autoplay_failed", () => {
          console.warn("Spotify SDK autoplay paused until user gesture.");
        });

        player.addListener("player_state_changed", (state) => {
          try {
            if (!state) return;
            const current = state.track_window?.current_track;
            if (current) {
              setPlayback((prev) => ({
                isPlaying: !state.paused,
                useEmbed: false,
                shuffleState:
                  typeof state.shuffle === "boolean" ? state.shuffle : prev?.shuffleState,
                progressMs: state.position,
                durationMs: state.duration,
                deviceName: "Nolan Voice Player",
                deviceId: deviceIdRef.current || undefined,
                devices: prev?.devices,
                volumePercent: prev?.volumePercent,
                track: {
                  id: current.id,
                  uri: current.uri,
                  name: current.name,
                  artists: current.artists?.map((a: any) => a.name).join(", ") || "",
                  album: current.album?.name || "",
                  albumArtUrl: current.album?.images?.[0]?.url,
                  durationMs: state.duration,
                },
              }));
            }
          } catch {
            // ignore
          }
        });

        player.connect().catch((err) => {
          console.warn("Spotify Web Playback SDK connection note:", err);
        });

        playerRef.current = player;
      } catch (err) {
        console.warn("Spotify Player init error:", err);
      }
    };

    if (window.Spotify) {
      initPlayer();
    } else {
      window.onSpotifyWebPlaybackSDKReady = initPlayer;
      if (!document.getElementById("spotify-player-sdk")) {
        const script = document.createElement("script");
        script.id = "spotify-player-sdk";
        script.src = "https://sdk.scdn.co/spotify-player.js";
        script.async = true;
        script.crossOrigin = "anonymous";
        document.body.appendChild(script);
      }
    }

    return () => {
      if (playerRef.current) {
        try {
          playerRef.current.disconnect();
        } catch {
          // ignore
        }
        playerRef.current = null;
      }
    };
  }, [authState.connected, getSpotifyHeaders]);

  const saveRedirectUri = useCallback(
    async (redirectUri: string): Promise<{ ok: boolean; error?: string }> => {
      const trimmed = redirectUri.trim();
      try {
        const originParam = encodeURIComponent(window.location.origin);
        const res = await fetch(`/api/spotify/config?origin=${originParam}`, {
          method: "POST",
          headers: getSpotifyHeaders(true),
          body: JSON.stringify({ redirectUri: trimmed }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          return { ok: false, error: data.error || "Invalid Redirect URI" };
        }
        writeStorage(REDIRECT_URI_KEY, data.savedRedirectUri || null);
        setAuthState((prev) => ({
          ...prev,
          callbackUrl: data.callbackUrl,
          savedRedirectUri: data.savedRedirectUri,
          defaultCallbackUrl: data.defaultCallbackUrl,
        }));
        return { ok: true };
      } catch {
        return { ok: false, error: "Could not save Redirect URI." };
      }
    },
    [getSpotifyHeaders]
  );

  const connectSpotify = useCallback(async () => {
    setIsConnecting(true);
    setAuthError(null);
    clearPopupWatcher();
    try {
      const originParam = encodeURIComponent(window.location.origin);
      const res = await fetch(`/api/auth/spotify/url?origin=${originParam}`, {
        headers: getSpotifyHeaders(),
      });
      const data = await res.json();
      if (data.callbackUrl) {
        setAuthState((prev) => ({
          ...prev,
          configured: Boolean(data.configured),
          callbackUrl: data.callbackUrl,
          savedRedirectUri: data.savedRedirectUri ?? prev.savedRedirectUri,
        }));
      }
      if (data.url) {
        const popup = window.open(
          data.url,
          "spotify_oauth",
          "width=560,height=720,left=200,top=90"
        );
        if (!popup) {
          const msg =
            "เบราว์เซอร์บล็อกหน้าต่างป๊อปอัพ กรุณาอนุญาตป๊อปอัพสำหรับเว็บไซต์นี้แล้วลองเชื่อมต่ออีกครั้งครับ";
          setAuthError(msg);
          setPlayerNotice(msg);
          setTimeout(() => setPlayerNotice(null), 5000);
          setIsConnecting(false);
          return;
        }
        popupWatcherRef.current = window.setInterval(() => {
          try {
            if (popup.closed) {
              clearPopupWatcher();
              setIsConnecting(false);
              // Re-sync in case localStorage was updated by callback before closing
              const sid = readStorage(STORAGE_KEY);
              const ptok = readStorage(PERSISTENT_TOKEN_KEY);
              if (sid) {
                sessionIdRef.current = sid;
                setSpotifySessionId(sid);
              }
              if (ptok) {
                persistentTokenRef.current = ptok;
                setPersistentToken(ptok);
              }
              void fetchStatus();
            }
          } catch {
            // cross-origin window check may ignore
          }
        }, 450);
      } else {
        const msg =
          data.error ||
          "Spotify application credentials (SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET) are missing.";
        setAuthError(msg);
        setPlayerNotice(msg);
        setTimeout(() => setPlayerNotice(null), 5000);
        setIsConnecting(false);
      }
    } catch (err) {
      console.error("Connect Spotify error:", err);
      setAuthError("Unable to reach Spotify authentication server.");
      setIsConnecting(false);
    }
  }, [clearPopupWatcher, fetchStatus, getSpotifyHeaders]);

  const disconnectSpotify = useCallback(async () => {
    try {
      if (playerRef.current) {
        playerRef.current.disconnect();
        playerRef.current = null;
      }
      await fetch("/api/auth/spotify/logout", {
        method: "POST",
        headers: getSpotifyHeaders(),
      });
      sessionIdRef.current = null;
      persistentTokenRef.current = null;
      deviceIdRef.current = null;
      setSpotifySessionId(null);
      setPersistentToken(null);
      writeStorage(STORAGE_KEY, null);
      writeStorage(PERSISTENT_TOKEN_KEY, null);
      writeStorage(AUTH_CACHE_KEY, null);
      setIsSdkReady(false);
      setAuthState((prev) => ({
        ...prev,
        connected: false,
        displayName: undefined,
        product: undefined,
        avatarUrl: undefined,
      }));
      setPlayback(null);
      setPlayerNotice("Disconnected from Spotify.");
      setTimeout(() => setPlayerNotice(null), 3000);
    } catch (err) {
      console.error("Disconnect Spotify error:", err);
    }
  }, [getSpotifyHeaders]);

  const togglePlayPause = useCallback(async () => {
    if (!playback || isTogglingRef.current) return;
    isTogglingRef.current = true;
    activatePlayerAudio();

    const wasPlaying = playback.isPlaying;
    const targetPlaying = !wasPlaying;
    const action = wasPlaying ? "pause" : "resume";

    // Optimistic UI update so pause/play responds immediately without flickering
    setPlayback((prev) => (prev ? { ...prev, isPlaying: targetPlaying } : null));

    try {
      if (!playback.useEmbed && isSdkReady && playerRef.current) {
        try {
          await playerRef.current.togglePlay();
          return;
        } catch {
          // Fall through to REST control endpoint
        }
      }

      const res = await fetch("/api/spotify/control", {
        method: "POST",
        headers: getSpotifyHeaders(true),
        body: JSON.stringify({
          action,
          ...(deviceIdRef.current ? { deviceId: deviceIdRef.current } : {}),
        }),
      });
      const data = await res.json();
      if (data.playback) {
        setPlayback({ ...data.playback, isPlaying: targetPlaying });
      }
    } catch {
      // keep optimistic state or let SDK state listener reconcile
    } finally {
      isTogglingRef.current = false;
    }
  }, [activatePlayerAudio, getSpotifyHeaders, isSdkReady, playback]);

  const playTrack = useCallback(
    async (opts: { uri?: string; contextUri?: string; query?: string }) => {
      activatePlayerAudio();
      try {
        const res = await fetch("/api/spotify/control", {
          method: "POST",
          headers: getSpotifyHeaders(true),
          body: JSON.stringify({
            action: "play",
            ...opts,
            ...(deviceIdRef.current ? { deviceId: deviceIdRef.current } : {}),
          }),
        });
        const data = await res.json();
        if (data.playback) {
          setPlayback(data.playback);
        }
        if (data.message && !data.success) {
          setPlayerNotice(data.message);
          setTimeout(() => setPlayerNotice(null), 4500);
        }
        return data;
      } catch {
        return { success: false };
      }
    },
    [activatePlayerAudio, getSpotifyHeaders]
  );

  const seekTrack = useCallback(
    async (positionMs: number) => {
      if (!playback || playback.useEmbed) return;
      activatePlayerAudio();
      const clamped = Math.max(0, Math.min(playback.durationMs || 0, Math.round(positionMs)));
      setPlayback((prev) => (prev ? { ...prev, progressMs: clamped } : null));
      try {
        if (isSdkReady && playerRef.current?.seek) {
          try {
            await playerRef.current.seek(clamped);
            return;
          } catch {
            // fallback to Spotify REST API
          }
        }
        await fetch("/api/spotify/control", {
          method: "POST",
          headers: getSpotifyHeaders(true),
          body: JSON.stringify({
            action: "seek",
            positionMs: clamped,
            ...(deviceIdRef.current ? { deviceId: deviceIdRef.current } : {}),
          }),
        });
      } catch {
        // ignore
      }
    },
    [activatePlayerAudio, getSpotifyHeaders, isSdkReady, playback]
  );

  const nextTrack = useCallback(async () => {
    activatePlayerAudio();
    if (playback?.useEmbed && lastSearchTracksRef.current.length > 0 && playback.track?.id) {
      const list = lastSearchTracksRef.current;
      const idx = list.findIndex((t) => t.id === playback.track?.id);
      const nextIdx = playback.shuffleState
        ? Math.floor(Math.random() * list.length)
        : idx >= 0
          ? (idx + 1) % list.length
          : 0;
      await playTrack({ uri: list[nextIdx].uri });
      return;
    }
    try {
      const res = await fetch("/api/spotify/control", {
        method: "POST",
        headers: getSpotifyHeaders(true),
        body: JSON.stringify({
          action: "next",
          ...(deviceIdRef.current ? { deviceId: deviceIdRef.current } : {}),
        }),
      });
      const data = await res.json();
      if (data.playback) {
        setPlayback(data.playback);
      }
    } catch {
      // ignore
    }
  }, [activatePlayerAudio, getSpotifyHeaders, playTrack, playback]);

  const previousTrack = useCallback(async () => {
    activatePlayerAudio();
    if (playback?.useEmbed && lastSearchTracksRef.current.length > 0 && playback.track?.id) {
      const list = lastSearchTracksRef.current;
      const idx = list.findIndex((t) => t.id === playback.track?.id);
      const prevIdx = idx >= 0 ? (idx - 1 + list.length) % list.length : 0;
      await playTrack({ uri: list[prevIdx].uri });
      return;
    }
    try {
      const res = await fetch("/api/spotify/control", {
        method: "POST",
        headers: getSpotifyHeaders(true),
        body: JSON.stringify({
          action: "previous",
          ...(deviceIdRef.current ? { deviceId: deviceIdRef.current } : {}),
        }),
      });
      const data = await res.json();
      if (data.playback) {
        setPlayback(data.playback);
      }
    } catch {
      // ignore
    }
  }, [activatePlayerAudio, getSpotifyHeaders, playTrack, playback]);

  const transferDevice = useCallback(
    async (targetDeviceId: string) => {
      if (!targetDeviceId) return;
      activatePlayerAudio();
      try {
        const res = await fetch("/api/spotify/control", {
          method: "POST",
          headers: getSpotifyHeaders(true),
          body: JSON.stringify({ action: "transfer", deviceId: targetDeviceId }),
        });
        const data = await res.json();
        if (data.playback) {
          setPlayback(data.playback);
        }
        if (data.message) {
          setPlayerNotice(data.message);
          setTimeout(() => setPlayerNotice(null), 3500);
        }
      } catch {
        // ignore
      }
    },
    [activatePlayerAudio, getSpotifyHeaders]
  );

  const searchTracks = useCallback(
    async (query: string) => {
      if (!query.trim()) {
        setSearchError(null);
        return [];
      }
      setSearchError(null);
      try {
        const res = await fetch(
          `/api/spotify/search?q=${encodeURIComponent(query.trim())}`,
          { headers: getSpotifyHeaders() }
        );
        const data = await res.json();
        if (!res.ok || data.success === false) {
          setSearchError(data.error || "Unable to search Spotify right now.");
          return [];
        }
        const tracks = Array.isArray(data.tracks) ? data.tracks : [];
        lastSearchTracksRef.current = tracks;
        return tracks;
      } catch {
        setSearchError("Unable to reach Spotify search service.");
        return [];
      }
    },
    [getSpotifyHeaders]
  );

  const setVolume = useCallback(
    async (volumePercent: number) => {
      activatePlayerAudio();
      const clamped = Math.max(0, Math.min(100, Math.round(volumePercent)));
      setPlayback((prev) => (prev ? { ...prev, volumePercent: clamped } : prev));
      try {
        await fetch("/api/spotify/control", {
          method: "POST",
          headers: getSpotifyHeaders(true),
          body: JSON.stringify({
            action: "volume",
            volumePercent: clamped,
            ...(deviceIdRef.current ? { deviceId: deviceIdRef.current } : {}),
          }),
        });
      } catch {
        // ignore
      }
    },
    [activatePlayerAudio, getSpotifyHeaders]
  );

  const toggleShuffle = useCallback(async () => {
    activatePlayerAudio();
    const nextShuffle = !(playback?.shuffleState ?? false);
    try {
      const res = await fetch("/api/spotify/control", {
        method: "POST",
        headers: getSpotifyHeaders(true),
        body: JSON.stringify({
          action: "shuffle",
          shuffleState: nextShuffle,
          ...(deviceIdRef.current ? { deviceId: deviceIdRef.current } : {}),
        }),
      });
      const data = await res.json();
      if (data.success) {
        const confirmedState =
          typeof data.shuffleState === "boolean" ? data.shuffleState : nextShuffle;
        if (data.playback) {
          setPlayback({ ...data.playback, shuffleState: confirmedState });
        } else {
          setPlayback((prev) =>
            prev
              ? { ...prev, shuffleState: confirmedState }
              : {
                  isPlaying: false,
                  progressMs: 0,
                  durationMs: 0,
                  shuffleState: confirmedState,
                }
          );
        }
        setPlayerNotice(
          data.message ||
            (confirmedState ? "Shuffle mode enabled." : "Shuffle mode disabled.")
        );
      } else {
        setPlayerNotice(data.message || "Unable to change shuffle mode.");
      }
      setTimeout(() => setPlayerNotice(null), 4000);
    } catch {
      setPlayerNotice("Unable to reach Spotify Player API.");
      setTimeout(() => setPlayerNotice(null), 4000);
    }
  }, [activatePlayerAudio, getSpotifyHeaders, playback]);

  const handleSpotifyStateFromWs = useCallback(
    (newPlayback?: SpotifyPlaybackState | null, notice?: string, _premiumRequired?: boolean) => {
      if (newPlayback) {
        setPlayback(newPlayback);
      }
      if (notice) {
        setPlayerNotice(notice);
        setTimeout(() => setPlayerNotice(null), 5000);
      }
    },
    []
  );

  const dismissNowPlaying = useCallback(() => {
    setPlayback(null);
  }, []);

  const stopAndClosePlayback = useCallback(async () => {
    const wasPlaying = Boolean(playback?.isPlaying);
    const wasEmbed = Boolean(playback?.useEmbed);
    setPlayback(null);
    if (wasPlaying && !wasEmbed) {
      try {
        await fetch("/api/spotify/control", {
          method: "POST",
          headers: getSpotifyHeaders(true),
          body: JSON.stringify({
            action: "pause",
            ...(deviceIdRef.current ? { deviceId: deviceIdRef.current } : {}),
          }),
        });
      } catch {
        // ignore
      }
    }
  }, [getSpotifyHeaders, playback?.isPlaying, playback?.useEmbed]);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const clearSearchError = useCallback(() => {
    setSearchError(null);
  }, []);

  return {
    authState,
    playback,
    playerNotice,
    authError,
    searchError,
    isSdkReady,
    isConnecting,
    deviceId,
    spotifySessionId,
    persistentToken,
    connectSpotify,
    disconnectSpotify,
    saveRedirectUri,
    togglePlayPause,
    nextTrack,
    previousTrack,
    toggleShuffle,
    transferDevice,
    searchTracks,
    playTrack,
    seekTrack,
    setVolume,
    handleSpotifyStateFromWs,
    dismissNowPlaying,
    stopAndClosePlayback,
    clearAuthError,
    clearSearchError,
    refreshStatus: fetchStatus,
  };
}
