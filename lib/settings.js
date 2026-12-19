export const DEFAULT_SETTINGS = Object.freeze({
  focus: 25,
  shortBreak: 5,
  longBreak: 15,
  longBreakInterval: 4,
  autoStartBreaks: false,
  autoStartFocus: false,
  sound: "bell",
  volume: 0.7,
  notifications: true,
  alarmRepeat: true,
  language: "en",
  theme: "system",
});

export const SOUND_OPTIONS = ["bell", "chime", "digital", "none"];
export const LANGUAGES = ["en", "ms"];
export const THEMES = ["system", "light", "dark"];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function normalizeSettings(input = {}) {
  const source = input && typeof input === "object" ? input : {};
  return {
    focus: clamp(Math.round(Number(source.focus) || 25), 1, 120),
    shortBreak: clamp(Math.round(Number(source.shortBreak) || 5), 1, 60),
    longBreak: clamp(Math.round(Number(source.longBreak) || 15), 1, 90),
    longBreakInterval: clamp(Math.round(Number(source.longBreakInterval) || 4), 2, 8),
    autoStartBreaks: Boolean(source.autoStartBreaks),
    autoStartFocus: Boolean(source.autoStartFocus),
    sound: SOUND_OPTIONS.includes(source.sound) ? source.sound : "bell",
    volume: clamp(Number.isFinite(Number(source.volume)) ? Number(source.volume) : 0.7, 0, 1),
    notifications: source.notifications === undefined ? true : Boolean(source.notifications),
    alarmRepeat: source.alarmRepeat === undefined ? true : Boolean(source.alarmRepeat),
    language: source.language === "ms" ? "ms" : "en",
    theme: THEMES.includes(source.theme) ? source.theme : "system",
  };
}

export function durationFor(settings, mode) {
  if (mode === "short") return settings.shortBreak;
  if (mode === "long") return settings.longBreak;
  return settings.focus;
}
