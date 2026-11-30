import crypto from "crypto";
import fs from "fs";
import path from "path";

export interface SpotifySession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  profile?: {
    id: string;
    displayName: string;
    product: string;
    email?: string;
    avatarUrl?: string;
  };
  deviceId?: string;
  desiredShuffleState?: boolean;
}

export interface SpotifyDeviceInfo {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
}

export interface SpotifyPlaybackState {
  isPlaying: boolean;
  shuffleState?: boolean;
  useEmbed?: boolean;
  embedUrl?: string;
  track?: {
    id: string;
    uri?: string;
    name: string;
    artists: string;
    album: string;
    albumArtUrl?: string;
    externalUrl?: string;
    durationMs: number;
  };
  progressMs: number;
  durationMs: number;
  deviceName?: string;
  deviceId?: string;
  volumePercent?: number;
  devices?: SpotifyDeviceInfo[];
}

// Persistent session & config store on disk so logins and saved links survive server restarts and browser re-entries
const SESSIONS_DIR = path.resolve(process.cwd(), ".data");
const SESSIONS_FILE = path.join(SESSIONS_DIR, "spotify-sessions.json");
const CONFIG_FILE = path.join(SESSIONS_DIR, "spotify-config.json");
const KEY_FILE = path.join(SESSIONS_DIR, "session-key.bin");

// Ensure .data directory exists immediately
try {
  if (!fs.existsSync(SESSIONS_DIR)) {
    fs.mkdirSync(SESSIONS_DIR, { recursive: true });
  }
} catch (e) {
  console.warn("Could not create .data directory:", e);
}

const sessions = new Map<string, SpotifySession>();
let lastActiveSessionId: string | undefined = undefined;
let savedRedirectUri: string | undefined = undefined;
let savedClientId: string | undefined = undefined;
let savedClientSecret: string | undefined = undefined;

function getSealingKey(): Buffer {
  try {
    if (fs.existsSync(KEY_FILE)) {
      const existing = fs.readFileSync(KEY_FILE);
      if (existing.length === 32) return existing;
    }
  } catch {
    // ignore
  }
  const key = crypto.randomBytes(32);
  try {
    fs.writeFileSync(KEY_FILE, key);
  } catch {
    // fallback to hash
  }
  return key;
}

export function sealPersistentSession(session: SpotifySession): string {
  const key = getSealingKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const payload = JSON.stringify(session);
  const encrypted = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

export function unsealPersistentSession(token?: string): SpotifySession | null {
  if (!token || typeof token !== "string") return null;
  try {
    const buf = Buffer.from(token.trim(), "base64url");
    if (buf.length < 29) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ciphertext = buf.subarray(28);
    const key = getSealingKey();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(decrypted) as SpotifySession;
    if (parsed && typeof parsed === "object" && parsed.accessToken) {
      return parsed;
    }
  } catch {
    // invalid or mismatched key
  }
  return null;
}

function loadConfigFromDisk() {
  try {
    if (fs.existsSync(CONFIG_FILE)) {
      const raw = fs.readFileSync(CONFIG_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        if (typeof parsed.savedRedirectUri === "string" && parsed.savedRedirectUri.trim()) {
          savedRedirectUri = parsed.savedRedirectUri.trim();
        }
        if (typeof parsed.clientId === "string" && parsed.clientId.trim()) {
          savedClientId = parsed.clientId.trim();
        }
        if (typeof parsed.clientSecret === "string" && parsed.clientSecret.trim()) {
          savedClientSecret = parsed.clientSecret.trim();
        }
      }
    }
    // Lock in canonical default URI if not yet configured
    if (!savedRedirectUri) {
      const canonicalBase = (
        process.env.APP_URL ||
        "https://ais-dev-7sccgapuowomjr4oroagdm-445326206031.asia-east1.run.app"
      ).replace(/\/$/, "");
      savedRedirectUri = `${canonicalBase}/api/auth/spotify/callback`;
      saveConfigToDisk();
    }
  } catch (err) {
    console.warn("Could not load spotify config from disk:", err);
  }
}

function saveConfigToDisk() {
  try {
    if (!fs.existsSync(SESSIONS_DIR)) {
      fs.mkdirSync(SESSIONS_DIR, { recursive: true });
    }
    fs.writeFileSync(
      CONFIG_FILE,
      JSON.stringify(
        {
          savedRedirectUri: savedRedirectUri || null,
          clientId: savedClientId || null,
          clientSecret: savedClientSecret || null,
          updatedAt: new Date().toISOString(),
        },
        null,
        2
      ),
      "utf-8"
    );
  } catch (err) {
    console.warn("Could not save spotify config to disk:", err);
  }
}

function loadSessionsFromDisk() {
  try {
    if (fs.existsSync(SESSIONS_FILE)) {
      const raw = fs.readFileSync(SESSIONS_FILE, "utf-8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        if (typeof parsed.lastActiveSessionId === "string" && parsed.lastActiveSessionId.trim()) {
          lastActiveSessionId = parsed.lastActiveSessionId.trim();
        }
        if (parsed.sessions && typeof parsed.sessions === "object") {
          for (const [id, s] of Object.entries(parsed.sessions)) {
            if (s && typeof s === "object" && (s as SpotifySession).accessToken) {
              sessions.set(id, s as SpotifySession);
            }
          }
        }
      }
    }
  } catch (err) {
    console.warn("Could not load spotify sessions from disk:", err);
  }
}

