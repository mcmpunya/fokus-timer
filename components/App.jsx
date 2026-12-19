"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_SETTINGS, normalizeSettings } from "../lib/settings";
import {
  dateKey,
  loadLocalSettings,
  loadLocalStats,
  mergeRemoteStats,
  recordFocusSession,
  saveLocalSettings,
  saveLocalStats,
} from "../lib/storage";
import { playSound } from "../lib/sound";
import { translate } from "../lib/i18n";
import { usePomodoro } from "./usePomodoro";
import TimerScreen from "./TimerScreen";
import StatsScreen from "./StatsScreen";
import SettingsScreen from "./SettingsScreen";
import { IconBell, IconChart, IconMoon, IconSliders, IconSun, IconTimer, IconUser } from "./Icons";

function useResolvedTheme(theme) {
  const [systemDark, setSystemDark] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  if (theme === "light") return "light";
  if (theme === "dark") return "dark";
  return systemDark ? "dark" : "light";
}

function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export default function App() {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [stats, setStats] = useState({ days: {} });
  const [screen, setScreen] = useState("timer");
  const [user, setUser] = useState(null);
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [syncState, setSyncState] = useState("synced");
  const [notifPermission, setNotifPermission] = useState("default");
  const [pushSub, setPushSub] = useState(null);
  const [alarm, setAlarm] = useState(null); // { type: "focus" | "short" | "long" }
  const ringRef = useRef(null);
  const snoozeRef = useRef(null);
  const alarmRef = useRef(alarm);
  alarmRef.current = alarm;
  const [installPrompt, setInstallPrompt] = useState(null);
  const [standalone, setStandalone] = useState(false);
  const [toast, setToast] = useState(null);
  const [installDismissed, setInstallDismissed] = useState(false);
  const settingsScreenRef = useRef(null);

  const statsRef = useRef(stats);
  statsRef.current = stats;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const notifPermissionRef = useRef(notifPermission);
  notifPermissionRef.current = notifPermission;
  const pushSubRef = useRef(pushSub);
  pushSubRef.current = pushSub;
  const toastTimerRef = useRef(null);

  const lang = settings.language;
  const t = useCallback((key, vars) => translate(lang, key, vars), [lang]);
  const resolvedTheme = useResolvedTheme(settings.theme);

  const showToast = useCallback((message) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  // Local settings and stats load synchronously after mount.
  useEffect(() => {
    setSettings(loadLocalSettings());
    setStats(loadLocalStats());
    setReady(true);
  }, []);

  // Surface the outcome of an OAuth round-trip (?auth=...) and clean the URL.
  useEffect(() => {
    if (!ready) return;
    const params = new URLSearchParams(window.location.search);
    const auth = params.get("auth");
    if (!auth) return;
    if (auth === "ok") showToast(translate(lang, "toast.signedIn"));
    else if (auth === "unconfigured") showToast(translate(lang, "toast.googleNotConfigured"));
    else if (auth === "denied") showToast(translate(lang, "toast.authDenied"));
    else showToast(translate(lang, "toast.authFailed"));
    params.delete("auth");
    const query = params.toString();
    window.history.replaceState({}, "", window.location.pathname + (query ? `?${query}` : ""));
  }, [ready, lang, showToast]);

  // Auth state.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [sessionRes, configRes] = await Promise.all([
          fetch("/api/auth/session", { cache: "no-store" }),
          fetch("/api/auth/config", { cache: "no-store" }),
        ]);
        if (sessionRes.ok) {
          const data = await sessionRes.json();
          if (!cancelled) setUser(data.user || null);
        }
        if (configRes.ok) {
          const config = await configRes.json();
          if (!cancelled) setGoogleConfigured(Boolean(config.google));
        }
      } catch {
        // offline first run: the app keeps working with local storage
      } finally {
        if (!cancelled) setAuthReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Theme + language on the document element.
  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.style.colorScheme = resolvedTheme;
    document.documentElement.lang = lang;
    const metas = document.querySelectorAll('meta[name="theme-color"]');
    metas.forEach((meta) => {
      meta.setAttribute("content", resolvedTheme === "dark" ? "#0b0e13" : "#f4f0e9");
    });
  }, [ready, resolvedTheme, lang]);

  // Persist settings locally and mirror them to the signed-in account.
  useEffect(() => {
    if (!ready) return;
    saveLocalSettings(settings);
  }, [settings, ready]);

  useEffect(() => {
    if (!user || !ready) return;
    setSyncState("syncing");
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ settings }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error("sync failed");
        setSyncState("synced");
      } catch (error) {
        if (error.name !== "AbortError") setSyncState("offline");
      }
    }, 450);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [settings, user, ready]);

  // Pull account settings and stats once after sign-in.
  const loadRemote = useCallback(async () => {
    try {
      const response = await fetch("/api/settings", { cache: "no-store" });
      if (response.ok) {
        const data = await response.json();
        if (data.settings) setSettings(normalizeSettings(data.settings));
      } else if (response.status === 404) {
        await fetch("/api/settings", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ settings: settingsRef.current }),
        });
      }
    } catch {
      // offline is fine
    }
    try {
      const response = await fetch("/api/stats", { cache: "no-store" });
      if (response.ok) {
        const data = await response.json();
        const merged = mergeRemoteStats(statsRef.current, data.days);
        setStats(merged);
        saveLocalStats(merged);
      }
    } catch {
      // offline is fine
    }
  }, []);

  useEffect(() => {
    if (user) loadRemote();
  }, [user, loadRemote]);

  const pushStats = useCallback(async (key, day) => {
    try {
      await fetch("/api/stats", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: key, sessions: day.sessions, focusMinutes: day.focusMinutes }),
      });
    } catch {
      // the local copy is already saved; it will sync on the next completion
    }
  }, []);

  // ── Repeating alarm (real-alarm behaviour) ──────────────────────────────
  // When a session ends, the chosen sound re-rings every few seconds until
  // the user stops it or snoozes (5 min later it rings again — in-app if the
  // page is alive, otherwise via the server push alarm).
  const ringOnce = useCallback(() => {
    const currentSettings = settingsRef.current;
    if (currentSettings.sound !== "none") {
      try {
        playSound(currentSettings.sound, currentSettings.volume);
      } catch {
        // audio may be blocked (frozen tab / no gesture yet); push covers it
      }
    }
    if (typeof navigator !== "undefined" && navigator.vibrate) {
      navigator.vibrate([140, 70, 140]);
    }
  }, []);

  const startAlarm = useCallback(
    (type) => {
      const startedAt = Date.now();
      ringOnce();
      clearInterval(ringRef.current);
      ringRef.current = setInterval(() => {
        // Safety net: never ring longer than 10 minutes unattended.
        if (Date.now() - startedAt > 10 * 60 * 1000) {
          stopAlarm();
          return;
        }
        ringOnce();
      }, 4000);
      setAlarm({ type });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ringOnce]
  );

  const stopAlarm = useCallback(() => {
    clearInterval(ringRef.current);
    ringRef.current = null;
    setAlarm((current) => (current ? null : current));
  }, []);

  const snoozeAlarm = useCallback(() => {
    const current = alarmRef.current;
    if (!current) return;
    stopAlarm();
    // Server-side snooze: the alarm rings again even if this page dies
    // (QStash when configured, internal scheduler otherwise).
    const sub = pushSubRef.current;
    if (sub && settingsRef.current.notifications) {
      fetch("/api/push/snooze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          endpoint: sub.endpoint,
          mode: current.type,
          lang: settingsRef.current.language,
          repeat: Boolean(settingsRef.current.alarmRepeat),
        }),
      }).catch(() => {});
    }
    // In-app snooze: if the page is still alive in 5 minutes, ring here too.
    clearTimeout(snoozeRef.current);
    snoozeRef.current = setTimeout(() => startAlarm(current.type), 5 * 60 * 1000);
    showToast(translate(settingsRef.current.language, "toast.alarmSnoozed"));
  }, [showToast, startAlarm, stopAlarm]);

  // Cleanup on unmount.
  useEffect(
    () => () => {
      clearInterval(ringRef.current);
      clearTimeout(snoozeRef.current);
    },
    []
  );

  // Notifications + sound when a session completes.
  const handleComplete = useCallback(
    ({ type, minutes }) => {
      if (type === "focus") {
        const key = dateKey();
        const next = recordFocusSession(statsRef.current, minutes, key);
        statsRef.current = next;
        setStats(next);
        saveLocalStats(next);
        const day = next.days[key];
        if (user) pushStats(key, day);
      }

      const currentSettings = settingsRef.current;
      if (currentSettings.alarmRepeat) {
        // Real alarm: keep ringing until stopped or snoozed.
        startAlarm(type);
      } else if (currentSettings.sound !== "none") {
        try {
          playSound(currentSettings.sound, currentSettings.volume);
        } catch {
          // the tab may have been frozen by the browser; push covers it
        }
      }
      if (typeof navigator !== "undefined" && navigator.vibrate) {
        navigator.vibrate(type === "focus" ? [140, 70, 140] : [90, 60, 90]);
      }

      // Notification strategy:
      // - app visible → in-app toast + chime is enough, no system notification
      // - app hidden + push subscribed → the server push will fire on time
      // - app hidden + no push → show a local notification from this page
      const canPush = Boolean(pushSubRef.current);
      const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
      const wantsNotification =
        currentSettings.notifications &&
        typeof Notification !== "undefined" &&
        notifPermissionRef.current === "granted";
      if (wantsNotification && hidden && !canPush) {
        const title = type === "focus" ? translate(lang, "notif.focusTitle") : translate(lang, "notif.breakTitle");
        const body = type === "focus" ? translate(lang, "notif.focusBody") : translate(lang, "notif.breakBody");
        (async () => {
          try {
            const registration = await navigator.serviceWorker?.getRegistration();
            if (registration) {
              registration.showNotification(title, { body, icon: "/icon-192.png", tag: "fokus-session", silent: true });
            } else {
              new Notification(title, { body, icon: "/icon-192.png", tag: "fokus-session", silent: true });
            }
          } catch {
            // notifications unavailable; the toast below is the fallback
          }
        })();
      }
      showToast(type === "focus" ? translate(lang, "timer.completeFocus") : translate(lang, "timer.completeBreak"));
    },
    [lang, pushStats, showToast, startAlarm, user]
  );

  // ── Web Push: server-side schedule so notifications fire when the app is closed.
  const schedulePush = useCallback(
    async ({ mode, endAt }) => {
      const sub = pushSubRef.current;
      if (!sub || !settingsRef.current.notifications) return;
      try {
        await fetch("/api/push/schedule", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            endpoint: sub.endpoint,
            endAt,
            mode,
            lang: settingsRef.current.language,
            repeat: Boolean(settingsRef.current.alarmRepeat),
          }),
        });
      } catch {
        // offline: page-level timing still works while the app is open
      }
    },
    []
  );

  const cancelPush = useCallback(async () => {
    const sub = pushSubRef.current;
    if (!sub) return;
    try {
      await fetch("/api/push/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      });
    } catch {
      // ignore
    }
  }, []);

  // Stop from the alarm overlay: silence it locally and drop the remaining
  // server-side repeats, so it doesn't ring again after this page is closed.
  const dismissAlarm = useCallback(() => {
    stopAlarm();
    if (settingsRef.current.notifications) cancelPush();
  }, [cancelPush, stopAlarm]);

  const timer = usePomodoro(settings, handleComplete, { onSchedule: schedulePush, onCancel: cancelPush });

  // Keep the screen awake while a session runs and the app is on screen.
  // Android freezes off-screen pages, which also stops Web Audio — with the
  // wake lock the completion chime can play while the phone sits on the desk.
  // The lock is released automatically by the browser when the page is hidden
  // (screen off / app switch) and re-acquired when it becomes visible again.
  useEffect(() => {
    if (timer.status !== "running" || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let lock = null;
    let cancelled = false;
    const acquire = async () => {
      try {
        if (cancelled || lock || document.visibilityState !== "visible") return;
        const handle = await navigator.wakeLock.request("screen");
        if (cancelled) {
          handle.release().catch(() => {});
          return;
        }
        lock = handle;
        lock.addEventListener("release", () => {
          if (lock === handle) lock = null;
        });
      } catch {
        // Wake lock is best-effort: battery saver or OS policy may refuse it.
      }
    };
    acquire();
    const onVisibility = () => {
      if (document.visibilityState === "visible") acquire();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      if (lock) {
        lock.release().catch(() => {});
        lock = null;
      }
    };
  }, [timer.status]);

  // Live countdown in the document title.
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (timer.status === "running") {
      const totalSeconds = Math.max(0, Math.ceil(timer.remainingMs / 1000));
      const mm = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
      const ss = String(totalSeconds % 60).padStart(2, "0");
      document.title = `${mm}:${ss} · ${t(`mode.${timer.mode}`)} — Fokus`;
    } else {
      document.title = "Fokus — Pomodoro Timer";
    }
  }, [timer.status, timer.remainingMs, timer.mode, t]);

  useEffect(() => {
    if (typeof Notification === "undefined") return;
    setNotifPermission(Notification.permission);
  }, []);

  // Register the service worker (localhost and https are both secure contexts)
  // and pick up any existing push subscription.
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    let cancelled = false;
    (async () => {
      try {
        await navigator.serviceWorker.register("/sw.js");
        const registration = await navigator.serviceWorker.ready;
        const sub = await registration.pushManager.getSubscription();
        if (sub && !cancelled) {
          setPushSub(sub);
          // Re-announce the subscription so the server keeps it fresh.
          try {
            await fetch("/api/push/subscribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ endpoint: sub.endpoint, keys: sub.toJSON().keys }),
            });
          } catch {}
        }
      } catch {
        // no service worker / no push support: page-level notifications still work
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined;
    const query = window.matchMedia("(display-mode: standalone)");
    const update = () => setStandalone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const handler = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const updateSettings = useCallback((patch) => {
    setSettings((previous) => normalizeSettings({ ...previous, ...patch }));
  }, []);

  // Ask for notification permission and, if granted, subscribe to web push so
  // session notifications keep working after the app is closed.
  const ensurePushSubscription = useCallback(async () => {
    try {
      if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
      const registration = await navigator.serviceWorker.ready;
      let sub = await registration.pushManager.getSubscription();
      if (!sub) {
        const response = await fetch("/api/push/key");
        if (!response.ok) return null;
        const { publicKey } = await response.json();
        if (!publicKey) return null;
        sub = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }
      const json = sub.toJSON();
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint, keys: json.keys }),
      });
      setPushSub(sub);
      return sub;
    } catch {
      return null;
    }
  }, []);

  const requestNotifications = useCallback(async () => {
    if (typeof Notification === "undefined") return;
    const permission = await Notification.requestPermission();
    setNotifPermission(permission);
    if (permission === "granted") {
      updateSettings({ notifications: true });
      const sub = await ensurePushSubscription();
      if (sub) showToast(translate(settingsRef.current.language, "toast.pushReady"));
    } else {
      updateSettings({ notifications: false });
      showToast(translate(settingsRef.current.language, "toast.notifDenied"));
    }
  }, [ensurePushSubscription, showToast, updateSettings]);

  // Turning notifications off also drops anything already scheduled server-side.
  useEffect(() => {
    if (ready && settings.notifications === false) cancelPush();
  }, [ready, settings.notifications, cancelPush]);

  // One-tap verification of the whole push chain: browser subscription ->
  // server -> push service -> service worker -> system notification.
  // Works from any state: asks for permission, (re)subscribes, then sends.
  const sendTestPush = useCallback(async () => {
    const notify = (key) => showToast(translate(settingsRef.current.language, key));
    const post = (endpoint) =>
      fetch("/api/push/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint, lang: settingsRef.current.language }),
      });
    try {
      if (typeof Notification === "undefined") return notify("toast.pushUnavailable");
      if (Notification.permission === "default") {
        const permission = await Notification.requestPermission();
        setNotifPermission(permission);
        if (permission !== "granted") return notify("toast.notifDenied");
      } else if (Notification.permission === "denied") {
        return notify("toast.notifDenied");
      }

      let sub = pushSubRef.current;
      let response = await post(sub?.endpoint);
      if (response.status === 404) {
        // The server lost the subscription (fresh DB) or there never was one:
        // (re)subscribe and retry once.
        sub = await ensurePushSubscription();
        if (!sub) return notify("toast.pushUnavailable");
        response = await post(sub.endpoint);
      }
      if (response.ok) notify("toast.testPushSent");
      else notify("toast.testPushFailed");
    } catch {
      notify("toast.testPushFailed");
    }
  }, [ensurePushSubscription, showToast]);

  const signIn = useCallback(async () => {
    if (googleConfigured) {
      window.location.href = "/api/auth/google";
      return;
    }
    try {
      const response = await fetch("/api/auth/demo", { method: "POST" });
      if (!response.ok) throw new Error("demo sign-in failed");
      const data = await response.json();
      setUser(data.user);
      showToast(translate(settingsRef.current.language, "toast.signedIn"));
    } catch {
      showToast(translate(settingsRef.current.language, "toast.offline"));
    }
  }, [googleConfigured, showToast]);

  const signOut = useCallback(async () => {
    try {
      await fetch("/api/auth/signout", { method: "POST" });
    } catch {
      // clear the local session anyway
    }
    setUser(null);
    setSyncState("synced");
    showToast(translate(settingsRef.current.language, "toast.signedOut"));
  }, [showToast]);

  const installApp = useCallback(async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    try {
      await installPrompt.userChoice;
    } finally {
      setInstallPrompt(null);
    }
  }, [installPrompt]);

  const openSettings = useCallback(() => {
    setScreen("settings");
  }, []);

  const goToScreen = useCallback((next) => {
    setScreen(next);
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  if (!ready) {
    return (
      <div className="splash">
        <div className="splash-inner">
          <div className="splash-mark" />
          <div className="splash-word">Fokus</div>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      <header className="topbar">
        <button type="button" className="brand" onClick={() => goToScreen("timer")} aria-label={t("app.name")}>
          <span className="brand-mark" aria-hidden="true" />
          {t("app.name")}
        </button>
        <div className="top-actions">
          <button
            type="button"
            className="lang-btn"
            onClick={() => updateSettings({ language: lang === "en" ? "ms" : "en" })}
            aria-label={lang === "en" ? "Bahasa Melayu" : "English"}
            title={lang === "en" ? "Bahasa Melayu" : "English"}
          >
            {lang === "en" ? "MS" : "EN"}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => updateSettings({ theme: resolvedTheme === "dark" ? "light" : "dark" })}
            aria-label={resolvedTheme === "dark" ? t("settings.light") : t("settings.dark")}
            title={resolvedTheme === "dark" ? t("settings.light") : t("settings.dark")}
          >
            {resolvedTheme === "dark" ? <IconSun /> : <IconMoon />}
          </button>
          <button
            type="button"
            className="icon-btn avatar-btn"
            onClick={() => {
              setScreen("settings");
              window.setTimeout(() => {
                document.querySelector("#account-group")?.scrollIntoView({ behavior: "smooth", block: "start" });
              }, 80);
            }}
            aria-label={user ? user.name : t("settings.account")}
            title={user ? user.name : t("settings.account")}
          >
            {user?.picture ? (
              <img className="avatar-img" src={user.picture} alt="" referrerPolicy="no-referrer" />
            ) : user ? (
              <span className="avatar-fallback">{(user.name || "F").slice(0, 1).toUpperCase()}</span>
            ) : (
              <IconUser size={18} />
            )}
          </button>
        </div>
      </header>

      <main style={{ display: "contents" }}>
        {screen === "timer" && (
          <TimerScreen
            timer={timer}
            settings={settings}
            t={t}
            lang={lang}
            installPrompt={installPrompt && !standalone && !installDismissed}
            onInstall={installApp}
            onDismissInstall={() => setInstallDismissed(true)}
          />
        )}
        {screen === "stats" && <StatsScreen stats={stats} t={t} lang={lang} />}
        {screen === "settings" && (
          <SettingsScreen
            ref={settingsScreenRef}
            settings={settings}
            updateSettings={updateSettings}
            t={t}
            lang={lang}
            user={user}
            googleConfigured={googleConfigured}
            syncState={syncState}
            authReady={authReady}
            onSignIn={signIn}
            onSignOut={signOut}
            notifPermission={notifPermission}
            onRequestNotifications={requestNotifications}
            pushReady={Boolean(pushSub) && notifPermission === "granted"}
            onTestPush={sendTestPush}
            installPrompt={installPrompt}
            onInstall={installApp}
            standalone={standalone}
          />
        )}
      </main>

      <nav className="bottomnav" aria-label={t("app.name")}>
        <div className="bottomnav-inner">
          <button
            type="button"
            className="nav-item"
            data-active={screen === "timer"}
            aria-current={screen === "timer" ? "page" : undefined}
            onClick={() => goToScreen("timer")}
          >
            <IconTimer />
            {t("nav.timer")}
          </button>
          <button
            type="button"
            className="nav-item"
            data-active={screen === "stats"}
            aria-current={screen === "stats" ? "page" : undefined}
            onClick={() => goToScreen("stats")}
          >
            <IconChart />
            {t("nav.stats")}
          </button>
          <button
            type="button"
            className="nav-item"
            data-active={screen === "settings"}
            aria-current={screen === "settings" ? "page" : undefined}
            onClick={() => goToScreen("settings")}
          >
            <IconSliders />
            {t("nav.settings")}
          </button>
        </div>
      </nav>

      {alarm && (
        <div className="alarm-overlay" role="alertdialog" aria-modal="true" aria-label={t("alarm.stop")}>
          <div className="alarm-card">
            <div className="alarm-bell" aria-hidden="true">
              <IconBell size={34} />
            </div>
            <h2 className="alarm-title">{alarm.type === "focus" ? t("notif.focusTitle") : t("notif.breakTitle")}</h2>
            <p className="alarm-body">{alarm.type === "focus" ? t("notif.focusBody") : t("notif.breakBody")}</p>
            <div className="alarm-actions">
              <button type="button" className="btn-primary alarm-btn" onClick={dismissAlarm}>
                {t("alarm.stop")}
              </button>
              <button type="button" className="btn-ghost alarm-btn" onClick={snoozeAlarm}>
                {t("alarm.snooze")}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
