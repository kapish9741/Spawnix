"use client";

import React from "react";

interface StreamAnalyticsProps {
  user: any;
  token: string | null;
  stats: any;
  onRefresh: () => void;
}

const STAT_CARDS = [
  { key: "totalStreams",       label: "Total Streams",    icon: "📡", format: (v: number) => String(v) },
  { key: "totalHoursStreamed", label: "Hours Streamed",   icon: "⏱️",  format: (v: number) => `${v}h` },
  { key: "totalViews",         label: "Total Views",      icon: "👁️",  format: (v: number) => v >= 1000 ? `${(v / 1000).toFixed(1)}K` : String(v) },
  { key: "peakViewers",        label: "Peak Viewers",     icon: "📈", format: (v: number) => String(v) },
  { key: "followerCount",      label: "Followers",        icon: "❤️",  format: (v: number) => v >= 1000 ? `${(v / 1000).toFixed(1)}K` : String(v) },
];

export function StreamAnalytics({ stats, onRefresh }: StreamAnalyticsProps) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem", animation: "slide-up 0.3s ease" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h1 style={{ fontSize: "1.6rem", fontWeight: 800, letterSpacing: "-0.03em", marginBottom: "0.25rem" }}>
            📊 Analytics
          </h1>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.875rem" }}>
            Your lifetime stream performance at a glance
          </p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={onRefresh}>
          ↻ Refresh
        </button>
      </div>

      {/* Stat Cards Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "1rem" }}>
        {STAT_CARDS.map(({ key, label, icon, format }) => (
          <div key={key} className="stat-card">
            <span className="stat-card-icon">{icon}</span>
            <span className="stat-card-value">
              {stats ? format(stats[key] ?? 0) : "—"}
            </span>
            <span className="stat-card-label">{label}</span>
          </div>
        ))}
      </div>

      {/* Placeholder charts */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.5rem" }}>
        <div className="card">
          <h2 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "1rem" }}>Viewer Trend</h2>
          <div style={{
            height: 140,
            background: "var(--bg-subtle)",
            borderRadius: "var(--radius-md)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            border: "1px dashed var(--border-subtle)",
          }}>
            {stats && stats.totalStreams > 0 ? (
              <SimpleBars values={generateMockBars(stats.totalStreams)} />
            ) : (
              <span style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>
                No stream data yet
              </span>
            )}
          </div>
        </div>

        <div className="card">
          <h2 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "1rem" }}>Category Breakdown</h2>
          <div style={{
            height: 140,
            background: "var(--bg-subtle)",
            borderRadius: "var(--radius-md)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            border: "1px dashed var(--border-subtle)",
          }}>
            <span style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>
              More data needed
            </span>
          </div>
        </div>
      </div>

      {/* Tips */}
      <div className="card" style={{ borderColor: "var(--accent-red-border)", background: "var(--accent-red-dim)" }}>
        <h2 style={{ fontSize: "0.95rem", fontWeight: 700, marginBottom: "0.85rem", color: "var(--accent-red-bright)" }}>
          💡 Growth Tips
        </h2>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.85rem" }}>
          {[
            { icon: "📅", tip: "Stream consistently — same days, same times." },
            { icon: "💬", tip: "Engage chat, read names, react to messages." },
            { icon: "🎯", tip: "Niche down — be the best at one category." },
            { icon: "🖼️", tip: "Eye-catching thumbnails increase click-through." },
          ].map(({ icon, tip }) => (
            <div key={tip} style={{ display: "flex", gap: "0.6rem", alignItems: "flex-start" }}>
              <span style={{ fontSize: "1rem", flexShrink: 0 }}>{icon}</span>
              <span style={{ fontSize: "0.8rem", color: "var(--text-secondary)", lineHeight: 1.5 }}>{tip}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Generates plausible-looking bar heights based on totalStreams */
function generateMockBars(total: number): number[] {
  const bars = Math.min(total + 2, 12);
  return Array.from({ length: bars }, (_, i) => {
    const base = 20 + Math.sin(i * 1.2) * 30;
    return Math.max(10, Math.min(100, base + (i === bars - 1 ? 40 : 0)));
  });
}

function SimpleBars({ values }: { values: number[] }) {
  const max = Math.max(...values, 1);
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: "4px", padding: "0.5rem 1rem", height: "100%", width: "100%" }}>
      {values.map((v, i) => (
        <div
          key={i}
          style={{
            flex: 1,
            height: `${(v / max) * 80}%`,
            borderRadius: "3px 3px 0 0",
            background: i === values.length - 1
              ? "linear-gradient(180deg, var(--accent-red-bright) 0%, var(--accent-red) 100%)"
              : "var(--border-hover)",
            opacity: 0.8 + (i / values.length) * 0.2,
            minHeight: 4,
          }}
        />
      ))}
    </div>
  );
}
