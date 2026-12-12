import { DEFAULT_SETTINGS, normalizeSettings } from "../lib/settings";
import { STRINGS, translate, weekdaysShort } from "../lib/i18n";

const SETTINGS_KEY = "fokus.settings.v1";
const STATS_KEY = "fokus.stats.v1";
const TIMER_KEY = "fokus.timer.v2";

export function loadLocalSettings() {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return normalizeSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveLocalSettings(settings) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // storage can be unavailable in private modes; the app still works in memory
  }
}

export function loadLocalStats() {
  if (typeof window === "undefined") return { days: {} };
  try {
    const raw = window.localStorage.getItem(STATS_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && parsed.days && typeof parsed.days === "object") return { days: parsed.days };
  } catch {
    // ignore corrupted storage
  }
  return { days: {} };
}

export function saveLocalStats(stats) {
  try {
    window.localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // ignore
  }
}

export function dateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function dayStats(stats, key) {
  const day = stats.days[key];
  return {
    sessions: Number(day?.sessions) || 0,
    focusMinutes: Number(day?.focusMinutes) || 0,
  };
}

export function recordFocusSession(stats, minutes, key = dateKey()) {
  const current = dayStats(stats, key);
  const nextDay = {
    sessions: current.sessions + 1,
    focusMinutes: current.focusMinutes + minutes,
  };
  return { days: { ...stats.days, [key]: nextDay } };
}

export function mergeRemoteStats(local, remoteDays) {
  if (!Array.isArray(remoteDays)) return local;
  const days = { ...local.days };
  for (const row of remoteDays) {
    if (!row || !row.date) continue;
    const existing = dayStats({ days }, row.date);
    days[row.date] = {
      sessions: Math.max(existing.sessions, Number(row.sessions) || 0),
      focusMinutes: Math.max(existing.focusMinutes, Number(row.focusMinutes) || 0),
    };
  }
  return { days };
}

export function deriveStats(stats, lang = "en") {
  const entries = Object.entries(stats.days || {}).filter(([, day]) => (day?.sessions || 0) > 0);
  const totalSessions = entries.reduce((sum, [, day]) => sum + (Number(day.sessions) || 0), 0);
  const totalMinutes = entries.reduce((sum, [, day]) => sum + (Number(day.focusMinutes) || 0), 0);

  let best = null;
  for (const [key, day] of entries) {
    const minutes = Number(day.focusMinutes) || 0;
    if (!best || minutes > best.minutes) best = { date: key, minutes };
  }

  // Consecutive days with at least one session, ending today or yesterday.
  let streak = 0;
  const cursor = new Date();
  if (dayStats(stats, dateKey(cursor)).sessions === 0) cursor.setDate(cursor.getDate() - 1);
  for (;;) {
    const key = dateKey(cursor);
    if (dayStats(stats, key).sessions === 0) break;
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  const labels = weekdaysShort(lang);
  const last7 = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const date = new Date();
    date.setDate(date.getDate() - offset);
    const key = dateKey(date);
    const day = dayStats(stats, key);
    last7.push({
      key,
      label: labels[(date.getDay() + 6) % 7],
      minutes: day.focusMinutes,
      sessions: day.sessions,
      today: offset === 0,
    });
  }

  const activeDays = entries.filter(([, day]) => (Number(day.focusMinutes) || 0) > 0);
  const averageMinutes = activeDays.length
    ? Math.round(totalMinutes / activeDays.length)
    : 0;

  return {
    today: dayStats(stats, dateKey()),
    totalSessions,
    totalMinutes,
    best,
    streak,
    last7,
    averageMinutes,
    hasSessions: entries.length > 0,
  };
}

export function formatMinutes(minutes, lang = "en") {
  const value = Math.max(0, Math.round(Number(minutes) || 0));
  const strings = STRINGS[lang] || STRINGS.en;
  if (value < 60) return `${value} ${strings["common.min"]}`;
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  return rest ? `${hours}${strings["stats.hours"]} ${rest}${strings["common.min"]}` : `${hours}${strings["stats.hours"]}`;
}

export function formatDateKey(key, lang = "en") {
  const [year, month, day] = key.split("-").map(Number);
  if (!year || !month || !day) return key;
  return new Intl.DateTimeFormat(lang === "ms" ? "ms-MY" : "en-GB", {
    day: "numeric",
    month: "short",
  }).format(new Date(year, month - 1, day));
}

export function t(lang, key, vars) {
  return translate(lang, key, vars);
}