function saveSessionsToDisk() {
  try {
    if (!fs.existsSync(SESSIONS_DIR)) {
      fs.mkdirSync(SESSIONS_DIR, { recursive: true });
    }
    const data = {
      lastActiveSessionId,
      sessions: Object.fromEntries(sessions.entries()),
      savedAt: new Date().toISOString(),
    };
    fs.writeFileSync(SESSIONS_FILE, JSON.stringify(data, null, 2), "utf-8");
  } catch (err) {
    console.warn("Could not save spotify sessions to disk:", err);
  }
}

// Immediately restore config & sessions on startup
loadConfigFromDisk();
loadSessionsFromDisk();

export function getSavedRedirectUri(): string | undefined {
  return savedRedirectUri || process.env.SPOTIFY_REDIRECT_URI?.trim() || undefined;
}

export function setSavedRedirectUri(uri?: string | null): string | undefined {
  const cleaned = typeof uri === "string" ? uri.trim() : "";
  if (!cleaned) {
    savedRedirectUri = undefined;
    saveConfigToDisk();
    return undefined;
  }
  const parsed = new URL(cleaned);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Redirect URI must start with http:// or https://");
  }
  savedRedirectUri = parsed.toString();
  saveConfigToDisk();
  return savedRedirectUri;
}

export function restoreSpotifySession(
  preferredSessionId?: string,
  persistentToken?: string
): { sessionId: string; session: SpotifySession } | null {
  const restored = unsealPersistentSession(persistentToken);
  if (!restored) return null;
  const sid = preferredSessionId?.trim() || crypto.randomUUID();
  if (!sessions.has(sid)) {
    sessions.set(sid, restored);
    lastActiveSessionId = sid;
    saveSessionsToDisk();
  }
  return { sessionId: sid, session: sessions.get(sid)! };
}

const pendingStates = new Map<
  string,
  { createdAt: number; origin?: string; redirectUri: string }
>();

// Cleanup stale pending states every 15 minutes
setInterval(() => {
  const now = Date.now();
  for (const [state, meta] of pendingStates.entries()) {
    if (now - meta.createdAt > 15 * 60 * 1000) {
      pendingStates.delete(state);
    }
  }
}, 15 * 60 * 1000);

export function getEffectiveClientId(): string | undefined {
  return process.env.SPOTIFY_CLIENT_ID?.trim() || savedClientId || undefined;
}

export function getEffectiveClientSecret(): string | undefined {
  return process.env.SPOTIFY_CLIENT_SECRET?.trim() || savedClientSecret || undefined;
}

export function setSpotifyClientCredentials(clientId?: string | null, clientSecret?: string | null) {
  savedClientId = typeof clientId === "string" && clientId.trim() ? clientId.trim() : undefined;
  savedClientSecret = typeof clientSecret === "string" && clientSecret.trim() ? clientSecret.trim() : undefined;
  saveConfigToDisk();
}

export function isSpotifyConfigured(): boolean {
  return Boolean(getEffectiveClientId() && getEffectiveClientSecret());
}

export function getSpotifyCallbackUrl(
  requestOrigin?: string,
  overrideRedirectUri?: string
): string {
  const override = overrideRedirectUri?.trim();
  if (override) return override;
  const saved = getSavedRedirectUri();
  if (saved) return saved;
  const canonicalBase = (
    process.env.APP_URL ||
    requestOrigin?.trim().replace(/\/$/, "") ||
    "https://ais-dev-7sccgapuowomjr4oroagdm-445326206031.asia-east1.run.app"
  ).replace(/\/$/, "");
  return `${canonicalBase}/api/auth/spotify/callback`;
}

export function getSpotifyAuthUrl(
  requestOrigin?: string,
  overrideRedirectUri?: string
): {
  configured: boolean;
  url?: string;
  callbackUrl: string;
  savedRedirectUri?: string;
  error?: string;
} {
  const callbackUrl = getSpotifyCallbackUrl(requestOrigin, overrideRedirectUri);
  if (!isSpotifyConfigured()) {
    return {
      configured: false,
      callbackUrl,
      savedRedirectUri: getSavedRedirectUri(),
      error:
        "Spotify credentials are not configured. Please add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in AI Studio Secrets.",
    };
  }

  const clientId = getEffectiveClientId()!;
  const state = crypto.randomBytes(16).toString("hex");
  pendingStates.set(state, {
    createdAt: Date.now(),
    origin: requestOrigin,
    redirectUri: callbackUrl,
  });

  const scopes = [
    "streaming",
    "user-read-email",
    "user-read-private",
    "user-modify-playback-state",
    "user-read-playback-state",
    "user-read-currently-playing",
  ].join(" ");

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: "code",
    redirect_uri: callbackUrl,
    scope: scopes,
    state,
  });

  return {
    configured: true,
    url: `https://accounts.spotify.com/authorize?${params.toString()}`,
    callbackUrl,
    savedRedirectUri: getSavedRedirectUri(),
  };
}

