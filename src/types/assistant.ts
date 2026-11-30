export const LOCKED_VOICE = 'Charon' as const;
export type VoiceName = typeof LOCKED_VOICE;

export type SpokenLanguage = 'th' | 'en';

export type NolanEngineMode = 'gemma-open' | 'gemini-live';

export type WorkspaceAppId = 'spotify' | 'calendar' | 'settings' | 'clock';

export type SessionStatus =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'error';

export interface TranscriptEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  isFinal: boolean;
}

export interface GuideStep {
  stepTitle: string;
  instruction: string;
  tip?: string;
}

export interface StepGuide {
  id: string;
  title: string;
  subtitle?: string;
  steps: GuideStep[];
}

export interface AcademicSource {
  title: string;
  url: string;
  publisher: string;
  snippet?: string;
  sourceType?: 'wikipedia' | 'web';
}

export interface SpotifyAuthState {
  configured: boolean;
  connected: boolean;
  displayName?: string;
  product?: string;
  avatarUrl?: string;
  error?: string;
  callbackUrl?: string;
  savedRedirectUri?: string | null;
  defaultCallbackUrl?: string;
}

export interface SpotifyPlaybackTrack {
  id: string;
  uri?: string;
  name: string;
  artists: string;
  album: string;
  albumArtUrl?: string;
  externalUrl?: string;
  durationMs: number;
}

export interface SpotifySearchTrack {
  id: string;
  uri: string;
  name: string;
  artists: string;
  album: string;
  albumArtUrl?: string;
  externalUrl?: string;
  durationMs: number;
}

export interface SpotifyDevice {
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
  track?: SpotifyPlaybackTrack;
  progressMs: number;
  durationMs: number;
  deviceName?: string;
  deviceId?: string;
  volumePercent?: number;
  devices?: SpotifyDevice[];
}

export type CalendarRepeatOption = 'never' | 'daily' | 'weekly' | 'monthly' | 'yearly';
export type CalendarAlertOption = 'none' | '5m' | 'at_time' | '15m' | '1h' | '1d';
export type CalendarTravelOption = 'none' | '15m' | '30m' | '1h';

export interface CalendarCategory {
  id: string;
  name: string;
  color: string;
  visible: boolean;
  isSystem?: boolean;
  subtitle?: string;
}

export interface CalendarEvent {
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
  createdBy?: 'user' | 'nolan' | 'system';
  createdAt: string;
  updatedAt: string;
}

export const SAMPLE_PROMPTS_BY_LANGUAGE: Record<SpokenLanguage, string[]> = {
  th: [
    'จับเวลา 5 นาที หรือเริ่มจับเวลาเดินหน้าให้หน่อยครับ',
    'เปิดเพลงชิลๆ ใน Spotify ให้ฟังหน่อยครับ',
    'เพิ่มนัดประชุมพรุ่งนี้ 10 โมงเช้าในปฏิทินให้หน่อยครับ',
    'เปิดการตั้งค่าภูมิภาคนาฬิกา หรือตั้งปลุก 7 โมงเช้าครับ',
  ],
  en: [
    'Set a 5-minute timer or start the stopwatch.',
    'Play some chill lo-fi on Spotify.',
    'Add a dentist appointment tomorrow at 10 AM to my calendar.',
    'Open Clock alarms and set an alarm for 7 AM.',
  ],
};

export type LockScreenClockFont = 'sans' | 'bold' | 'serif' | 'mono';

export type LockScreenWidgetId =
  | 'spotify-play'
  | 'spotify-shuffle'
  | 'spotify-next'
  | 'calendar-today'
  | 'calendar-alert'
  | 'calendar-holiday'
  | 'settings-haptic'
  | 'settings-language'
  | 'settings-engine'
  | 'clock-world'
  | 'clock-alarm'
  | 'clock-timer';

export interface LockScreenWallpaper {
  id: string;
  name: string;
  imageUrl?: string;
  gradientCss?: string;
  clockFont: LockScreenClockFont;
  clockColor: string;
  clockScale: number; // 0.75 to 1.45
  wallpaperZoom: number; // 1 to 2.2
  widgets: LockScreenWidgetId[];
  isCustom?: boolean;
}

export interface HomeScreenTemplate {
  id: string;
  name: string;
  imageUrl?: string;
  gradientCss?: string;
  zoom: number;
  dimOpacity: number;
}

export type HomeWidgetId =
  | 'spotify-player'
  | 'spotify-actions'
  | 'calendar-today'
  | 'calendar-week'
  | 'calendar-alert'
  | 'settings-language'
  | 'settings-haptic'
  | 'settings-engine'
  | 'clock-analog'
  | 'clock-world'
  | 'clock-timer';

