export type QualityLevel = 'low' | 'medium' | 'high';
export type TargetFps = 'max' | 30 | 45 | 60 | 90 | 120 | 144;

export const FPS_OPTIONS: readonly TargetFps[] = ['max', 60, 90, 120, 144, 30] as const;

export function isMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent,
  );
  const touchTablet =
    navigator.maxTouchPoints > 1 && Math.min(window.screen.width, window.screen.height) <= 1024;
  return uaMobile || touchTablet;
}

export interface GameSettings {
  quality: QualityLevel;
  targetFps: TargetFps;
  hdrEnabled: boolean;
  freezeScenery: boolean;
  showProfiler: boolean;
}

export function getDefaultGameSettings(): GameSettings {
  const mobile = isMobileDevice();
  return {
    quality: mobile ? 'medium' : 'high',
    targetFps: 'max',
    hdrEnabled: !mobile,
    freezeScenery: false,
    showProfiler: false,
  };
}

export const DEFAULT_GAME_SETTINGS: GameSettings = getDefaultGameSettings();

const STORAGE_KEY = 'aetherknight_settings_v2';

export function loadGameSettings(): GameSettings {
  const defaults = getDefaultGameSettings();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const quality: QualityLevel =
      parsed.quality === 'low' || parsed.quality === 'medium' || parsed.quality === 'high'
        ? parsed.quality
        : defaults.quality;
    const targetFps: TargetFps = FPS_OPTIONS.includes(parsed.targetFps as TargetFps) || parsed.targetFps === 45
      ? (parsed.targetFps as TargetFps)
      : defaults.targetFps;
    return {
      quality,
      targetFps,
      hdrEnabled: typeof parsed.hdrEnabled === 'boolean' ? parsed.hdrEnabled : defaults.hdrEnabled,
      freezeScenery:
        typeof parsed.freezeScenery === 'boolean' ? parsed.freezeScenery : defaults.freezeScenery,
      showProfiler:
        typeof parsed.showProfiler === 'boolean' ? parsed.showProfiler : defaults.showProfiler,
    };
  } catch {
    return defaults;
  }
}

export function saveGameSettings(settings: GameSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}

export interface PlayerPreferences {
  cameraPreset: 'close' | 'standard' | 'scenic';
  atmosphere: 'day' | 'twilight';
  muted: boolean;
  quality: QualityLevel;
  targetFps: TargetFps;
  hdrEnabled: boolean;
  freezeScenery: boolean;
  showProfiler: boolean;
}

const PREFS_KEY_PREFIX = 'aetherknight_user_prefs_v1_';

export function sanitizePlayerPreferences(raw: unknown, userId = ''): PlayerPreferences {
  const base = loadGameSettings();
  const defaults: PlayerPreferences = {
    cameraPreset: 'standard',
    atmosphere: 'day',
    muted: false,
    quality: base.quality,
    targetFps: base.targetFps,
    hdrEnabled: base.hdrEnabled,
    freezeScenery: base.freezeScenery,
    showProfiler: base.showProfiler,
  };
  let candidate = raw;
  if ((!candidate || typeof candidate !== 'object') && userId) {
    try {
      const localRaw = window.localStorage.getItem(`${PREFS_KEY_PREFIX}${userId}`);
      if (localRaw) candidate = JSON.parse(localRaw);
    } catch {
      // Ignore malformed local preferences
    }
  }
  if (!candidate || typeof candidate !== 'object') return defaults;
  const parsed = candidate as Partial<PlayerPreferences>;
  return {
    cameraPreset:
      parsed.cameraPreset === 'close' ||
      parsed.cameraPreset === 'standard' ||
      parsed.cameraPreset === 'scenic'
        ? parsed.cameraPreset
        : defaults.cameraPreset,
    atmosphere:
      parsed.atmosphere === 'day' || parsed.atmosphere === 'twilight'
        ? parsed.atmosphere
        : defaults.atmosphere,
    muted: typeof parsed.muted === 'boolean' ? parsed.muted : defaults.muted,
    quality:
      parsed.quality === 'low' || parsed.quality === 'medium' || parsed.quality === 'high'
        ? parsed.quality
        : defaults.quality,
    targetFps:
      FPS_OPTIONS.includes(parsed.targetFps as TargetFps) || parsed.targetFps === 45
        ? (parsed.targetFps as TargetFps)
        : defaults.targetFps,
    hdrEnabled: typeof parsed.hdrEnabled === 'boolean' ? parsed.hdrEnabled : defaults.hdrEnabled,
    freezeScenery:
      typeof parsed.freezeScenery === 'boolean' ? parsed.freezeScenery : defaults.freezeScenery,
    showProfiler:
      typeof parsed.showProfiler === 'boolean' ? parsed.showProfiler : defaults.showProfiler,
  };
}

export function loadPlayerPreferences(userId: string): PlayerPreferences {
  return sanitizePlayerPreferences(null, userId);
}

export function savePlayerPreferences(userId: string, prefs: PlayerPreferences): void {
  if (!userId) return;
  try {
    window.localStorage.setItem(`${PREFS_KEY_PREFIX}${userId}`, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / privacy mode failures
  }
}

