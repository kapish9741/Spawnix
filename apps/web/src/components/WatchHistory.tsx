"use client";

import React, { useState, useEffect, useCallback } from "react";
import { api } from "../lib/api";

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

interface WatchHistoryProps {
  user: any;
  token: string | null;
  onWatchStream?: () => void;
  onSignInPrompt?: () => void;
}

export function WatchHistory({
  user,
  token,
  onWatchStream,
  onSignInPrompt,
}: WatchHistoryProps) {
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);

  const fetchHistory = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.stream.getWatchHistory(token);
      if (res.success && res.data) {
        setHistory(res.data);
      } else {
        setError(res.error || "Failed to load watch history");
      }
    } catch (err: any) {
      setError(err?.message || "Network error loading watch history");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  const handleDeleteItem = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!token) return;
    setDeletingId(id);
    try {
      const res = await api.stream.deleteWatchHistoryItem(id, token);
      if (res.success) {
        setHistory((prev) => prev.filter((item) => item.id !== id));
      }
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearAll = async () => {
    if (!token) return;
    if (!confirm("Are you sure you want to clear your entire watch history?")) return;
    setClearing(true);
    try {
      const res = await api.stream.clearWatchHistory(token);
      if (res.success) {
        setHistory([]);
      }
    } finally {
      setClearing(false);
    }
  };

  const formatDuration = (secs: number) => {
    if (!secs || secs <= 0) return "< 1 min";
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m ${secs % 60}s`;
  };

  const formatTimeAgo = (dateStr: string) => {
    const d = new Date(dateStr);
    const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diffSec < 60) return "Just now";
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  if (!user || !token) {
    return (
      <div
        className="card"
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "4rem 2rem",
          textAlign: "center",
          gap: "1.25rem",
          background: "linear-gradient(180deg, #121217 0%, #0a0a0d 100%)",
          border: "1px solid var(--border-subtle)",
          borderRadius: "var(--radius-xl)",
        }}
      >
        <div
          style={{
            width: 72,
            height: 72,
            borderRadius: "50%",
            background: "color-mix(in srgb, var(--system-red) 12%, transparent)",
            border: "1px solid color-mix(in srgb, var(--system-red) 30%, transparent)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "2rem",
          }}
        >
          📜
        </div>
        <h2 style={{ fontSize: "1.4rem", fontWeight: 800, color: "var(--label)" }}>
          Track What You Watch
        </h2>
        <p style={{ color: "var(--text-secondary)", maxWidth: "420px", fontSize: "0.9rem", lineHeight: "1.6" }}>
          Sign in to automatically keep track of your favorite streamers, watch history, accrued watch duration, and pick up right where you left off.
        </p>
        <button
          onClick={onSignInPrompt}
          className="btn btn-primary"
          style={{
            fontWeight: 700,
            boxShadow: "none",
          }}
        >
          Sign In to View History
        </button>
      </div>
    );
  }

  const totalWatchSeconds = history.reduce((acc, curr) => acc + (curr.watchDurationSeconds || 0), 0);
  const distinctCreators = new Set(history.map((h) => h.creator?.id || h.creator?.username)).size;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem", animation: "slide-up 0.3s ease" }}>
      {/* ── Page Header ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.25rem" }}>
            <span style={{ fontSize: "1.4rem" }}>📜</span>
            <h1 style={{ fontSize: "1.6rem", fontWeight: 800, letterSpacing: "-0.03em", color: "var(--label)" }}>
              User Watch History
            </h1>
          </div>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.875rem" }}>
            Streams you have watched, time spent in broadcast, and creator activity
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
          <button
            onClick={fetchHistory}
            className="btn btn-secondary btn-sm"
            disabled={loading}
            style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}
          >
            <span>🔄</span>
            <span>{loading ? "Refreshing..." : "Refresh"}</span>
          </button>

          {history.length > 0 && (
            <button
              onClick={handleClearAll}
              disabled={clearing}
              className="btn btn-secondary btn-sm"
              style={{
                borderColor: "color-mix(in srgb, var(--system-red) 30%, transparent)",
                color: "#fca5a5",
                display: "flex",
                alignItems: "center",
                gap: "0.35rem",
              }}
            >
              <span>🗑️</span>
              <span>{clearing ? "Clearing..." : "Clear History"}</span>
            </button>
          )}
        </div>
      </div>

      {/* ── Analytics Quick Stats Bar ── */}
      {history.length > 0 && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: "0.85rem",
          }}
        >
          <div
            className="card"
            style={{
              padding: "1rem 1.25rem",
              background: "var(--bg-card)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-lg)",
            }}
          >
            <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "none", fontWeight: 700 }}>
              Streams Watched
            </span>
            <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "var(--label)", marginTop: "0.25rem" }}>
              {history.length}
            </div>
          </div>

          <div
            className="card"
            style={{
              padding: "1rem 1.25rem",
              background: "var(--bg-card)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-lg)",
            }}
          >
            <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "none", fontWeight: 700 }}>
              Total Time Watched
            </span>
            <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "var(--accent-red-bright)", marginTop: "0.25rem" }}>
              {formatDuration(totalWatchSeconds)}
            </div>
          </div>

          <div
            className="card"
            style={{
              padding: "1rem 1.25rem",
              background: "var(--bg-card)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-lg)",
            }}
          >
            <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "none", fontWeight: 700 }}>
              Creators Explored
            </span>
            <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "var(--label)", marginTop: "0.25rem" }}>
              {distinctCreators}
            </div>
          </div>

          <div
            className="card"
            style={{
              padding: "1rem 1.25rem",
              background: "linear-gradient(135deg, color-mix(in srgb, var(--system-red) 8%, transparent) 0%, color-mix(in srgb, var(--system-orange) 5%, transparent) 100%)",
              border: "1px solid color-mix(in srgb, var(--system-orange) 30%, transparent)",
              borderRadius: "var(--radius-lg)",
            }}
          >
            <span style={{ fontSize: "0.72rem", color: "#fb923c", textTransform: "none", fontWeight: 700 }}>
              ⚡ Watch XP Earned
            </span>
            <div style={{ fontSize: "1.4rem", fontWeight: 800, color: "#fb923c", marginTop: "0.25rem" }}>
              +{Math.round((totalWatchSeconds / 30) * 10).toLocaleString()} XP
            </div>
          </div>
        </div>
      )}

      {/* ── Error Banner ── */}
      {error && (
        <div
          style={{
            background: "color-mix(in srgb, var(--system-red) 15%, transparent)",
            border: "1px solid color-mix(in srgb, var(--system-red) 40%, transparent)",
            color: "#fca5a5",
            padding: "0.85rem 1.25rem",
            borderRadius: "var(--radius-md)",
            fontSize: "0.85rem",
          }}
        >
          {error}
        </div>
      )}

      {/* ── Loading Skeleton ── */}
      {loading && history.length === 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="card"
              style={{
                height: 110,
                background: "rgba(var(--fg-rgb), 0.02)",
                animation: "pulse 1.5s infinite",
                border: "1px solid var(--border-subtle)",
              }}
            />
          ))}
        </div>
      )}

      {/* ── Empty State ── */}
      {!loading && history.length === 0 && (
        <div
          className="card"
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "4rem 2rem",
            textAlign: "center",
            gap: "1rem",
            background: "var(--bg-card)",
            border: "1px dashed var(--border-subtle)",
            borderRadius: "var(--radius-xl)",
          }}
        >
          <div style={{ fontSize: "3rem" }}>🎬</div>
          <h3 style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--label)" }}>
            No Watch History Yet
          </h3>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.875rem", maxWidth: 360, lineHeight: 1.5 }}>
            When you tune into live broadcasts on SpawniX, your watch sessions, durations, and channels will appear here automatically.
          </p>
          {onWatchStream && (
            <button
              onClick={onWatchStream}
              className="btn btn-primary btn-sm"
              style={{ marginTop: "0.5rem" }}
            >
              📺 Explore Live Streams
            </button>
          )}
        </div>
      )}

      {/* ── History Items List ── */}
      <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
        {history.map((item) => {
          const isLiveNow = item.streamStatus === "LIVE";
          const cat = item.streamCategory ? CATEGORY_MAP[item.streamCategory] : null;

          return (
            <div
              key={item.id}
              onClick={onWatchStream}
              className="card history-card"
              style={{
                display: "grid",
                gridTemplateColumns: "180px 1fr auto",
                gap: "1.25rem",
                padding: "1rem",
                alignItems: "center",
                background: "var(--bg-card)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--radius-lg)",
                cursor: "pointer",
                transition: "all 0.2s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = "color-mix(in srgb, var(--system-red) 40%, transparent)";
                e.currentTarget.style.transform = "translateY(-1px)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = "var(--border-subtle)";
                e.currentTarget.style.transform = "none";
              }}
            >
              {/* Thumbnail / Category Graphic */}
              <div
                style={{
                  width: "100%",
                  aspectRatio: "16 / 9",
                  borderRadius: "var(--radius-md)",
                  overflow: "hidden",
                  position: "relative",
                  background: "linear-gradient(135deg, #181822 0%, #0d0d14 100%)",
                  border: "1px solid rgba(var(--fg-rgb), 0.08)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {item.thumbnailUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.thumbnailUrl}
                    alt={item.streamTitle}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.25rem" }}>
                    <span style={{ fontSize: "1.6rem" }}>{cat?.icon || "🎮"}</span>
                    <span style={{ fontSize: "0.7rem", color: "var(--text-muted)", fontWeight: 600 }}>
                      {cat?.label || "Live"}
                    </span>
                  </div>
                )}

                {/* Live Pill on Thumbnail */}
                {isLiveNow && (
                  <span
                    className="badge badge-live"
                    style={{
                      position: "absolute",
                      top: 6,
                      left: 6,
                      fontSize: "0.65rem",
                      padding: "0.15rem 0.45rem",
                    }}
                  >
                    ● LIVE
                  </span>
                )}

                {/* Duration Watched overlay badge */}
                <span
                  style={{
                    position: "absolute",
                    bottom: 6,
                    right: 6,
                    background: "rgba(0,0,0,0.85)",
                    border: "1px solid rgba(var(--fg-rgb), 0.12)",
                    borderRadius: "var(--radius-xs)",
                    padding: "0.15rem 0.4rem",
                    fontSize: "0.68rem",
                    color: "var(--label)",
                    fontWeight: 700,
                  }}
                >
                  ⏱ {formatDuration(item.watchDurationSeconds)}
                </span>
              </div>

              {/* Stream Meta Details */}
              <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem", minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                  <h3
                    style={{
                      fontSize: "1rem",
                      fontWeight: 700,
                      color: "var(--label)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {item.streamTitle || "Untitled Stream"}
                  </h3>
                  {cat && (
                    <span
                      style={{
                        fontSize: "0.7rem",
                        padding: "0.15rem 0.45rem",
                        borderRadius: "var(--radius-xs)",
                        background: "color-mix(in srgb, var(--system-red) 12%, transparent)",
                        border: "1px solid color-mix(in srgb, var(--system-red) 30%, transparent)",
                        color: "var(--accent-red-bright)",
                        fontWeight: 600,
                      }}
                    >
                      {cat.icon} {cat.label}
                    </span>
                  )}
                </div>

                {/* Creator info */}
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <div
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: "50%",
                      background: "var(--tint)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "0.68rem",
                      color: "#fff",
                      fontWeight: 800,
                    }}
                  >
                    {(item.creator?.displayName?.[0] || item.creator?.username?.[0] || "C").toUpperCase()}
                  </div>
                  <span style={{ fontSize: "0.82rem", color: "var(--text-secondary)", fontWeight: 600 }}>
                    {item.creator?.displayName || item.creator?.username}
                  </span>
                  <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                    • Last watched {formatTimeAgo(item.lastWatchedAt)}
                  </span>
                </div>

                {/* Total Views & Stream status telemetry */}
                <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginTop: "0.25rem", fontSize: "0.75rem", color: "var(--text-muted)", flexWrap: "wrap" }}>
                  <span>👁️ {item.totalViews?.toLocaleString() || 0} stream views</span>
                  <span>•</span>
                  <span>Watched: <strong style={{ color: "var(--accent-red-bright)" }}>{formatDuration(item.watchDurationSeconds)}</strong></span>
                  <span>•</span>
                  <span style={{ color: "#fb923c", fontWeight: 700 }}>⚡ +{Math.round((item.watchDurationSeconds / 30) * 10)} XP</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onWatchStream?.();
                  }}
                  className="btn btn-secondary btn-sm"
                  style={{
                    fontSize: "0.78rem",
                    padding: "0.35rem 0.75rem",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.35rem",
                  }}
                >
                  <span>📺</span>
                  <span>{isLiveNow ? "Watch Live" : "View Channel"}</span>
                </button>

                <button
                  onClick={(e) => handleDeleteItem(item.id, e)}
                  disabled={deletingId === item.id}
                  className="btn btn-secondary btn-sm"
                  title="Remove from history"
                  style={{
                    padding: "0.35rem 0.6rem",
                    color: "var(--text-muted)",
                    fontSize: "0.85rem",
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.color = "#f87171"; }}
                  onMouseLeave={(e) => { e.currentTarget.style.color = "var(--text-muted)"; }}
                >
                  {deletingId === item.id ? "…" : "🗑️"}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