export type HomeGridItemKind = 'app' | 'widget';

export interface HomeGridItem {
  id: string;
  kind: HomeGridItemKind;
  appId: WorkspaceAppId;
  widgetId?: HomeWidgetId;
  span: 1 | 2;
}

export type ClockTabId = 'world' | 'alarms' | 'stopwatch' | 'timers';

export interface ClockRegionConfig {
  mode: 'auto' | 'manual';
  timeZone: string;
  cityLabel: string;
}

export interface WorldClockCity {
  id: string;
  city: string;
  country: string;
  timeZone: string;
}

export type ClockAlarmSound = 'Bark' | 'Radar' | 'Chimes' | 'Beacon' | 'Silk';

export interface ClockAlarmItem {
  id: string;
  hour: number; // 0..23
  minute: number; // 0..59
  label: string;
  repeatDays: number[]; // 0 (Sun) .. 6 (Sat)
  sound: ClockAlarmSound;
  snooze: boolean;
  snoozeDurationMin: number;
  enabled: boolean;
}

export interface ClockStopwatchLap {
  lapNumber: number;
  lapMs: number;
  totalMs: number;
}

export interface ClockStopwatchState {
  isRunning: boolean;
  accumulatedMs: number;
  startedAtMs: number | null;
  laps: ClockStopwatchLap[];
}

export interface ClockTimerState {
  hours: number;
  minutes: number;
  seconds: number;
  totalDurationMs: number;
  remainingMs: number;
  isRunning: boolean;
  endAtMs: number | null;
  label: string;
  sound: ClockAlarmSound;
}

export interface ActiveClockAlert {
  id: string;
  kind: 'alarm' | 'timer';
  title: string;
  subtitle: string;
  alarmId?: string;
  canSnooze?: boolean;
  snoozeMinutes?: number;
  sound: ClockAlarmSound;
}

export type HomeIconTheme = 'default' | 'dark' | 'liquid-glass';
export type HomeIconSize = 'regular' | 'large';

export interface HomeIconPreferences {
  theme: HomeIconTheme;
  size: HomeIconSize;
}

export type ClockCommandAction =
  | 'timer_start'
  | 'timer_pause'
  | 'timer_resume'
  | 'timer_cancel'
  | 'timer_status'
  | 'timer_set_sound'
  | 'stopwatch_start'
  | 'stopwatch_stop'
  | 'stopwatch_lap'
  | 'stopwatch_reset'
  | 'stopwatch_status'
  | 'alarm_create'
  | 'alarm_toggle'
  | 'alarm_delete'
  | 'alarm_list'
  | 'alarm_dismiss'
  | 'alarm_snooze'
  | 'world_clock_add'
  | 'world_clock_remove'
  | 'world_clock_time';

export interface ClockCommandPayload {
  action: ClockCommandAction;
  hours?: number;
  minutes?: number;
  seconds?: number;
  label?: string;
  sound?: ClockAlarmSound;
  hour?: number;
  minute?: number;
  repeatDays?: number[];
  enabled?: boolean;
  city?: string;
  timeZone?: string;
  openClockUi?: boolean;
}

export type AppSettingsCommandAction =
  | 'open_app'
  | 'close_app'
  | 'lock_screen'
  | 'unlock_screen'
  | 'set_language'
  | 'set_haptic'
  | 'set_auto_greeting'
  | 'set_bottom_aura'
  | 'set_clock_region'
  | 'set_camera'
  | 'set_mute'
  | 'set_home_edit'
  | 'reset_home_grid'
  | 'open_home_customize';

export interface AppSettingsCommandPayload {
  action: AppSettingsCommandAction;
  appId?: WorkspaceAppId;
  clockTab?: ClockTabId;
  settingsPage?: 'general' | 'nolan' | 'apps' | 'clock-region';
  spotifyTab?: 'All' | 'Music' | 'Podcats' | 'Audiobooks';
  calendarView?: 'year' | 'month';
  language?: SpokenLanguage;
  enabled?: boolean;
  regionMode?: 'auto' | 'manual';
  city?: string;
  timeZone?: string;
}

export interface NolanClientContext {
  activeApp: WorkspaceAppId | null;
  isLocked: boolean;
  hapticEnabled: boolean;
  autoGreeting: boolean;
  bottomAuraEnabled: boolean;
  isCameraOn: boolean;
  isMuted: boolean;
  clockRegion: ClockRegionConfig;
  timerRunning: boolean;
  timerRemainingMs: number;
  stopwatchRunning: boolean;
  stopwatchElapsedMs: number;
  stopwatchLapsCount: number;
  alarmsCount: number;
  worldClocks: string[];
  hasActiveAlert: boolean;
}
