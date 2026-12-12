"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { durationFor } from "../lib/settings";

const STORAGE_KEY = "fokus.timer.v2";
const MODES = ["focus", "short", "long"];

function readStoredTimer() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !MODES.includes(data.mode)) return null;
    return data;
  } catch {
    return null;
  }
}

function writeStoredTimer(payload) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

export function usePomodoro(settings, onComplete, hooks = {}) {
  const [mode, setMode] = useState("focus");
  const [status, setStatus] = useState("idle"); // idle | running | paused
  const [remaining, setRemaining] = useState(() => durationFor(settings, "focus") * 60000);
  const [runTotal, setRunTotal] = useState(() => durationFor(settings, "focus") * 60000);
  const [endAt, setEndAt] = useState(null);
  const [cycle, setCycle] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [hydrated, setHydrated] = useState(false);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  // hooks.onSchedule({mode, endAt}) when a session starts or auto-starts;
  // hooks.onCancel() on every explicit stop (pause/reset/skip/switch).
  const hooksRef = useRef(hooks);
  hooksRef.current = hooks;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const cycleRef = useRef(cycle);
  cycleRef.current = cycle;
  const remainingRef = useRef(remaining);
  remainingRef.current = remaining;
  const handledEndRef = useRef(null);

  // Restore a timer that was running before a reload or an app restart.
  useEffect(() => {
    const stored = readStoredTimer();
    if (stored) {
      const duration = durationFor(settingsRef.current, stored.mode) * 60000;
      setMode(stored.mode);
      setCycle(Math.max(0, Number(stored.cycle) || 0));
      setRunTotal(duration);
      if (stored.status === "running" && Number(stored.endAt) > 0) {
        const end = Number(stored.endAt);
        setEndAt(end);
        setRemaining(Math.max(0, end - Date.now()));
        setStatus("running");
        handledEndRef.current = null;
      } else if (stored.status === "paused" && Number.isFinite(Number(stored.remaining))) {
        setRemaining(Math.min(duration, Math.max(0, Number(stored.remaining))));
        setStatus("paused");
      } else {
        setRemaining(duration);
        setStatus("idle");
      }
    }
    setHydrated(true);
  }, []);

  // Keep an idle timer in sync when the durations or the selected mode change.
  useEffect(() => {
    if (!hydrated || status !== "idle") return;
    const duration = durationFor(settings, mode) * 60000;
    setRemaining(duration);
    setRunTotal(duration);
  }, [hydrated, status, mode, settings.focus, settings.shortBreak, settings.longBreak]);

  // Tick while running.
  useEffect(() => {
    if (status !== "running") return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 250);
    const onVisible = () => setNow(Date.now());
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [status]);

  const remainingMs = status === "running" ? Math.max(0, (endAt || 0) - now) : remaining;
  const totalMs = Math.max(1, status === "idle" ? durationFor(settings, mode) * 60000 : runTotal);
  const progress = Math.min(1, Math.max(0, 1 - remainingMs / totalMs));

  const goTo = useCallback((nextMode, autoStart) => {
    const current = settingsRef.current;
    const duration = durationFor(current, nextMode) * 60000;
    setMode(nextMode);
    setRunTotal(duration);
    handledEndRef.current = null;
    if (autoStart) {
      const end = Date.now() + duration;
      setEndAt(end);
      setRemaining(duration);
      setStatus("running");
      hooksRef.current.onSchedule?.({ mode: nextMode, endAt: end });
    } else {
      setEndAt(null);
      setRemaining(duration);
      setStatus("idle");
      // Natural completion that does not auto-start: the event that just fired
      // must still be pushed, so no onCancel here.
    }
  }, []);

  // Natural completion of a focus or break period.
  useEffect(() => {
    if (status !== "running" || !endAt || now < endAt) return;
    if (handledEndRef.current === endAt) return;
    handledEndRef.current = endAt;

    const currentSettings = settingsRef.current;
    const currentMode = modeRef.current;
    const interval = currentSettings.longBreakInterval;

    if (currentMode === "focus") {
      const completed = cycleRef.current + 1;
      setCycle(completed);
      const nextMode = completed % interval === 0 ? "long" : "short";
      onCompleteRef.current?.({
        type: "focus",
        nextMode,
        minutes: currentSettings.focus,
        sessionNumber: completed,
      });
      goTo(nextMode, currentSettings.autoStartBreaks);
    } else {
      if (currentMode === "long") setCycle(0);
      onCompleteRef.current?.({
        type: "break",
        nextMode: "focus",
        minutes: durationFor(currentSettings, currentMode),
        sessionNumber: cycleRef.current,
      });
      goTo("focus", currentSettings.autoStartFocus);
    }
  }, [status, endAt, now, goTo]);

  const start = useCallback(() => {
    const current = settingsRef.current;
    if (status === "running") return;
    const duration = durationFor(current, modeRef.current) * 60000;
    const msLeft = status === "paused" ? Math.min(Math.max(0, remainingRef.current), duration) : duration;
    handledEndRef.current = null;
    setRunTotal(duration);
    setRemaining(msLeft);
    const end = Date.now() + msLeft;
    setEndAt(end);
    setNow(Date.now());
    setStatus("running");
    hooksRef.current.onSchedule?.({ mode: modeRef.current, endAt: end });
  }, [status]);

  const pause = useCallback(() => {
    if (status !== "running" || !endAt) return;
    setRemaining(Math.max(0, endAt - Date.now()));
    setEndAt(null);
    setStatus("paused");
    hooksRef.current.onCancel?.();
  }, [status, endAt]);

  const reset = useCallback(() => {
    const current = settingsRef.current;
    const duration = durationFor(current, modeRef.current) * 60000;
    handledEndRef.current = null;
    setEndAt(null);
    setRemaining(duration);
    setRunTotal(duration);
    setStatus("idle");
    hooksRef.current.onCancel?.();
  }, []);

  const skip = useCallback(() => {
    const current = settingsRef.current;
    const currentMode = modeRef.current;
    let nextMode = "focus";
    if (currentMode === "focus") nextMode = "short";
    else {
      nextMode = "focus";
      if (currentMode === "long") setCycle(0);
    }
    const duration = durationFor(current, nextMode) * 60000;
    handledEndRef.current = null;
    setMode(nextMode);
    setEndAt(null);
    setRemaining(duration);
    setRunTotal(duration);
    setStatus("idle");
    hooksRef.current.onCancel?.();
  }, []);

  const chooseMode = useCallback((nextMode) => {
    if (!MODES.includes(nextMode) || nextMode === modeRef.current) return;
    const duration = durationFor(settingsRef.current, nextMode) * 60000;
    handledEndRef.current = null;
    setMode(nextMode);
    setEndAt(null);
    setRemaining(duration);
    setRunTotal(duration);
    setStatus("idle");
    hooksRef.current.onCancel?.();
  }, []);

  const toggle = useCallback(() => {
    if (status === "running") pause();
    else start();
  }, [status, start, pause]);

  // Persist only the pieces that matter; while running the end timestamp is enough.
  useEffect(() => {
    if (!hydrated) return;
    writeStoredTimer({
      mode,
      status,
      cycle,
      endAt: status === "running" ? endAt : null,
      remaining: status === "running" ? 0 : Math.round(remaining),
    });
  }, [hydrated, mode, status, cycle, endAt, remaining]);

  return {
    mode,
    status,
    cycle,
    remainingMs,
    totalMs,
    progress,
    hydrated,
    start,
    pause,
    reset,
    skip,
    chooseMode,
    toggle,
    setMode: chooseMode,
  };
}
