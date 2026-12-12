"use client";

import { IconFlame, IconTimer, IconSpark } from "./Icons";
import { deriveStats, formatMinutes, formatDateKey } from "../lib/storage";

export default function StatsScreen({ stats, t, lang }) {
  const data = deriveStats(stats, lang);
  const todayLabel = new Intl.DateTimeFormat(lang === "ms" ? "ms-MY" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());
  const maxValue = Math.max(1, ...data.last7.map((day) => day.minutes));

  return (
    <section className="screen">
      <header className="screen-head">
        <h1 className="screen-title">{t("stats.title")}</h1>
        <p className="screen-sub">{t("stats.subtitle")}</p>
      </header>

      <div className="hero-card">
        <div className="hero-top">
          <span className="hero-label">{t("stats.today")}</span>
          <span className="hero-date">{todayLabel}</span>
        </div>
        <div className="hero-big">
          <span className="hero-number">{data.today.focusMinutes}</span>
          <span className="hero-unit">{t("stats.minutes")}</span>
        </div>
        <div className="hero-meta">
          <span>
            {data.today.sessions} {t("stats.sessionsShort")} {t("stats.today").toLowerCase()}
          </span>
          <span>
            <IconFlame size={14} />
            {data.streak} {t("stats.days")}
          </span>
        </div>
      </div>

      <div className="mini-grid">
        <div className="mini-card">
          <div className="mini-top">
            <span className="mini-label">{t("stats.streak")}</span>
            <span className="mini-icon">
              <IconFlame size={18} />
            </span>
          </div>
          <div className="mini-value">
            {data.streak}
            <small>{t("stats.days")}</small>
          </div>
        </div>
        <div className="mini-card">
          <div className="mini-top">
            <span className="mini-label">{t("stats.sessions")}</span>
            <span className="mini-icon">
              <IconTimer size={18} />
            </span>
          </div>
          <div className="mini-value">
            {data.today.sessions}
            <small>{t("stats.today").toLowerCase()}</small>
          </div>
        </div>
      </div>

      <div className="card chart-card">
        <div className="chart-head">
          <span className="chart-title">{t("stats.last7")}</span>
          <span className="chart-avg">
            {t("stats.average")} {formatMinutes(data.averageMinutes, lang)}
          </span>
        </div>
        <div className="chart">
          {data.last7.map((day, index) => (
            <div className={`bar-col${day.today ? " today" : ""}`} key={day.key}>
              <div className="bar-track">
                <div
                  className={`bar${day.minutes > 0 ? " has-value" : ""}${day.today ? " today" : ""}`}
                  style={{ height: `${Math.max(5, (day.minutes / maxValue) * 100)}%`, animationDelay: `${index * 45}ms` }}
                  title={`${day.label}: ${formatMinutes(day.minutes, lang)}`}
                />
              </div>
              <span className="bar-label">{day.label}</span>
            </div>
          ))}
        </div>
      </div>

      {data.hasSessions ? (
        <div className="card total-card">
          <div className="total-row">
            <span className="total-label">
              <IconTimer size={17} />
              {t("stats.totalFocus")}
            </span>
            <span className="total-value">{formatMinutes(data.totalMinutes, lang)}</span>
          </div>
          <div className="total-row">
            <span className="total-label">
              <IconSpark size={17} />
              {t("stats.totalSessions")}
            </span>
            <span className="total-value">
              {data.totalSessions} {t("stats.sessionsShort")}
            </span>
          </div>
          <div className="total-row">
            <span className="total-label">
              <IconFlame size={17} />
              {t("stats.bestDay")}
            </span>
            <span className="total-value">
              {data.best ? `${formatDateKey(data.best.date, lang)} · ${formatMinutes(data.best.minutes, lang)}` : "—"}
            </span>
          </div>
        </div>
      ) : (
        <div className="empty-note">
          <IconSpark size={18} />
          <span>{t("stats.emptyHint")}</span>
        </div>
      )}
    </section>
  );
}
