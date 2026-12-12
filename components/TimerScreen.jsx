"use client";

import { IconPause, IconPlay, IconReset, IconSkip, IconDownload, IconClose } from "./Icons";

const RADIUS = 86;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function formatTime(ms) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export default function TimerScreen({ timer, settings, t, lang, installPrompt, onInstall, onDismissInstall }) {
  const { mode, status, cycle, remainingMs, progress } = timer;
  const interval = settings.longBreakInterval;
  const modeLabel = t(`mode.${mode}`);
  const running = status === "running";
  const paused = status === "paused";

  const sessionNumber = Math.min(cycle + 1, interval);
  const sub = paused
    ? t("timer.paused")
    : mode === "focus"
      ? `${t("timer.session")} ${sessionNumber} ${t("timer.of")} ${interval}`
      : `${t("timer.next")}: ${t("mode.focus")}`;

  const hint = running
    ? mode === "focus"
      ? t("timer.streakHint")
      : t("timer.breakHint")
    : paused
      ? t("timer.paused")
      : mode === "focus"
        ? t("timer.focusHint")
        : t("timer.breakHint");

  return (
    <section className="screen timer-screen">
      <div className="mode-switch" role="tablist" aria-label={t("nav.timer")}>
        {["focus", "short", "long"].map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            data-active={mode === value}
            className="mode-tab"
            onClick={() => timer.chooseMode(value)}
          >
            {t(`mode.${value}`)}
          </button>
        ))}
      </div>

      <div className="timer-card" data-mode={mode} data-running={running}>
        <div className="ring-wrap">
          <div className="ring-glow" aria-hidden="true" />
          <svg className="ring-svg" viewBox="0 0 200 200" aria-hidden="true">
            <defs>
              <linearGradient id="ring-focus" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="var(--accent-deep)" />
                <stop offset="100%" stopColor="var(--accent)" />
              </linearGradient>
              <linearGradient id="ring-short" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="var(--break)" />
                <stop offset="100%" stopColor="color-mix(in srgb, var(--break) 60%, #ffffff)" />
              </linearGradient>
              <linearGradient id="ring-long" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="var(--long)" />
                <stop offset="100%" stopColor="color-mix(in srgb, var(--long) 55%, #ffffff)" />
              </linearGradient>
            </defs>
            <circle className="ring-track" cx="100" cy="100" r={RADIUS} />
            <circle
              className="ring-progress"
              cx="100"
              cy="100"
              r={RADIUS}
              stroke={`url(#ring-${mode})`}
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE * (1 - progress)}
            />
          </svg>
          <div className="ring-center">
            <div className="ring-mode">
              <span className="dot" aria-hidden="true" />
              {modeLabel}
            </div>
            <div className="time" role="timer" aria-live="off">
              {formatTime(remainingMs)}
            </div>
            <div className={`ring-sub${paused ? " is-paused" : ""}`}>{sub}</div>
          </div>
        </div>

        <div className="session-dots" aria-hidden="true">
          {Array.from({ length: interval }).map((_, index) => (
            <span key={index} className={`session-dot${index < Math.min(cycle, interval) ? " filled" : ""}`} />
          ))}
        </div>

        <div className="timer-controls">
          <button type="button" className="control-btn" onClick={timer.reset} aria-label={t("timer.reset")} title={t("timer.reset")}>
            <IconReset />
          </button>
          <button
            type="button"
            className="main-btn"
            data-running={running}
            onClick={timer.toggle}
            aria-label={running ? t("timer.pause") : status === "paused" ? t("timer.resume") : t("timer.start")}
          >
            {running ? <IconPause size={21} /> : <IconPlay size={21} />}
            {running ? t("timer.pause") : status === "paused" ? t("timer.resume") : t("timer.start")}
          </button>
          <button type="button" className="control-btn" onClick={timer.skip} aria-label={t("timer.skip")} title={t("timer.skip")}>
            <IconSkip />
          </button>
        </div>
      </div>

      <p className="timer-hint">{hint}</p>

      {installPrompt && (
        <div className="install-banner">
          <div className="install-icon">
            <IconDownload size={19} />
          </div>
          <div className="install-text">
            <strong>{t("install.title")}</strong>
            <span>{t("install.body")}</span>
          </div>
          <div className="install-actions">
            <button type="button" className="install-btn" onClick={onInstall}>
              {t("install.action")}
            </button>
            <button type="button" className="install-close" onClick={onDismissInstall} aria-label={t("install.later")}>
              <IconClose />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
