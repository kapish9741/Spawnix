"use client";

import React, { useState, useEffect, useCallback } from "react";
import { api } from "../../lib/api";
import { StreamStudio } from "./StreamStudio";
import { StreamAnalytics } from "./StreamAnalytics";
import { ScheduledStreams } from "./ScheduledStreams";
import { PastStreams } from "./PastStreams";

interface CreatorDashboardProps {
  user: any;
  token: string | null;
  onViewAsAudience?: () => void;
  onLiveChange?: (live: boolean) => void;
}

type DashboardPanel = "studio" | "analytics" | "scheduled" | "history";

const NAV_ITEMS: { id: DashboardPanel; icon: string; label: string }[] = [
  { id: "studio",    icon: "🎬", label: "Studio"    },
  { id: "analytics", icon: "📊", label: "Analytics"  },
  { id: "scheduled", icon: "📅", label: "Scheduled"  },
  { id: "history",   icon: "🗂️",  label: "History"    },
];

export function CreatorDashboard({ user, token, onViewAsAudience, onLiveChange: propOnLiveChange }: CreatorDashboardProps) {
  const [activePanel, setActivePanel] = useState<DashboardPanel>("studio");
  const [stats, setStats] = useState<any>(null);
  const [isLive, setIsLive] = useState(false);
  const [streamStatus, setStreamStatus] = useState<any>(null);

  const loadStats = useCallback(async () => {
    if (!token) return;
    const res = await api.dashboard.getStats(token);
    if (res.success && res.data) {
      setStats(res.data);
      setIsLive(res.data.isLive);
    }
  }, [token]);

  const loadStatus = useCallback(async () => {
    if (!token) return;
    const res = await api.stream.getStatus(token);
    if (res.success && res.data) {
      setStreamStatus(res.data);
      setIsLive(res.data.isLive);
    }
  }, [token]);

  useEffect(() => {
    loadStats();
    loadStatus();
    const pollIntervalMs = isLive ? 4000 : 15000;
    const interval = setInterval(() => {
      loadStats();
      loadStatus();
    }, pollIntervalMs);
    return () => clearInterval(interval);
  }, [loadStats, loadStatus, isLive]);

  if (!user || !token) {
    return (
      <div style={{
        display: "flex", flexDirection: "column", alignItems: "center",
        justifyContent: "center", padding: "5rem 1rem", gap: "1.5rem",
        textAlign: "center",
      }}>
        <div style={{ fontSize: "4rem" }}>🔒</div>
        <h2 style={{ fontSize: "1.5rem", fontWeight: 800, color: "var(--text-primary)" }}>
          Creator Dashboard
        </h2>
        <p style={{ color: "var(--text-secondary)", maxWidth: 360, lineHeight: 1.6 }}>
          Sign in to access your creator studio, stream management, analytics, and broadcast controls.
        </p>
        <div style={{
          padding: "1rem 2rem", borderRadius: "var(--radius-md)",
          background: "var(--accent-red-dim)", border: "1px solid var(--accent-red-border)",
          color: "var(--accent-red-bright)", fontSize: "0.875rem", fontWeight: 600,
        }}>
          ← Go to Auth & Profile tab to sign in
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", gap: 0, minHeight: "calc(100vh - 64px)", animation: "fade-in 0.3s ease" }}>
      {/* ── Sidebar ─────────────────────────────────────────────────────── */}
      <aside style={{
        width: 220,
        flexShrink: 0,
        borderRight: "1px solid var(--border-subtle)",
        background: "var(--bg-card)",
        padding: "1.5rem 0.75rem",
        display: "flex",
        flexDirection: "column",
        gap: "0.25rem",
        position: "sticky",
        top: 64,
        height: "calc(100vh - 64px)",
      }}>
        {/* Creator Identity */}
        <div style={{
          padding: "0.75rem 0.75rem 1.25rem",
          borderBottom: "1px solid var(--border-subtle)",
          marginBottom: "0.75rem",
        }}>
          <div style={{
            width: 40, height: 40, borderRadius: "50%",
            background: "linear-gradient(135deg, var(--accent-red) 0%, #8B0000 100%)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: "1rem", fontWeight: 800, color: "#fff",
            marginBottom: "0.6rem",
            boxShadow: isLive ? "0 0 14px rgba(231,76,60,0.6)" : "none",
            transition: "box-shadow 0.4s ease",
          }}>
            {(user?.username?.[0] || user?.displayName?.[0] || "U").toUpperCase()}
          </div>
          <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--text-primary)", lineHeight: 1.2 }}>
            {user?.displayName || user?.username}
          </div>
          <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "0.2rem" }}>
            @{user?.username}
          </div>
          {isLive && (
            <div style={{ marginTop: "0.6rem", display: "flex", alignItems: "center", gap: "0.4rem" }}>
              <span className="status-dot live" />
              <span style={{ fontSize: "0.72rem", fontWeight: 700, color: "var(--accent-red-bright)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                Live Now
              </span>
            </div>
          )}
        </div>

        {/* Navigation */}
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            onClick={() => setActivePanel(item.id)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.6rem",
              padding: "0.65rem 0.85rem",
              borderRadius: "var(--radius-md)",
              border: "1px solid transparent",
              background: activePanel === item.id ? "var(--accent-red-dim)" : "transparent",
              borderColor: activePanel === item.id ? "var(--accent-red-border)" : "transparent",
              color: activePanel === item.id ? "var(--accent-red-bright)" : "var(--text-secondary)",
              fontFamily: "var(--font-sans)",
              fontSize: "0.875rem",
              fontWeight: activePanel === item.id ? 700 : 500,
              cursor: "pointer",
              transition: "all 0.15s ease",
              textAlign: "left",
              width: "100%",
            }}
            onMouseEnter={(e) => {
              if (activePanel !== item.id) {
                (e.currentTarget as HTMLButtonElement).style.background = "var(--bg-subtle)";
                (e.currentTarget as HTMLButtonElement).style.color = "var(--text-primary)";
              }
            }}
            onMouseLeave={(e) => {
              if (activePanel !== item.id) {
                (e.currentTarget as HTMLButtonElement).style.background = "transparent";
                (e.currentTarget as HTMLButtonElement).style.color = "var(--text-secondary)";
              }
            }}
          >
            <span style={{ fontSize: "1rem" }}>{item.icon}</span>
            <span>{item.label}</span>
            {item.id === "studio" && isLive && (
              <span style={{
                marginLeft: "auto",
                width: 7, height: 7, borderRadius: "50%",
                background: "var(--accent-red-bright)",
                boxShadow: "0 0 8px var(--accent-red-bright)",
                flexShrink: 0,
                animation: "pulse 1s infinite",
              }} />
            )}
          </button>
        ))}

        {/* Watch as Viewer button */}
        {onViewAsAudience && (
          <button
            onClick={onViewAsAudience}
            style={{
              marginTop: "0.5rem",
              display: "flex",
              alignItems: "center",
              gap: "0.6rem",
              padding: "0.6rem 0.85rem",
              borderRadius: "var(--radius-md)",
              fontSize: "0.82rem",
              fontWeight: 600,
              background: "rgba(255,255,255,0.04)",
              border: "1px solid var(--border-subtle)",
              color: "var(--text-secondary)",
              cursor: "pointer",
              transition: "all 0.2s ease",
            }}
          >
            <span>📺</span>
            <span>View Public Stream</span>
          </button>
        )}

        {/* Bottom quick stats */}
        {stats && (
          <div style={{
            marginTop: "auto",
            padding: "0.85rem",
            borderRadius: "var(--radius-md)",
            background: "var(--bg-subtle)",
            border: "1px solid var(--border-subtle)",
            display: "flex",
            flexDirection: "column",
            gap: "0.5rem",
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>Total Streams</span>
              <span style={{ fontSize: "0.9rem", fontWeight: 800, color: "var(--text-primary)" }}>{stats.totalStreams}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>Followers</span>
              <span style={{ fontSize: "0.9rem", fontWeight: 800, color: "var(--text-primary)" }}>{stats.followerCount}</span>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>Total Views</span>
              <span style={{ fontSize: "0.9rem", fontWeight: 800, color: "var(--accent-red-bright)" }}>{stats.totalViews}</span>
            </div>
          </div>
        )}
      </aside>

      {/* ── Main Content ─────────────────────────────────────────────────── */}
      <main style={{ flex: 1, padding: "2rem", overflow: "auto", minWidth: 0 }}>
        {activePanel === "studio" && (
          <StreamStudio
            user={user}
            token={token}
            isLive={isLive}
            streamStatus={streamStatus}
            onViewAsAudience={onViewAsAudience}
            onLiveChange={(live) => {
              setIsLive(live);
              propOnLiveChange?.(live);
              loadStats();
              loadStatus();
            }}
          />
        )}
        {activePanel === "analytics" && (
          <StreamAnalytics user={user} token={token} stats={stats} onRefresh={loadStats} />
        )}
        {activePanel === "scheduled" && (
          <ScheduledStreams user={user} token={token} />
        )}
        {activePanel === "history" && (
          <PastStreams user={user} token={token} />
        )}
      </main>
    </div>
  );
}