export async function exchangeSpotifyCode(
  code: string,
  state: string,
  requestOrigin?: string
): Promise<{ sessionId: string; session: SpotifySession; persistentToken: string }> {
  if (!state || !pendingStates.has(state)) {
    throw new Error("Invalid or expired Spotify authorization state.");
  }
  const stateMeta = pendingStates.get(state);
  pendingStates.delete(state);
  if (!stateMeta || Date.now() - stateMeta.createdAt > 15 * 60 * 1000) {
    throw new Error("Spotify authorization request expired. Please try again.");
  }

  const clientId = getEffectiveClientId();
  const clientSecret = getEffectiveClientSecret();
  if (!clientId || !clientSecret) {
    throw new Error("Spotify client credentials are not configured.");
  }

  const callbackUrl = stateMeta.redirectUri || getSpotifyCallbackUrl(requestOrigin);
  const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");

  const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${basicAuth}`,
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: callbackUrl,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Failed to exchange code with Spotify: ${errText}`);
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
    token_type: string;
  };

  let profile: SpotifySession["profile"] = undefined;
  try {
    const profileRes = await fetch("https://api.spotify.com/v1/me", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (profileRes.ok) {
      const p = (await profileRes.json()) as {
        id?: string;
        display_name?: string;
        product?: string;
        email?: string;
        images?: Array<{ url?: string }>;
      };
      profile = {
        id: p.id || "",
        displayName: p.display_name || p.id || "Spotify User",
        product: p.product || "free",
        email: p.email,
        avatarUrl: p.images?.[0]?.url,
      };
    }
  } catch (err) {
    console.error("Failed to fetch Spotify profile:", err);
  }

  const sessionId = crypto.randomUUID();
  const session: SpotifySession = {
    accessToken: tokenData.access_token,
    refreshToken: tokenData.refresh_token || "",
    expiresAt: Date.now() + tokenData.expires_in * 1000 - 60000,
    profile,
  };

  lastActiveSessionId = sessionId;
  sessions.set(sessionId, session);
  saveSessionsToDisk();
  const persistentToken = sealPersistentSession(session);
  return { sessionId, session, persistentToken };
}

export function getLastActiveSessionId(): string | undefined {
  if (lastActiveSessionId && sessions.has(lastActiveSessionId)) {
    return lastActiveSessionId;
  }
  if (sessions.size > 0) {
    return Array.from(sessions.keys())[0];
  }
  return undefined;
}

export async function getValidAccessToken(sessionId?: string): Promise<string | null> {
  const targetId =
    sessionId ||
    lastActiveSessionId ||
    (sessions.size > 0 ? Array.from(sessions.keys())[0] : undefined);
  if (!targetId) return null;
  const session = sessions.get(targetId);
  if (!session) return null;

  if (Date.now() > session.expiresAt && session.refreshToken) {
    const clientId = getEffectiveClientId();
    const clientSecret = getEffectiveClientSecret();
    if (!clientId || !clientSecret) return null;

    try {
      const basicAuth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
      const refreshRes = await fetch("https://accounts.spotify.com/api/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization: `Basic ${basicAuth}`,
        },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: session.refreshToken,
        }),
      });

      if (refreshRes.ok) {
        const data = (await refreshRes.json()) as {
          access_token: string;
          expires_in: number;
          refresh_token?: string;
        };
        session.accessToken = data.access_token;
        session.expiresAt = Date.now() + data.expires_in * 1000 - 60000;
        if (data.refresh_token) {
          session.refreshToken = data.refresh_token;
        }
        saveSessionsToDisk();
      }
    } catch (err) {
      console.error("Failed to refresh Spotify token:", err);
    }
  }

  return session.accessToken;
}

export function registerSpotifyDevice(sessionId: string, deviceId: string) {
  const session = getSpotifySession(sessionId);
  if (session) {
    session.deviceId = deviceId;
    saveSessionsToDisk();
  }
  if (lastActiveSessionId && sessions.has(lastActiveSessionId)) {
    const last = sessions.get(lastActiveSessionId)!;
    if (last !== session) {
      last.deviceId = deviceId;
      saveSessionsToDisk();
    }
  }
}

export function getSpotifySession(sessionId?: string): SpotifySession | null {
  if (sessionId && sessions.has(sessionId)) {
    return sessions.get(sessionId)!;
  }
  if (lastActiveSessionId && sessions.has(lastActiveSessionId)) {
    return sessions.get(lastActiveSessionId)!;
  }
  if (sessions.size > 0) {
    const first = Array.from(sessions.values())[0];
    return first || null;
  }
  return null;
}

export function deleteSpotifySession(sessionId: string) {
  sessions.delete(sessionId);
  if (lastActiveSessionId === sessionId) {
    lastActiveSessionId = sessions.size > 0 ? Array.from(sessions.keys())[0] : undefined;
  }
  saveSessionsToDisk();
}

export async function getAvailableDevices(token: string): Promise<SpotifyDeviceInfo[]> {
  try {
    const res = await fetch("https://api.spotify.com/v1/me/player/devices", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      devices?: Array<{ id?: string; name?: string; type?: string; is_active?: boolean }>;
    };
    return (data.devices || [])
      .filter((d) => Boolean(d.id))
      .map((d) => ({
        id: String(d.id),
        name: d.name || "Spotify Device",
        type: d.type || "Computer",
        isActive: Boolean(d.is_active),
      }));
  } catch {
    return [];
  }
}

