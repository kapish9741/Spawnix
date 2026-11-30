"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Film,
  Calendar,
  Clock,
  Eye,
  Users,
  Flame,
  ChevronRight,
  RefreshCw,
  Search,
  Filter,
} from "lucide-react";
import { CreatorManagementShell } from "../../../components/studio/CreatorManagementShell";
import { api } from "../../../lib/api";

const CATEGORY_MAP: Record<string, { label: string; icon: string }> = {
  BGMI: { label: "BGMI", icon: "🎮" },
  VALORANT: { label: "Valorant", icon: "🎯" },
  JUST_CHATTING: { label: "Just Chatting", icon: "💬" },
  MINECRAFT: { label: "Minecraft", icon: "⛏️" },
  GTA_V: { label: "GTA V", icon: "🚗" },
  ESPORTS: { label: "Esports", icon: "🏆" },
  CODING: { label: "Coding & Tech", icon: "💻" },
  MUSIC: { label: "Music", icon: "🎵" },
  ALL: { label: "All Categories", icon: "🌐" },
};

function PreviousStreamsContent({ token }: { token: string | null }) {
  const [streams, setStreams] = useState<any[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  const loadInitialStreams = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await api.dashboard.getPastStreams(token);
      if (res.success && res.data) {
        setStreams(res.data.items || []);
        setNextCursor(res.data.nextCursor);
      }
    } catch (err) {
      console.error("Failed to load past streams:", err);
    } finally {
      setLoading(false);
    }
  }, [token]);

  const loadMoreStreams = async () => {
    if (!token || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await api.dashboard.getPastStreams(token, nextCursor);
      if (res.success && res.data?.items) {
        const newItems = res.data.items;
        setStreams((prev) => [...prev, ...newItems]);
        setNextCursor(res.data.nextCursor);
      }
    } catch (err) {
      console.error("Failed to load more streams:", err);
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    loadInitialStreams();
  }, [loadInitialStreams]);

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
      year: "numeric",
    });
  };

  const formatNumber = (num?: number) => {
    if (!num && num !== 0) return "0";
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toLocaleString();
  };

  // Filter streams by search and category
  const filteredStreams = streams.filter((s) => {
    const matchesCategory =
      categoryFilter === "ALL" || s.streamCategory === categoryFilter;
    const matchesSearch =
      !searchQuery.trim() ||
      s.title?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      s.streamCategory?.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* ── Page Header ── */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "1rem",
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
            Stream Archives
          </div>
          <h1
            style={{
              fontSize: "1.6rem",
              fontWeight: 900,
              letterSpacing: "-0.03em",
              color: "var(--label)",
              margin: 0,
            }}
          >
            Previous Streams
          </h1>
          <p style={{ fontSize: "0.86rem", color: "var(--label-secondary)", margin: "4px 0 0 0" }}>
            All past broadcasts, performance metrics, and replay metadata.
          </p>
        </div>

        <button
          onClick={loadInitialStreams}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "7px",
            background: "rgba(var(--fg-rgb), 0.05)",
            border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))",
            color: "var(--label)",
            padding: "0.55rem 1rem",
            borderRadius: "var(--radius-sm)",
            fontSize: "0.8rem",
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          <RefreshCw size={13} />
          <span>Refresh</span>
        </button>
      </div>

      {/* ── Filter Bar ── */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.75rem",
          flexWrap: "wrap",
          background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))",
          border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))",
          borderRadius: "var(--radius-sm)",
          padding: "0.75rem 1rem",
        }}
      >
        {/* Search Input */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            flex: 1,
            minWidth: "220px",
            background: "rgba(var(--fg-rgb), 0.04)",
            border: "1px solid rgba(var(--fg-rgb), 0.08)",
            borderRadius: "var(--radius-sm)",
            padding: "0.45rem 0.75rem",
          }}
        >
          <Search size={14} color="var(--label-tertiary)" />
          <input
            type="text"
            placeholder="Search broadcasts by title or category..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--label)",
              fontSize: "0.82rem",
              outline: "none",
              width: "100%",
            }}
          />
        </div>

        {/* Category Pills */}
        <div style={{ display: "flex", gap: "6px", overflowX: "auto", paddingBottom: "2px" }}>
          {["ALL", "BGMI", "VALORANT", "JUST_CHATTING", "CODING"].map((cat) => (
            <button
              key={cat}
              onClick={() => setCategoryFilter(cat)}
              style={{
                background:
                  categoryFilter === cat ? "color-mix(in srgb, var(--tint) 25%, transparent)" : "rgba(var(--fg-rgb), 0.03)",
                border: `1px solid ${
                  categoryFilter === cat ? "color-mix(in srgb, var(--tint) 50%, transparent)" : "rgba(var(--fg-rgb), 0.06)"
                }`,
                color: categoryFilter === cat ? "var(--tint-text)" : "var(--label-secondary)",
                padding: "4px 10px",
                borderRadius: "var(--radius-xs)",
                fontSize: "0.75rem",
                fontWeight: categoryFilter === cat ? 700 : 500,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
            >
              {CATEGORY_MAP[cat]?.label || cat}
            </button>
          ))}
        </div>
      </div>

      {/* ── Streams List / Card Grid ── */}
      {loading ? (
        <div
          style={{
            padding: "3rem",
            textAlign: "center",
            color: "var(--label-secondary)",
            fontSize: "0.85rem",
          }}
        >
          Loading previous streams...
        </div>
      ) : filteredStreams.length === 0 ? (
        <div
          style={{
            padding: "3.5rem 1rem",
            textAlign: "center",
            background: "var(--bg-glass-card, rgba(18, 18, 22, 0.5))",
            border: "1px dashed var(--border-subtle, rgba(var(--fg-rgb), 0.1))",
            borderRadius: "var(--radius-md)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: "0.75rem",
            color: "var(--label-tertiary)",
          }}
        >
          <Film size={32} color="#52525b" />
          <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--label)" }}>
            No previous streams found
          </div>
          <p style={{ fontSize: "0.82rem", margin: 0, maxWidth: "340px" }}>
            {searchQuery
              ? "No streams match your search filters."
              : "Completed broadcasts will automatically appear here with full playback analytics."}
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
          {filteredStreams.map((s) => {
            const catInfo = CATEGORY_MAP[s.streamCategory] || {
              label: s.streamCategory || "General",
              icon: "🎮",
            };
            const watchHours = (
              (s.durationSeconds * Math.max(1, s.peakViewers * 0.4)) /
              3600
            ).toFixed(1);

            return (
              <div
                key={s.id}
                style={{
                  background: "var(--surface)",
                  border: "0.5px solid var(--separator-soft)",
                  borderRadius: "var(--radius-md)",
                  padding: "1rem 1.25rem",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: "1.25rem",
                  transition: "border-color 0.15s ease",
                }}
              >
                {/* Left: Thumbnail + Metadata */}
                <div style={{ display: "flex", alignItems: "center", gap: "1rem", minWidth: "260px", flex: 1 }}>
                  {/* Thumbnail / Poster Box */}
                  <div
                    style={{
                      width: "120px",
                      height: "68px",
                      borderRadius: "var(--radius-sm)",
                      background: s.thumbnailUrl
                        ? `url(${s.thumbnailUrl}) center/cover no-repeat`
                        : "linear-gradient(135deg, color-mix(in srgb, var(--tint) 25%, transparent) 0%, rgba(18, 18, 22, 0.95) 100%)",
                      border: "1px solid rgba(var(--fg-rgb), 0.08)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                      position: "relative",
                      overflow: "hidden",
                    }}
                  >
                    {!s.thumbnailUrl && <span style={{ fontSize: "1.4rem" }}>{catInfo.icon}</span>}
                    <span
                      style={{
                        position: "absolute",
                        bottom: "4px",
                        right: "4px",
                        background: "rgba(0, 0, 0, 0.8)",
                        color: "var(--label)",
                        fontSize: "0.65rem",
                        padding: "1px 5px",
                        borderRadius: "var(--radius-xs)",
                        fontFamily: "var(--font-mono)",
                        fontWeight: 600,
                      }}
                    >
                      {formatDuration(s.durationSeconds)}
                    </span>
                  </div>

                  {/* Title & Category Info */}
                  <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                      <span
                        style={{
                          fontSize: "0.68rem",
                          fontWeight: 700,
                          color: "var(--tint-text)",
                          background: "color-mix(in srgb, var(--tint) 12%, transparent)",
                          padding: "1px 6px",
                          borderRadius: "var(--radius-xs)",
                          border: "1px solid color-mix(in srgb, var(--tint) 25%, transparent)",
                        }}
                      >
                        {catInfo.label}
                      </span>
                      <span style={{ fontSize: "0.72rem", color: "var(--label-tertiary)" }}>
                        {formatDate(s.endedAt || s.createdAt)}
                      </span>
                    </div>

                    <h3
                      style={{
                        fontSize: "0.98rem",
                        fontWeight: 700,
                        color: "var(--label)",
                        margin: 0,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        maxWidth: "400px",
                      }}
                    >
                      {s.title}
                    </h3>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "12px",
                        fontSize: "0.74rem",
                        color: "var(--label-secondary)",
                        flexWrap: "wrap",
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                        <Eye size={12} color="var(--label-tertiary)" />
                        {formatNumber(s.totalViews)} views
                      </span>
                      <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                        <Flame size={12} color="#f97316" />
                        {formatNumber(s.peakViewers)} peak
                      </span>
                      <span style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                        <Clock size={12} color="var(--label-tertiary)" />
                        {watchHours}h watch time
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right: View Details CTA */}
                <div>
                  <Link
                    href={`/studio/streams/${s.id}`}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "0.55rem 0.95rem",
                      borderRadius: "var(--radius-sm)",
                      background: "color-mix(in srgb, var(--tint) 15%, transparent)",
                      border: "1px solid color-mix(in srgb, var(--tint) 35%, transparent)",
                      color: "var(--tint-text)",
                      fontSize: "0.82rem",
                      fontWeight: 700,
                      textDecoration: "none",
                      transition: "all 0.15s ease",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <span>View Details</span>
                    <ChevronRight size={14} />
                  </Link>
                </div>
              </div>
            );
          })}

          {/* Server-side Pagination: Load More */}
          {nextCursor && (
            <div style={{ display: "flex", justifyContent: "center", marginTop: "1rem" }}>
              <button
                onClick={loadMoreStreams}
                disabled={loadingMore}
                style={{
                  background: "rgba(var(--fg-rgb), 0.05)",
                  border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.1))",
                  color: "var(--label)",
                  padding: "0.65rem 1.75rem",
                  borderRadius: "var(--radius-sm)",
                  fontSize: "0.85rem",
                  fontWeight: 600,
                  cursor: loadingMore ? "not-allowed" : "pointer",
                }}
              >
                {loadingMore ? "Loading more broadcasts..." : "Load More Previous Streams"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function PreviousStreamsPage() {
  return (
    <CreatorManagementShell>
      {({ token }) => <PreviousStreamsContent token={token} />}
    </CreatorManagementShell>
  );
}
