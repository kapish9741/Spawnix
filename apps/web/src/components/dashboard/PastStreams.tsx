"use client";

import React, { useState, useEffect, useCallback } from "react";
import { api } from "../../lib/api";

const CATEGORY_MAP: Record<string, { label: string; icon: string }> = {
  GAMING:        { label: "Gaming",       icon: "🎮" },
  ASMR:          { label: "ASMR",          icon: "🎧" },
  IRL:           { label: "IRL",            icon: "📷" },
  MUSIC:         { label: "Music",         icon: "🎵" },
  SPORTS:        { label: "Sports",        icon: "⚽" },
  CREATIVE:      { label: "Creative",      icon: "🎨" },
  TALK:          { label: "Talk Show",     icon: "🎙️" },
  EDUCATION:     { label: "Education",     icon: "📚" },
  COOKING:       { label: "Cooking",       icon: "🍳" },
  TRAVEL:        { label: "Travel",        icon: "✈️" },
  TECH:          { label: "Technology",    icon: "💻" },
  JUST_CHATTING: { label: "Just Chatting", icon: "💬" },
};

interface PastStreamsProps {
  user: any;
  token: string | null;
}

export function PastStreams({ token }: PastStreamsProps) {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [loadingMore, setLoadingMore] = useState(false);

  const loadPastStreams = useCallback(async (cursor?: string) => {
    if (!token) return;
    if (!cursor) setLoading(true);
    else setLoadingMore(true);

    const res = await api.dashboard.getPastStreams(token, cursor);

    if (!cursor) setLoading(false);
    else setLoadingMore(false);

    if (res.success && res.data) {
      setNextCursor(res.data.nextCursor);
      if (cursor) {
        setItems((prev) => [...prev, ...(res.data?.items ?? [])]);
      } else {
        setItems(res.data.items ?? []);
      }
    }
  }, [token]);

  useEffect(() => { loadPastStreams(); }, [loadPastStreams]);

  const formatDuration = (secs: number) => {
    if (!secs) return "—";
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  const formatDate = (d: string | Date) => {
    const dt = new Date(d);
    return dt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem", animation: "slide-up 0.3s ease" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h1 style={{ fontSize: "1.6rem", fontWeight: 800, letterSpacing: "-0.03em", marginBottom: "0.25rem" }}>
            🗂️ Stream History
          </h1>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.875rem" }}>
            All your past broadcasts — {items.length} streams
          </p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={() => loadPastStreams()}>
          ↻ Refresh
        </button>
      </div>

      {/* Summary stats bar */}
      {items.length > 0 && (
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, 1fr)",
          gap: "0.75rem",
        }}>
          {[
            { label: "Streams", value: items.length },
            { label: "Total Duration", value: formatDuration(items.reduce((s, i) => s + i.durationSeconds, 0)) },
            { label: "Total Views",    value: items.reduce((s, i) => s + i.totalViews, 0) },
            { label: "Peak Viewers",   value: Math.max(...items.map((i) => i.peakViewers)) },
          ].map(({ label, value }) => (
            <div key={label} style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-md)",
              padding: "0.85rem 1rem",
              textAlign: "center",
            }}>
              <div style={{ fontSize: "1.3rem", fontWeight: 800, color: "var(--text-primary)", lineHeight: 1 }}>{value}</div>
              <div style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.04em", marginTop: "0.3rem" }}>{label}</div>
            </div>
          ))}
        </div>
      )}

      {/* Stream list */}
      {loading ? (
        <div className="card" style={{ textAlign: "center", padding: "2.5rem", color: "var(--text-muted)" }}>
          Loading stream history...
        </div>
      ) : items.length === 0 ? (
        <div className="card" style={{ textAlign: "center", padding: "4rem 2rem" }}>
          <div style={{ fontSize: "3.5rem", marginBottom: "1rem" }}>📭</div>
          <div style={{ fontWeight: 700, fontSize: "1.1rem", marginBottom: "0.5rem" }}>No past streams yet</div>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.875rem", maxWidth: 380, margin: "0 auto" }}>
            Once you go live and end a stream, it will appear here with full stats.
          </p>
        </div>
      ) : (
        <>
          {/* Table Header */}
          <div style={{
            display: "grid",
            gridTemplateColumns: "64px 1fr 120px 80px 80px 80px",
            gap: "0.75rem",
            padding: "0 1rem",
            alignItems: "center",
          }}>
            {["", "Stream", "Category", "Duration", "Views", "Peak"].map((h) => (
              <span key={h} style={{ fontSize: "0.72rem", fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                {h}
              </span>
            ))}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
            {items.map((stream) => {
              const cat = CATEGORY_MAP[stream.streamCategory] || { label: "Other", icon: "📺" };
              return (
                <div key={stream.id} className="stream-history-row" style={{
                  gridTemplateColumns: "64px 1fr 120px 80px 80px 80px",
                }}>
                  {/* Thumbnail */}
                  <div className="stream-thumb">
                    {stream.thumbnailUrl ? (
                      <img
                        src={stream.thumbnailUrl}
                        alt={stream.title}
                        style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: "var(--radius-sm)" }}
                        onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                      />
                    ) : (
                      <span style={{ fontSize: "1.25rem" }}>{cat.icon}</span>
                    )}
                  </div>

                  {/* Title + Date */}
                  <div style={{ minWidth: 0 }}>
                    <div style={{
                      fontWeight: 600, fontSize: "0.875rem",
                      overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                      marginBottom: "0.2rem",
                    }}>
                      {stream.title}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                      {stream.endedAt ? formatDate(stream.endedAt) : formatDate(stream.createdAt)}
                    </div>
                  </div>

                  {/* Category */}
                  <div>
                    <span className="category-chip" style={{ fontSize: "0.72rem", padding: "0.2rem 0.55rem" }}>
                      {cat.icon} {cat.label}
                    </span>
                  </div>

                  {/* Duration */}
                  <div style={{ fontSize: "0.875rem", fontFamily: "var(--font-mono)", color: "var(--text-secondary)" }}>
                    {formatDuration(stream.durationSeconds)}
                  </div>

                  {/* Views */}
                  <div style={{ fontSize: "0.875rem", fontFamily: "var(--font-mono)", color: "var(--text-secondary)" }}>
                    {stream.totalViews}
                  </div>

                  {/* Peak */}
                  <div style={{ fontSize: "0.875rem", fontFamily: "var(--font-mono)", color: stream.peakViewers > 0 ? "var(--accent-red-bright)" : "var(--text-muted)" }}>
                    {stream.peakViewers}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Load More */}
          {nextCursor && (
            <div style={{ textAlign: "center" }}>
              <button
                className="btn btn-secondary"
                onClick={() => loadPastStreams(nextCursor)}
                disabled={loadingMore}
              >
                {loadingMore ? "Loading..." : "Load More Streams"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