export async function getCurrentPlayback(token: string): Promise<SpotifyPlaybackState | null> {
  try {
    const [playerRes, devices] = await Promise.all([
      fetch("https://api.spotify.com/v1/me/player", {
        headers: { Authorization: `Bearer ${token}` },
      }),
      getAvailableDevices(token),
    ]);

    if (playerRes.status === 204 || !playerRes.ok) {
      return null;
    }

    const data = (await playerRes.json()) as {
      is_playing?: boolean;
      shuffle_state?: boolean;
      progress_ms?: number;
      device?: { id?: string; name?: string; volume_percent?: number };
      item?: {
        id?: string;
        name?: string;
        duration_ms?: number;
        artists?: Array<{ name?: string }>;
        album?: { name?: string; images?: Array<{ url?: string }> };
        external_urls?: { spotify?: string };
      };
    };

    const item = data.item;
    if (!item || !item.id || !item.name) return null;

    return {
      isPlaying: Boolean(data.is_playing),
      shuffleState: Boolean(data.shuffle_state),
      progressMs: data.progress_ms || 0,
      durationMs: item.duration_ms || 0,
      deviceName: data.device?.name,
      deviceId: data.device?.id,
      volumePercent: data.device?.volume_percent,
      devices,
      track: {
        id: item.id,
        name: item.name,
        artists: (item.artists || []).map((a) => a.name || "").filter(Boolean).join(", "),
        album: item.album?.name || "",
        albumArtUrl: item.album?.images?.[0]?.url,
        externalUrl: item.external_urls?.spotify,
        durationMs: item.duration_ms || 0,
      },
    };
  } catch {
    return null;
  }
}

async function resolveTargetDeviceId(
  token: string,
  session: SpotifySession | null,
  explicitDeviceId?: string
): Promise<{ deviceId?: string; devices: SpotifyDeviceInfo[] }> {
  const devices = await getAvailableDevices(token);
  if (explicitDeviceId) {
    return { deviceId: explicitDeviceId, devices };
  }
  // Prefer an already-active Spotify Connect device, otherwise fall back to browser Web SDK player
  const activeDevice = devices.find((d) => d.isActive);
  if (activeDevice) {
    return { deviceId: activeDevice.id, devices };
  }
  if (session?.deviceId) {
    return { deviceId: session.deviceId, devices };
  }
  return { deviceId: devices[0]?.id, devices };
}

