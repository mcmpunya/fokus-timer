"use client";

import { forwardRef, useRef } from "react";
import { DEFAULT_SETTINGS, SOUND_OPTIONS } from "../lib/settings";
import { formatMinutes } from "../lib/storage";
import {
  IconCheck,
  IconClose,
  IconCloud,
  IconDownload,
  IconGoogle,
  IconLogOut,
  IconUser,
  IconVolume,
} from "./Icons";

function Stepper({ value, min, max, step, unit, onChange, label }) {
  const decrease = () => onChange(Math.max(min, value - step));
  const increase = () => onChange(Math.min(max, value + step));
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" className="stepper-btn" onClick={decrease} disabled={value <= min} aria-label={`${label} −`}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M5 12h14" />
        </svg>
      </button>
      <span className="stepper-value">
        {value}
        <small>{unit}</small>
      </span>
      <button type="button" className="stepper-btn" onClick={increase} disabled={value >= max} aria-label={`${label} +`}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </div>
  );
}

function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      className="toggle"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
    />
  );
}

function Segmented({ value, options, onChange, label }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          data-active={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function SoundOptions({ value, onChange, t }) {
  return (
    <div className="segmented wide" role="group" aria-label={t("settings.sound")}>
      {SOUND_OPTIONS.map((sound) => (
        <button key={sound} type="button" data-active={value === sound} onClick={() => onChange(sound)}>
          {t(`sound.${sound}`)}
        </button>
      ))}
    </div>
  );
}

const SettingsScreen = forwardRef(function SettingsScreen(
  { settings, updateSettings, t, lang, user, googleConfigured, syncState, authReady, onSignIn, onSignOut, notifPermission, onRequestNotifications, pushReady, onTestPush, installPrompt, onInstall, standalone },
  ref
) {
  const accountRef = useRef(null);
  const volumePercent = Math.round(settings.volume * 100);

  return (
    <section className="screen" ref={ref}>
      <header className="screen-head">
        <h1 className="screen-title">{t("settings.title")}</h1>
        <p className="screen-sub">{t("app.tagline")}</p>
      </header>

      <div className="settings-group">
        <h3 className="group-title">{t("settings.timer")}</h3>
        <div className="settings-card">
          <div className="setting-row">
            <span className="setting-label">{t("settings.focusLength")}</span>
            <Stepper
              value={settings.focus}
              min={5}
              max={90}
              step={5}
              unit={t("common.min")}
              onChange={(value) => updateSettings({ focus: value })}
              label={t("settings.focusLength")}
            />
          </div>
          <div className="setting-row">
            <span className="setting-label">{t("settings.shortBreak")}</span>
            <Stepper
              value={settings.shortBreak}
              min={1}
              max={30}
              step={1}
              unit={t("common.min")}
              onChange={(value) => updateSettings({ shortBreak: value })}
              label={t("settings.shortBreak")}
            />
          </div>
          <div className="setting-row">
            <span className="setting-label">{t("settings.longBreak")}</span>
            <Stepper
              value={settings.longBreak}
              min={5}
              max={60}
              step={5}
              unit={t("common.min")}
              onChange={(value) => updateSettings({ longBreak: value })}
              label={t("settings.longBreak")}
            />
          </div>
          <div className="setting-row">
            <span className="setting-label">
              {t("settings.longBreakEvery")}
              <span className="setting-help">
                {t("settings.longBreakEvery")} {settings.longBreakInterval} {t("settings.sessions")}
              </span>
            </span>
            <Stepper
              value={settings.longBreakInterval}
              min={2}
              max={8}
              step={1}
              unit={t("settings.sessions")}
              onChange={(value) => updateSettings({ longBreakInterval: value })}
              label={t("settings.longBreakEvery")}
            />
          </div>
        </div>
      </div>

      <div className="settings-group">
        <h3 className="group-title">{t("settings.automation")}</h3>
        <div className="settings-card">
          <div className="setting-row">
            <span>
              <span className="setting-label">{t("settings.autoStartBreaks")}</span>
              <span className="setting-help" style={{ display: "block" }}>
                {t("settings.autoHint")}
              </span>
            </span>
            <Toggle
              checked={settings.autoStartBreaks}
              onChange={(value) => updateSettings({ autoStartBreaks: value })}
              label={t("settings.autoStartBreaks")}
            />
          </div>
          <div className="setting-row">
            <span className="setting-label">{t("settings.autoStartFocus")}</span>
            <Toggle
              checked={settings.autoStartFocus}
              onChange={(value) => updateSettings({ autoStartFocus: value })}
              label={t("settings.autoStartFocus")}
            />
          </div>
        </div>
      </div>

      <div className="settings-group">
        <h3 className="group-title">{t("settings.sound")}</h3>
        <div className="settings-card">
          <div className="setting-stack">
            <div className="setting-stack-head">
              <span className="setting-label">{t("settings.sound")}</span>
              <button
                type="button"
                className="sound-test"
                onClick={() => {
                  if (typeof window !== "undefined") {
                    import("../lib/sound").then((mod) => mod.playSound(settings.sound, settings.volume));
                  }
                }}
                disabled={settings.sound === "none"}
                style={settings.sound === "none" ? { opacity: 0.45 } : undefined}
              >
                <IconVolume size={15} />
                {t("settings.soundTest")}
              </button>
            </div>
            <SoundOptions value={settings.sound} onChange={(sound) => updateSettings({ sound })} t={t} />
          </div>
          <div className="setting-row">
            <span className="setting-label">{t("settings.volume")}</span>
            <div className="range-row" style={{ marginTop: 0, flex: 1, maxWidth: 190, justifyContent: "flex-end" }}>
              <input
                className="range"
                type="range"
                min={0}
                max={100}
                step={5}
                value={volumePercent}
                onChange={(event) => updateSettings({ volume: Number(event.target.value) / 100 })}
                aria-label={t("settings.volume")}
                disabled={settings.sound === "none"}
              />
              <span className="range-value">{volumePercent}%</span>
            </div>
          </div>
        </div>
      </div>

      <div className="settings-group">
        <h3 className="group-title">{t("settings.notifications")}</h3>
        <div className="settings-card">
          <div className="setting-row">
            <span>
              <span className="setting-label">{t("settings.notifications")}</span>
              <span className="setting-help" style={{ display: "block" }}>
                {notifPermission === "denied" ? t("settings.notifBlocked") : t("settings.notifHint")}
              </span>
            </span>
            <Toggle
              checked={settings.notifications}
              onChange={(value) => {
                if (value) onRequestNotifications();
                else updateSettings({ notifications: false });
              }}
              label={t("settings.notifications")}
            />
          </div>
          <div className="setting-row">
            <span>
              <span className="setting-label">{t("settings.testPush")}</span>
              <span className="setting-help" style={{ display: "block" }}>
                {notifPermission === "denied"
                  ? t("settings.notifBlocked")
                  : pushReady
                    ? t("settings.testPushHint")
                    : t("settings.testPushNeedsOn")}
              </span>
            </span>
            <button
              type="button"
              className="btn-ghost"
              onClick={onTestPush}
              disabled={notifPermission === "denied"}
            >
              {t("settings.testPush")}
            </button>
          </div>
          <div className="setting-row">
            <span>
              <span className="setting-label">{t("settings.alarmRepeat")}</span>
              <span className="setting-help" style={{ display: "block" }}>
                {t("settings.alarmRepeatHint")}
              </span>
            </span>
            <Toggle
              checked={settings.alarmRepeat}
              onChange={(alarmRepeat) => updateSettings({ alarmRepeat })}
              label={t("settings.alarmRepeat")}
            />
          </div>
        </div>
      </div>

      <div className="settings-group">
        <h3 className="group-title">{t("settings.appearance")}</h3>
        <div className="settings-card">
          <div className="setting-row">
            <span className="setting-label">{t("settings.language")}</span>
            <Segmented
              value={settings.language}
              options={[
                { value: "en", label: "English" },
                { value: "ms", label: "Bahasa Melayu" },
              ]}
              onChange={(language) => updateSettings({ language })}
              label={t("settings.language")}
            />
          </div>
          <div className="setting-row">
            <span className="setting-label">{t("settings.theme")}</span>
            <Segmented
              value={settings.theme}
              options={[
                { value: "light", label: t("settings.light") },
                { value: "dark", label: t("settings.dark") },
                { value: "system", label: t("settings.system") },
              ]}
              onChange={(theme) => updateSettings({ theme })}
              label={t("settings.theme")}
            />
          </div>
        </div>
      </div>

      <div className="settings-group" id="account-group" ref={accountRef}>
        <h3 className="group-title">{t("settings.account")}</h3>
        <div className="settings-card">
          {user ? (
            <>
              <div className="account-user">
                <div className="account-avatar">
                  {user.picture ? (
                    <img src={user.picture} alt="" referrerPolicy="no-referrer" />
                  ) : (
                    <span className="avatar-fallback">{(user.name || "F").slice(0, 1).toUpperCase()}</span>
                  )}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="account-name">
                    {user.name}
                    {user.provider === "demo" && <span className="badge">{t("settings.demoBadge")}</span>}
                  </div>
                  <div className="account-email">{user.email}</div>
                </div>
              </div>
              <div className="account-status">
                <IconCloud size={16} />
                <span>
                  {user.provider === "demo" ? t("settings.demoHint") : t("settings.syncHint")}
                  {syncState === "syncing" && (
                    <span className="sync-chip" style={{ marginLeft: 8 }}>
                      {t("settings.syncing")}
                    </span>
                  )}
                  {syncState === "synced" && (
                    <span className="sync-chip" style={{ marginLeft: 8 }}>
                      <IconCheck size={13} />
                      {t("settings.synced")}
                    </span>
                  )}
                  {syncState === "offline" && (
                    <span className="sync-chip" style={{ marginLeft: 8, color: "var(--muted)" }}>
                      {t("settings.savedDevice")}
                    </span>
                  )}
                </span>
              </div>
              <div className="account-actions">
                <button type="button" className="btn-ghost" onClick={onSignOut}>
                  <IconLogOut size={17} />
                  {t("settings.signOut")}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="account-hint">
                <strong>{t("settings.signInHint")}</strong>
                <div style={{ marginTop: 6 }}>{t("settings.syncHint")}</div>
                {googleConfigured ? (
                  <a className="google-btn" href="/api/auth/google">
                    <IconGoogle />
                    {t("settings.google")}
                  </a>
                ) : (
                  <button type="button" className="google-btn" onClick={onSignIn} disabled={!authReady}>
                    <IconGoogle />
                    {t("settings.google")}
                  </button>
                )}
              </div>
              {!googleConfigured && (
                <div className="demo-box">
                  <strong>{t("settings.googleUnavailable")}</strong>
                  {t("settings.demoNote")}
                  <div>
                    <button type="button" onClick={onSignIn}>
                      {t("settings.useDemo")}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {(installPrompt || standalone) && (
        <div className="settings-group">
          <h3 className="group-title">{t("settings.install")}</h3>
          <div className="settings-card">
            <div className="setting-row">
              <span>
                <span className="setting-label">{standalone ? t("settings.installed") : t("settings.install")}</span>
                <span className="setting-help" style={{ display: "block" }}>
                  {t("settings.installHint")}
                </span>
              </span>
              {installPrompt && !standalone ? (
                <button type="button" className="btn-primary" style={{ height: 40, padding: "0 16px", flex: "none" }} onClick={onInstall}>
                  <IconDownload size={16} />
                  {t("install.action")}
                </button>
              ) : (
                <span style={{ color: "var(--break)" }}>
                  <IconCheck size={18} />
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="settings-group">
        <h3 className="group-title">{t("settings.about")}</h3>
        <div className="settings-card about-card">
          <div className="about-brand">
            <span className="brand-mark" style={{ width: 26, height: 26, borderRadius: 9 }} />
            <strong>{t("app.name")}</strong>
          </div>
          <p className="about-text">{t("settings.aboutText")}</p>
          <div className="version">
            <span>{t("settings.version")} 1.0.0</span>
            <span>PWA</span>
          </div>
        </div>
      </div>
    </section>
  );
});

export default SettingsScreen;
