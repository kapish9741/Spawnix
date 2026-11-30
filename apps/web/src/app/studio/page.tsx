"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Radio,
  Eye,
  Clock,
  Users,
  Flame,
  Film,
  TrendingUp,
  ArrowRight,
  Sparkles,
  Calendar,
  ChevronRight,
  Play,
} from "lucide-react";
import { CreatorManagementShell } from "../../components/studio/CreatorManagementShell";
import { api } from "../../lib/api";

function DashboardContent({ user, token }: { user: any; token: string | null }) {
  const router = useRouter();
  const [stats, setStats] = useState<any>(null);
  const [pastStreams, setPastStreams] = useState<any[]>([]);
  const [snapshotRange, setSnapshotRange] = useState<"7d" | "30d" | "90d">("30d");
  const [analyticsData, setAnalyticsData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadDashboardData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const [statsRes, streamsRes, analyticsRes] = await Promise.all([
        api.dashboard.getStats(token),
        api.dashboard.getPastStreams(token),
        api.dashboard.getAnalytics(snapshotRange, token),
      ]);

      if (statsRes.success && statsRes.data) {
        setStats(statsRes.data);
      }
      if (streamsRes.success && streamsRes.data) {
        setPastStreams(streamsRes.data.items || []);
      }
      if (analyticsRes.success && analyticsRes.data) {
        setAnalyticsData(analyticsRes.data);
      }
    } catch (err) {
      console.error("Failed to load dashboard data:", err);
    } finally {
      setLoading(false);
    }
  }, [token, snapshotRange]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  // Greeting helper
  const getGreeting = () => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  };

  const displayName = user?.displayName || user?.username || "Creator";

  const formatDuration = (secs?: number) => {
    if (!secs) return "—";
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  const formatDate = (dateStr?: string | Date) => {
    if (!dateStr) return "Recent";
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
  };

  const formatNumber = (num?: number) => {
    if (!num && num !== 0) return "0";
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toLocaleString();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.75rem" }}>
      {/* ── Dashboard Header ── */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          flexWrap: "wrap",
          gap: "1.25rem",
          paddingBottom: "1.25rem",
          borderBottom: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))",
        }}
      >
        <div>
          <div
            style={{
              fontSize: "0.75rem",
              textTransform: "none",
              letterSpacing: "0.01em",
              color: "var(--accent-purple-bright, var(--tint-text))",
              fontWeight: 700,
              marginBottom: "4px",
            }}
          >
            Creator Studio
          </div>
          <h1
            style={{
              fontSize: "1.75rem",
              fontWeight: 900,
              letterSpacing: "-0.03em",
              color: "var(--label)",
              margin: 0,
            }}
          >
            {getGreeting()}, {displayName}.
          </h1>
          <p
            style={{
              fontSize: "0.9rem",
              color: "var(--label-secondary)",
              margin: "6px 0 0 0",
            }}
          >
            Here&apos;s what&apos;s happening with your channel.
          </p>
        </div>

        {/* Primary CTA: Start Streaming */}
        <Link
          href="/studio/live"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "10px",
            background: "var(--tint)",
            color: "#fff",
            padding: "0.75rem 1.4rem",
            borderRadius: "var(--radius-sm)",
            fontSize: "0.92rem",
            fontWeight: 700,
            textDecoration: "none",
            boxShadow: "0 4px 18px color-mix(in srgb, var(--tint) 35%, transparent)",
            transition: "transform 0.15s ease, box-shadow 0.15s ease",
          }}
        >
          <Radio size={16} />
          <span>Start Streaming</span>
        </Link>
      </div>

      {/* ── Basic Analytics Cards ── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
          gap: "1rem",
        }}
      >
        {/* Total Views */}
        <div
          style={{
            background: "var(--surface)",
            border: "0.5px solid var(--separator-soft)",
            borderRadius: "var(--radius-md)",
            padding: "1.1rem 1.25rem",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.78rem", color: "var(--label-secondary)", fontWeight: 600 }}>Total Views</span>
            <Eye size={15} color="var(--tint-text)" />
          </div>
          <div style={{ fontSize: "1.65rem", fontWeight: 900, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
            {formatNumber(stats?.totalViews ?? 0)}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "0.72rem", color: "var(--system-green)" }}>
            <TrendingUp size={12} />
            <span>Lifetime channel impressions</span>
          </div>
        </div>

        {/* Watch Time */}
        <div
          style={{
            background: "var(--surface)",
            border: "0.5px solid var(--separator-soft)",
            borderRadius: "var(--radius-md)",
            padding: "1.1rem 1.25rem",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.78rem", color: "var(--label-secondary)", fontWeight: 600 }}>Watch Time</span>
            <Clock size={15} color="var(--tint)" />
          </div>
          <div style={{ fontSize: "1.65rem", fontWeight: 900, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
            {stats?.totalHoursStreamed ?? 0}h
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "0.72rem", color: "var(--label-secondary)" }}>
            <span>Across all completed broadcasts</span>
          </div>
        </div>

        {/* Followers */}
        <div
          style={{
            background: "var(--surface)",
            border: "0.5px solid var(--separator-soft)",
            borderRadius: "var(--radius-md)",
            padding: "1.1rem 1.25rem",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.78rem", color: "var(--label-secondary)", fontWeight: 600 }}>Followers</span>
            <Users size={15} color="#e879f9" />
          </div>
          <div style={{ fontSize: "1.65rem", fontWeight: 900, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
            {formatNumber(stats?.followerCount ?? 0)}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "0.72rem", color: "var(--system-green)" }}>
            <Sparkles size={12} />
            <span>Community members</span>
          </div>
        </div>

        {/* Peak Concurrent Viewers */}
        <div
          style={{
            background: "var(--surface)",
            border: "0.5px solid var(--separator-soft)",
            borderRadius: "var(--radius-md)",
            padding: "1.1rem 1.25rem",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.78rem", color: "var(--label-secondary)", fontWeight: 600 }}>Peak Viewers</span>
            <Flame size={15} color="#f97316" />
          </div>
          <div style={{ fontSize: "1.65rem", fontWeight: 900, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
            {formatNumber(stats?.peakViewers ?? 0)}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "0.72rem", color: "var(--label-secondary)" }}>
            <span>Highest live concurrent</span>
          </div>
        </div>

        {/* Streams Count */}
        <div
          style={{
            background: "var(--surface)",
            border: "0.5px solid var(--separator-soft)",
            borderRadius: "var(--radius-md)",
            padding: "1.1rem 1.25rem",
            display: "flex",
            flexDirection: "column",
            gap: "8px",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.78rem", color: "var(--label-secondary)", fontWeight: 600 }}>Streams</span>
            <Film size={15} color="#818cf8" />
          </div>
          <div style={{ fontSize: "1.65rem", fontWeight: 900, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
            {stats?.totalStreams ?? 0}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "5px", fontSize: "0.72rem", color: "var(--label-secondary)" }}>
            <span>Broadcast sessions</span>
          </div>
        </div>
      </div>

      {/* ── Channel Snapshot & Recent Streams Row ── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.3fr) minmax(0, 1fr)",
          gap: "1.25rem",
        }}
        className="dashboard-two-col"
      >
        {/* Channel Snapshot Chart */}
        <div
          style={{
            background: "var(--surface)",
            border: "0.5px solid var(--separator-soft)",
            borderRadius: "var(--radius-md)",
            padding: "1.25rem",
            display: "flex",
            flexDirection: "column",
            gap: "1rem",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <h2 style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--label)", margin: 0 }}>
                Channel Snapshot
              </h2>
              <span style={{ fontSize: "0.75rem", color: "var(--label-tertiary)" }}>
                Viewer traffic trends
              </span>
            </div>

            {/* Snapshot Range Pills */}
            <div
              style={{
                display: "flex",
                background: "rgba(var(--fg-rgb), 0.04)",
                border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))",
                borderRadius: "var(--radius-sm)",
                padding: "2px",
                gap: "2px",
              }}
            >
              {(["7d", "30d", "90d"] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => setSnapshotRange(r)}
                  style={{
                    background: snapshotRange === r ? "color-mix(in srgb, var(--tint) 25%, transparent)" : "transparent",
                    color: snapshotRange === r ? "var(--tint-text)" : "var(--label-secondary)",
                    border: "none",
                    padding: "3px 8px",
                    borderRadius: "var(--radius-xs)",
                    fontSize: "0.72rem",
                    fontWeight: snapshotRange === r ? 700 : 500,
                    cursor: "pointer",
                  }}
                >
                  {r.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {/* Clean Performance Sparkline Bar Chart */}
          <div
            style={{
              height: "170px",
              display: "flex",
              alignItems: "flex-end",
              gap: "8px",
              padding: "10px 0",
              borderBottom: "1px solid rgba(var(--fg-rgb), 0.05)",
            }}
          >
            {analyticsData?.timeSeries && analyticsData.timeSeries.length > 0 ? (
              analyticsData.timeSeries.slice(-14).map((pt: any, idx: number) => {
                const maxViews = Math.max(...analyticsData.timeSeries.map((t: any) => t.views), 1);
                const heightPct = Math.max(12, Math.round((pt.views / maxViews) * 100));
                return (
                  <div
                    key={idx}
                    style={{
                      flex: 1,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: "4px",
                      height: "100%",
                      justifyContent: "flex-end",
                    }}
                    title={`${pt.title || "Stream"}: ${pt.views} views (${pt.date})`}
                  >
                    <div
                      style={{
                        width: "100%",
                        height: `${heightPct}%`,
                        background: "linear-gradient(to top, color-mix(in srgb, var(--tint) 50%, transparent), var(--tint))",
                        borderRadius: "3px 3px 0 0",
                        transition: "height 0.3s ease",
                      }}
                    />
                    <span style={{ fontSize: "0.62rem", color: "var(--label-quaternary)", whiteSpace: "nowrap" }}>
                      {pt.date?.slice(5)}
                    </span>
                  </div>
                );
              })
            ) : (
              <div
                style={{
                  width: "100%",
                  height: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--label-tertiary)",
                  fontSize: "0.8rem",
                  flexDirection: "column",
                  gap: "6px",
                }}
              >
                <Film size={20} color="#52525b" />
                <span>No stream broadcasts in this window yet</span>
              </div>
            )}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.74rem", color: "var(--label-tertiary)" }}>
              Detailed analytics breakdown available in Analytics section
            </span>
            <Link
              href="/studio/analytics"
              style={{
                fontSize: "0.76rem",
                color: "var(--tint-text)",
                textDecoration: "none",
                fontWeight: 600,
                display: "flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              <span>Explore Analytics</span>
              <ChevronRight size={13} />
            </Link>
          </div>
        </div>

        {/* Recent Streams Snapshot */}
        <div
          style={{
            background: "var(--surface)",
            border: "0.5px solid var(--separator-soft)",
            borderRadius: "var(--radius-md)",
            padding: "1.25rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.85rem",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <h2 style={{ fontSize: "0.95rem", fontWeight: 800, color: "var(--label)", margin: 0 }}>
                Recent Streams
              </h2>
              <span style={{ fontSize: "0.75rem", color: "var(--label-tertiary)" }}>
                Latest broadcasts
              </span>
            </div>
            <Link
              href="/studio/streams"
              style={{
                fontSize: "0.76rem",
                color: "var(--tint-text)",
                textDecoration: "none",
                fontWeight: 600,
                display: "flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              <span>View All Streams</span>
              <ChevronRight size={13} />
            </Link>
          </div>

          {/* List of Recent Streams */}
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {pastStreams.length > 0 ? (
              pastStreams.slice(0, 4).map((s) => (
                <Link
                  key={s.id}
                  href={`/studio/streams/${s.id}`}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "0.65rem 0.8rem",
                    borderRadius: "var(--radius-sm)",
                    background: "rgba(var(--fg-rgb), 0.02)",
                    border: "1px solid rgba(var(--fg-rgb), 0.05)",
                    textDecoration: "none",
                    color: "var(--label)",
                    transition: "all 0.15s ease",
                  }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: "3px", minWidth: 0 }}>
                    <span
                      style={{
                        fontSize: "0.84rem",
                        fontWeight: 700,
                        color: "var(--label)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {s.title}
                    </span>
                    <span style={{ fontSize: "0.72rem", color: "var(--label-tertiary)" }}>
                      {formatDate(s.endedAt || s.createdAt)} · {formatDuration(s.durationSeconds)} ·{" "}
                      {formatNumber(s.peakViewers)} peak
                    </span>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                    <span
                      style={{
                        fontSize: "0.74rem",
                        fontFamily: "var(--font-mono)",
                        color: "var(--label-secondary)",
                        fontWeight: 600,
                      }}
                    >
                      {formatNumber(s.totalViews)} views
                    </span>
                    <ChevronRight size={14} color="#52525b" />
                  </div>
                </Link>
              ))
            ) : (
              <div
                style={{
                  padding: "2rem 1rem",
                  textAlign: "center",
                  color: "var(--label-tertiary)",
                  fontSize: "0.82rem",
                }}
              >
                No streams recorded yet. Click &quot;Start Streaming&quot; to go live!
              </div>
            )}
          </div>
        </div>
      </div>

      <style jsx global>{`
        @media (max-width: 960px) {
          .dashboard-two-col {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}

export default function StudioDashboardPage() {
  return (
    <CreatorManagementShell>
      {({ user, token }) => <DashboardContent user={user} token={token} />}
    </CreatorManagementShell>
  );
}