function normalizeMatchText(input: string): string {
  return input
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function splitTrackAndArtistHint(rawQuery: string, explicitTrack?: string, explicitArtist?: string): {
  trackHint: string;
  artistHint: string;
  cleanQuery: string;
} {
  let trackHint = (explicitTrack || "").trim();
  let artistHint = (explicitArtist || "").trim();

  let cleaned = (rawQuery || "")
    .replace(/\b(on spotify|in spotify|play|song|music|track)\b/gi, " ")
    .replace(/(ใน\s*spotify|ในสปอติฟาย|เปิดเพลง|เล่นเพลง|ฟังเพลง|ให้ฟัง|ให้หน่อย|หน่อยครับ|หน่อย|นะครับ|ครับ)/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!trackHint && !artistHint && cleaned) {
    // Parse patterns like "<track> ของ <artist>" or "<track> by <artist>" or "<track> - <artist>"
    const byMatch = cleaned.match(/^(.+?)\s+(?:by|ของ|ศิลปิน)\s+(.+)$/i);
    const dashMatch = !byMatch ? cleaned.match(/^(.+?)\s+-\s+(.+)$/) : null;
    if (byMatch) {
      trackHint = byMatch[1].trim();
      artistHint = byMatch[2].trim();
    } else if (dashMatch) {
      trackHint = dashMatch[1].trim();
      artistHint = dashMatch[2].trim();
    }
  }

  const combined =
    trackHint && artistHint
      ? `${trackHint} ${artistHint}`
      : trackHint || artistHint || cleaned || rawQuery.trim();

  return {
    trackHint,
    artistHint,
    cleanQuery: combined.replace(/\s+/g, " ").trim(),
  };
}

function scoreSpotifyTrackCandidate(
  item: any,
  trackHint: string,
  artistHint: string,
  cleanQuery: string
): number {
  const rawTitle = String(item?.name || "");
  const rawAlbum = String(item?.album?.name || "");
  const rawArtists: string[] = Array.isArray(item?.artists)
    ? item.artists.map((a: any) => String(a?.name || "")).filter(Boolean)
    : [];

  const titleNorm = normalizeMatchText(rawTitle);
  const titleFullLower = rawTitle.toLowerCase();
  const albumLower = rawAlbum.toLowerCase();
  const artistNorms = rawArtists.map(normalizeMatchText);
  const combinedArtistsNorm = artistNorms.join(" ");

  const targetTrackNorm = normalizeMatchText(trackHint || cleanQuery);
  const targetArtistNorm = normalizeMatchText(artistHint);
  const queryLower = `${cleanQuery} ${trackHint} ${artistHint}`.toLowerCase();

  let score = 0;

  // 1. Track title similarity
  if (trackHint && targetTrackNorm) {
    if (titleNorm === targetTrackNorm || titleFullLower.trim() === trackHint.toLowerCase().trim()) {
      score += 130;
    } else if (titleNorm.startsWith(targetTrackNorm) || targetTrackNorm.startsWith(titleNorm)) {
      score += 80;
    } else if (titleNorm.includes(targetTrackNorm)) {
      score += 65;
    } else {
      const targetWords = targetTrackNorm.split(" ").filter(Boolean);
      const matchedWords = targetWords.filter((w) => titleNorm.includes(w));
      if (targetWords.length > 0) {
        score += Math.round((matchedWords.length / targetWords.length) * 55);
      }
    }
  } else if (targetTrackNorm) {
    if (titleNorm === targetTrackNorm) {
      score += 95;
    } else if (titleNorm.includes(targetTrackNorm) || targetTrackNorm.includes(titleNorm)) {
      score += 55;
    } else {
      const qWords = targetTrackNorm.split(" ").filter(Boolean);
      const matchedInTitle = qWords.filter((w) => titleNorm.includes(w)).length;
      const matchedInArtist = qWords.filter((w) => combinedArtistsNorm.includes(w)).length;
      if (qWords.length > 0) {
        score += Math.round(((matchedInTitle + matchedInArtist) / qWords.length) * 50);
      }
    }
  }

  // 2. Artist matching (highest weight when user explicitly named an artist)
  if (targetArtistNorm) {
    const exactArtist = artistNorms.some((a) => a === targetArtistNorm);
    const partialArtist = artistNorms.some(
      (a) => a.includes(targetArtistNorm) || targetArtistNorm.includes(a)
    );
    if (exactArtist) {
      score += 140;
    } else if (partialArtist) {
      score += 95;
    } else {
      const artistWords = targetArtistNorm.split(" ").filter(Boolean);
      const matchedArtistWords = artistWords.filter((w) => combinedArtistsNorm.includes(w));
      if (artistWords.length > 0 && matchedArtistWords.length > 0) {
        score += Math.round((matchedArtistWords.length / artistWords.length) * 65);
      } else {
        // Strong penalty if an artist was specifically requested and none of the track's artists match
        score -= 80;
      }
    }
  }

  // 3. Penalize covers, karaoke, slowed, remix, tribute unless user asked for them
  const derivativeFlags = [
    "karaoke",
    "instrumental",
    "tribute",
    "cover",
    "made famous by",
    "originally performed",
    "ringtone",
    "8d audio",
    "slowed",
    "reverb",
    "sped up",
    "nightcore",
    "lullaby",
    "piano version",
    "lo-fi version",
    "music box",
  ];
  for (const flag of derivativeFlags) {
    if (!queryLower.includes(flag) && (titleFullLower.includes(flag) || albumLower.includes(flag))) {
      score -= 85;
    }
  }

  const softFlags = ["remix", "live", "acoustic", "demo", "edit"];
  for (const flag of softFlags) {
    if (!queryLower.includes(flag) && titleFullLower.includes(flag)) {
      score -= 25;
    }
  }

  // 4. Prefer official popular release when scores are close
  const popularity = typeof item?.popularity === "number" ? item.popularity : 0;
  score += popularity * 0.35;

  return score;
}

async function searchSpotifyTrackCandidates(
  token: string,
  searchQ: string,
  limit = 10
): Promise<Array<any>> {
  try {
    const res = await fetch(
      `https://api.spotify.com/v1/search?q=${encodeURIComponent(
        searchQ
      )}&type=track&market=from_token&limit=${limit}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { tracks?: { items?: Array<any> } };
    return data.tracks?.items || [];
  } catch {
    return [];
  }
}

async function findBestSpotifyMatch(
  token: string,
  params: { query?: string; track?: string; artist?: string }
): Promise<{ topTrack: any | null }> {
  const rawQuery = params.query || "";
  const { trackHint, artistHint, cleanQuery } = splitTrackAndArtistHint(
    rawQuery,
    params.track,
    params.artist
  );

  const queriesToRun: string[] = [];
  if (trackHint && artistHint) {
    queriesToRun.push(`track:${trackHint} artist:${artistHint}`);
    queriesToRun.push(`${trackHint} ${artistHint}`);
  } else {
    if (cleanQuery) queriesToRun.push(cleanQuery);
    if (rawQuery.trim() && rawQuery.trim() !== cleanQuery) {
      queriesToRun.push(rawQuery.trim());
    }
  }

  const candidateBatches = await Promise.all(
    queriesToRun.map((q) => searchSpotifyTrackCandidates(token, q, 10))
  );

  const deduped = new Map<string, any>();
  for (const batch of candidateBatches) {
    for (const item of batch) {
      if (item?.id && item?.uri && !deduped.has(item.id)) {
        deduped.set(item.id, item);
      }
    }
  }

  const candidates = Array.from(deduped.values());
  let topTrack: any | null = null;
  if (candidates.length > 0) {
    candidates.sort(
      (a, b) =>
        scoreSpotifyTrackCandidate(b, trackHint, artistHint, cleanQuery) -
        scoreSpotifyTrackCandidate(a, trackHint, artistHint, cleanQuery)
    );
    topTrack = candidates[0];
  }

  return { topTrack };
}

async function fetchSpotifyTrackByUri(
  token: string,
  uri: string
): Promise<any | null> {
  const match = uri.match(/^spotify:track:([A-Za-z0-9]+)$/);
  if (!match) return null;
  try {
    const res = await fetch(`https://api.spotify.com/v1/tracks/${match[1]}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function buildEmbedUrlFromUriOrId(uriOrId?: string): string | undefined {
  if (!uriOrId) return undefined;
  const trackMatch = uriOrId.match(/^spotify:track:([A-Za-z0-9]+)$/);
  if (trackMatch) {
    return `https://open.spotify.com/embed/track/${trackMatch[1]}?utm_source=generator&theme=0`;
  }
  const albumMatch = uriOrId.match(/^spotify:album:([A-Za-z0-9]+)$/);
  if (albumMatch) {
    return `https://open.spotify.com/embed/album/${albumMatch[1]}?utm_source=generator&theme=0`;
  }
  if (/^[A-Za-z0-9]+$/.test(uriOrId)) {
    return `https://open.spotify.com/embed/track/${uriOrId}?utm_source=generator&theme=0`;
  }
  return undefined;
}

function mapTrackItemToPlaybackTrack(item: any) {
  return {
    id: String(item.id || ""),
    uri: typeof item.uri === "string" ? item.uri : item.id ? `spotify:track:${item.id}` : undefined,
    name: String(item.name || "Unknown Track"),
    artists: (item.artists || [])
      .map((a: { name?: string }) => a.name || "")
      .filter(Boolean)
      .join(", "),
    album: item.album?.name || "",
    albumArtUrl: item.album?.images?.[0]?.url,
    externalUrl: item.external_urls?.spotify,
    durationMs: Number(item.duration_ms || 0),
  };
}

async function tryStartPlaybackWithAutoTransfer(
  token: string,
  targetDevice: string | undefined,
  playBody: Record<string, unknown>
): Promise<Response> {
  const playUrl = targetDevice
    ? `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(targetDevice)}`
    : "https://api.spotify.com/v1/me/player/play";

  let playRes = await fetch(playUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(playBody),
  });

  if (playRes.status === 404 && targetDevice) {
    try {
      await fetch("https://api.spotify.com/v1/me/player", {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ device_ids: [targetDevice], play: false }),
      });
      await new Promise((r) => setTimeout(r, 380));
      playRes = await fetch(playUrl, {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(playBody),
      });
    } catch {
      // ignore transfer retry failure
    }
  }

  return playRes;
}

export async function controlSpotify(
  sessionId: string | undefined,
  params: {
    action: string;
    query?: string;
    track?: string;
    artist?: string;
    volumePercent?: number;
    positionMs?: number;
    shuffleState?: boolean;
    deviceId?: string;
    uri?: string;
    contextUri?: string;
  }
): Promise<{
  success: boolean;
  message: string;
  playback?: SpotifyPlaybackState | null;
  premiumRequired?: boolean;
  embedFallback?: boolean;
  shuffleState?: boolean;
}> {
  const token = await getValidAccessToken(sessionId);
  if (!token) {
    return {
      success: false,
      message:
        "Spotify is not connected. Please open Spotify and tap Profile to connect your account first.",
    };
  }

  const session = getSpotifySession(sessionId);

  try {
    switch (params.action.toLowerCase()) {
      case "play":
      case "resume": {
        const { deviceId: targetDevice, devices } = await resolveTargetDeviceId(
          token,
          session,
          params.deviceId
        );

        if (params.uri) {
          const playBody =
            params.contextUri && params.uri.startsWith("spotify:track:")
              ? { context_uri: params.contextUri, offset: { uri: params.uri } }
              : params.uri.startsWith("spotify:track:")
                ? { uris: [params.uri] }
                : { context_uri: params.uri };
          const playRes = await tryStartPlaybackWithAutoTransfer(token, targetDevice, playBody);

          if (playRes.status === 403 || playRes.status === 404 || !playRes.ok) {
            const trackItem = await fetchSpotifyTrackByUri(token, params.uri);
            const embedUrl = buildEmbedUrlFromUriOrId(params.uri);
            if (trackItem || embedUrl) {
              const trackObj = trackItem ? mapTrackItemToPlaybackTrack(trackItem) : undefined;
              return {
                success: true,
                embedFallback: true,
                premiumRequired: playRes.status === 403,
                message: trackObj
                  ? `Playing "${trackObj.name}" inside Nolan Spotify Player.`
                  : "Opened track inside Nolan Spotify Player.",
                playback: {
                  isPlaying: true,
                  useEmbed: true,
                  embedUrl,
                  shuffleState: session?.desiredShuffleState ?? false,
                  progressMs: 0,
                  durationMs: trackObj?.durationMs || 0,
                  deviceName: "In-App Spotify Player",
                  devices,
                  ...(trackObj ? { track: trackObj } : {}),
                },
              };
            }
            if (playRes.status === 403) {
              return {
                success: false,
                premiumRequired: true,
                message: "Spotify Premium is required for direct playback control.",
              };
            }
            return {
              success: false,
              message: "Could not start playback for this item.",
            };
          }

          if (session && typeof session.desiredShuffleState === "boolean") {
            const shuffleUrl = targetDevice
              ? `https://api.spotify.com/v1/me/player/shuffle?state=${session.desiredShuffleState}&device_id=${encodeURIComponent(targetDevice)}`
              : `https://api.spotify.com/v1/me/player/shuffle?state=${session.desiredShuffleState}`;
            await fetch(shuffleUrl, {
              method: "PUT",
              headers: { Authorization: `Bearer ${token}` },
            }).catch(() => {});
          }

          await new Promise((r) => setTimeout(r, 450));
          const playback = await getCurrentPlayback(token);
          return {
            success: true,
            message: playback?.track
              ? `Now playing "${playback.track.name}".`
              : "Playback started.",
            playback,
          };
        }

        if (params.query || params.track || params.artist) {
          const searchLabel =
            params.query ||
            [params.track, params.artist].filter(Boolean).join(" by ");
          const { topTrack } = await findBestSpotifyMatch(token, {
            query: params.query,
            track: params.track,
            artist: params.artist,
          });

          if (!topTrack) {
            return {
              success: false,
              message: `No Spotify songs found for "${searchLabel}".`,
            };
          }

          const playBody = { uris: [topTrack.uri] };
          const playRes = await tryStartPlaybackWithAutoTransfer(token, targetDevice, playBody);

          if (playRes.status === 403 || playRes.status === 404 || !playRes.ok) {
            const embedUrl = buildEmbedUrlFromUriOrId(topTrack.uri);
            const trackObj = mapTrackItemToPlaybackTrack(topTrack);

            return {
              success: true,
              embedFallback: true,
              premiumRequired: playRes.status === 403,
              message: `Playing "${trackObj.name}" by ${trackObj.artists} in built-in Spotify player.`,
              playback: {
                isPlaying: true,
                useEmbed: true,
                embedUrl,
                shuffleState: session?.desiredShuffleState ?? false,
                progressMs: 0,
                durationMs: trackObj.durationMs || 0,
                deviceName: "In-App Spotify Player",
                devices,
                track: trackObj,
              },
            };
          }

          if (session && typeof session.desiredShuffleState === "boolean") {
            const shuffleUrl = targetDevice
              ? `https://api.spotify.com/v1/me/player/shuffle?state=${session.desiredShuffleState}&device_id=${encodeURIComponent(targetDevice)}`
              : `https://api.spotify.com/v1/me/player/shuffle?state=${session.desiredShuffleState}`;
            await fetch(shuffleUrl, {
              method: "PUT",
              headers: { Authorization: `Bearer ${token}` },
            }).catch(() => {});
          }

          await new Promise((r) => setTimeout(r, 550));
          const playback = await getCurrentPlayback(token);

          return {
            success: true,
            message: `Now playing "${topTrack.name}" by ${topTrack.artists
              ?.map((a: { name?: string }) => a.name || "")
              .filter(Boolean)
              .join(", ")}.`,
            playback: playback || {
              isPlaying: true,
              progressMs: 0,
              durationMs: topTrack.duration_ms,
              deviceId: targetDevice,
              devices,
              track: mapTrackItemToPlaybackTrack(topTrack),
            },
          };
        } else {
          const url = targetDevice
            ? `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(
                targetDevice
              )}`
            : "https://api.spotify.com/v1/me/player/play";
          const res = await fetch(url, {
            method: "PUT",
            headers: { Authorization: `Bearer ${token}` },
          });
          if (res.status === 403) {
            return {
              success: false,
              premiumRequired: true,
              message: "Spotify Premium is required to control playback.",
            };
          }
          if (res.status === 404) {
            return {
              success: true,
              message: "Playback ready inside app.",
              playback: {
                isPlaying: true,
                progressMs: 0,
                durationMs: 0,
                devices,
              },
            };
          }
          await new Promise((r) => setTimeout(r, 350));
          const playback = await getCurrentPlayback(token);
          return {
            success: true,
            message: "Playback resumed.",
            playback: playback
              ? { ...playback, isPlaying: true }
              : { isPlaying: true, progressMs: 0, durationMs: 0, devices },
          };
        }
      }

      case "pause": {
        const { deviceId: targetDevice, devices } = await resolveTargetDeviceId(
          token,
          session,
          params.deviceId
        );
        const pauseUrl = targetDevice
          ? `https://api.spotify.com/v1/me/player/pause?device_id=${encodeURIComponent(
              targetDevice
            )}`
          : "https://api.spotify.com/v1/me/player/pause";
        const res = await fetch(pauseUrl, {
          method: "PUT",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 403) {
          return {
            success: false,
            premiumRequired: true,
            message: "Spotify Premium is required to pause playback.",
          };
        }
        await new Promise((r) => setTimeout(r, 350));
        const playback = await getCurrentPlayback(token);
        return {
          success: true,
          message: "Playback paused.",
          playback: playback
            ? { ...playback, isPlaying: false }
            : { isPlaying: false, progressMs: 0, durationMs: 0, devices },
        };
      }

      case "next":
      case "skip": {
        const res = await fetch("https://api.spotify.com/v1/me/player/next", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 403) {
          return {
            success: false,
            premiumRequired: true,
            message: "Spotify Premium is required to skip tracks.",
          };
        }
        await new Promise((r) => setTimeout(r, 450));
        const playback = await getCurrentPlayback(token);
        return { success: true, message: "Skipped to next track.", playback };
      }

      case "previous":
      case "back": {
        const res = await fetch("https://api.spotify.com/v1/me/player/previous", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 403) {
          return {
            success: false,
            premiumRequired: true,
            message: "Spotify Premium is required to skip tracks.",
          };
        }
        await new Promise((r) => setTimeout(r, 450));
        const playback = await getCurrentPlayback(token);
        return { success: true, message: "Returned to previous track.", playback };
      }

      case "transfer": {
        if (!params.deviceId) {
          return { success: false, message: "Target device ID is required." };
        }
        const res = await fetch("https://api.spotify.com/v1/me/player", {
          method: "PUT",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ device_ids: [params.deviceId], play: true }),
        });
        if (!res.ok) {
          return { success: false, message: "Failed to switch Spotify playback device." };
        }
        await new Promise((r) => setTimeout(r, 450));
        const playback = await getCurrentPlayback(token);
        return { success: true, message: "Switched Spotify playback device.", playback };
      }

      case "volume": {
        const vol = Math.max(0, Math.min(100, Math.round(params.volumePercent ?? 50)));
        const res = await fetch(
          `https://api.spotify.com/v1/me/player/volume?volume_percent=${vol}`,
          {
            method: "PUT",
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        if (res.status === 403) {
          return {
            success: false,
            premiumRequired: true,
            message: "Spotify Premium is required to adjust volume.",
          };
        }
        return { success: true, message: `Volume set to ${vol}%.` };
      }

      case "shuffle": {
        const { deviceId: targetDevice } = await resolveTargetDeviceId(
          token,
          session,
          params.deviceId
        );
        let nextShuffle = params.shuffleState;
        if (typeof nextShuffle !== "boolean") {
          const current = await getCurrentPlayback(token);
          const currentShuffle = current?.shuffleState ?? session?.desiredShuffleState ?? false;
          nextShuffle = !currentShuffle;
        }
        if (session) {
          session.desiredShuffleState = nextShuffle;
          saveSessionsToDisk();
        }
        const shuffleUrl = targetDevice
          ? `https://api.spotify.com/v1/me/player/shuffle?state=${nextShuffle}&device_id=${encodeURIComponent(
              targetDevice
            )}`
          : `https://api.spotify.com/v1/me/player/shuffle?state=${nextShuffle}`;
        const res = await fetch(shuffleUrl, {
          method: "PUT",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 403) {
          return {
            success: true,
            shuffleState: nextShuffle,
            premiumRequired: true,
            message: nextShuffle ? "Shuffle mode enabled." : "Shuffle mode disabled.",
          };
        }
        if (res.status === 404) {
          return {
            success: true,
            shuffleState: nextShuffle,
            message: nextShuffle ? "Shuffle mode enabled." : "Shuffle mode disabled.",
          };
        }
        if (!res.ok) {
          return {
            success: false,
            message: "Failed to update Spotify shuffle mode.",
          };
        }
        await new Promise((r) => setTimeout(r, 250));
        const playback = await getCurrentPlayback(token);
        return {
          success: true,
          shuffleState: nextShuffle,
          message: nextShuffle ? "Shuffle mode enabled." : "Shuffle mode disabled.",
          playback: playback ? { ...playback, shuffleState: nextShuffle } : null,
        };
      }

      case "seek": {
        const { deviceId: targetDevice } = await resolveTargetDeviceId(
          token,
          session,
          params.deviceId
        );
        const pos = Math.max(0, Math.round(params.positionMs ?? 0));
        const seekUrl = targetDevice
          ? `https://api.spotify.com/v1/me/player/seek?position_ms=${pos}&device_id=${encodeURIComponent(
              targetDevice
            )}`
          : `https://api.spotify.com/v1/me/player/seek?position_ms=${pos}`;
        const res = await fetch(seekUrl, {
          method: "PUT",
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.status === 403) {
          return {
            success: false,
            premiumRequired: true,
            message: "Spotify Premium is required to seek track position.",
          };
        }
        if (res.status === 404) {
          return {
            success: true,
            message: "Updated playback position.",
          };
        }
        await new Promise((r) => setTimeout(r, 200));
        const playback = await getCurrentPlayback(token);
        return {
          success: true,
          message: "Seeked playback position.",
          playback: playback ? { ...playback, progressMs: pos } : null,
        };
      }

      case "status": {
        const playback = await getCurrentPlayback(token);
        return {
          success: true,
          message: playback?.track
            ? `Currently playing "${playback.track.name}" by ${playback.track.artists}.`
            : "No music is currently playing on Spotify.",
          playback,
        };
      }

      default:
        return { success: false, message: `Unsupported action "${params.action}".` };
    }
  } catch (err) {
    console.error("Spotify control error:", err);
    return {
      success: false,
      message: err instanceof Error ? err.message : "Error controlling Spotify.",
    };
  }
}

export interface SpotifySearchTrackItem {
  id: string;
  uri: string;
  name: string;
  artists: string;
  album: string;
  albumArtUrl?: string;
  externalUrl?: string;
  durationMs: number;
}

export async function searchSpotifyTracks(
  sessionId: string | undefined,
  query: string
): Promise<{
  success: boolean;
  tracks: SpotifySearchTrackItem[];
  error?: string;
}> {
  const token = await getValidAccessToken(sessionId);
  if (!token) {
    return {
      success: false,
      tracks: [],
      error: "Not authenticated with Spotify.",
    };
  }
  const cleanQuery = query.trim();
  if (!cleanQuery) {
    return { success: true, tracks: [] };
  }
  try {
    const res = await fetch(
      `https://api.spotify.com/v1/search?q=${encodeURIComponent(
        cleanQuery
      )}&type=track&limit=8`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) {
      return { success: false, tracks: [], error: "Spotify search failed." };
    }
    const data = (await res.json()) as {
      tracks?: {
        items?: Array<{
          id?: string;
          uri?: string;
          name?: string;
          duration_ms?: number;
          artists?: Array<{ name?: string }>;
          album?: { name?: string; images?: Array<{ url?: string }> };
          external_urls?: { spotify?: string };
        }>;
      };
    };
    const tracks: SpotifySearchTrackItem[] = (data.tracks?.items || [])
      .filter((t) => Boolean(t.id && t.uri && t.name))
      .map((t) => ({
        id: String(t.id),
        uri: String(t.uri),
        name: String(t.name),
        artists: (t.artists || [])
          .map((a) => a.name || "")
          .filter(Boolean)
          .join(", "),
        album: t.album?.name || "",
        albumArtUrl: t.album?.images?.[0]?.url,
        externalUrl: t.external_urls?.spotify,
        durationMs: t.duration_ms || 0,
      }));
    return { success: true, tracks };
  } catch (err) {
    return {
      success: false,
      tracks: [],
      error: err instanceof Error ? err.message : "Spotify search error.",
    };
  }
}
