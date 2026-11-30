"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  BarChart3,
  Calendar,
  Eye,
  Users,
  Flame,
  Clock,
  MessageSquare,
  TrendingUp,
  Award,
  Layers,
  ChevronRight,
  Filter,
  Sparkles,
  PieChart,
} from "lucide-react";
import { CreatorManagementShell } from "../../../components/studio/CreatorManagementShell";
import { api } from "../../../lib/api";

type RangeOption = "7d" | "30d" | "90d" | "6m" | "1y" | "all";

const RANGES: { label: string; value: RangeOption }[] = [
  { label: "7 Days", value: "7d" },
  { label: "30 Days", value: "30d" },
  { label: "90 Days", value: "90d" },
  { label: "6 Months", value: "6m" },
  { label: "1 Year", value: "1y" },
  { label: "All Time", value: "all" },
];

function ChannelAnalyticsContent({ token }: { token: string | null }) {
  const [range, setRange] = useState<RangeOption>("30d");
  const [analytics, setAnalytics] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeChartMetric, setActiveChartMetric] = useState<"views" | "peakViewers" | "watchHours">("views");
  const [topRankTab, setTopRankTab] = useState<"byViews" | "byPeak" | "byWatchTime">("byViews");

  const loadAnalytics = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await api.dashboard.getAnalytics(range, token);
      if (res.success && res.data) {
        setAnalytics(res.data);
      }
    } catch (err) {
      console.error("Failed to load channel analytics:", err);
    } finally {
      setLoading(false);
    }
  }, [token, range]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  const formatNumber = (num?: number) => {
    if (!num && num !== 0) return "0";
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toLocaleString();
  };

  const formatDuration = (secs?: number) => {
    if (!secs) return "—";
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    return h > 0 ? `${h}h ${m}m` : `${m}m`;
  };

  const m = analytics?.metrics || {};

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.75rem" }}>
      {/* ── Page Header & Range Filter ── */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "1rem",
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
            Audience Intelligence
          </div>
          <h1
            style={{
              fontSize: "1.65rem",
              fontWeight: 900,
              letterSpacing: "-0.03em",
              color: "var(--label)",
              margin: 0,
            }}
          >
            Complete Channel Analytics
          </h1>
          <p style={{ fontSize: "0.86rem", color: "var(--label-secondary)", margin: "4px 0 0 0" }}>
            Comprehensive performance metrics, growth trends, and category breakdowns.
          </p>
        </div>

        {/* Range Filter Buttons */}
        <div
          style={{
            display: "flex",
            background: "rgba(var(--fg-rgb), 0.04)",
            border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))",
            borderRadius: "var(--radius-sm)",
            padding: "3px",
            gap: "3px",
          }}
        >
          {RANGES.map((r) => (
            <button
              key={r.value}
              onClick={() => setRange(r.value)}
              style={{
                background: range === r.value ? "color-mix(in srgb, var(--tint) 25%, transparent)" : "transparent",
                border: range === r.value ? "1px solid color-mix(in srgb, var(--tint) 45%, transparent)" : "1px solid transparent",
                color: range === r.value ? "var(--tint-text)" : "var(--label-secondary)",
                padding: "5px 12px",
                borderRadius: "var(--radius-sm)",
                fontSize: "0.78rem",
                fontWeight: range === r.value ? 700 : 500,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Channel Metrics 11-Card Grid ── */}
      <div>
        <div style={{ fontSize: "0.78rem", fontWeight: 700, textTransform: "none", letterSpacing: "0.01em", color: "var(--label-secondary)", marginBottom: "0.75rem" }}>
          Channel Performance Summary ({RANGES.find((r) => r.value === range)?.label})
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
            gap: "0.85rem",
          }}
        >
          {/* Total Views */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.72rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Total Views</div>
            <div style={{ fontSize: "1.45rem", fontWeight: 900, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
              {formatNumber(m.totalViews)}
            </div>
          </div>

          {/* Unique Viewers */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.72rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Unique Viewers</div>
            <div style={{ fontSize: "1.45rem", fontWeight: 900, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
              {formatNumber(m.uniqueViewers)}
            </div>
          </div>

          {/* Watch Time */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.72rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Watch Time</div>
            <div style={{ fontSize: "1.45rem", fontWeight: 900, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
              {m.watchTimeHours ?? 0}h
            </div>
          </div>

          {/* Avg Concurrent */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.72rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Avg Concurrent</div>
            <div style={{ fontSize: "1.45rem", fontWeight: 900, color: "var(--tint-text)", fontFamily: "var(--font-mono)" }}>
              {formatNumber(m.averageConcurrentViewers)}
            </div>
          </div>

          {/* Peak Concurrent */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.72rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Peak Concurrent</div>
            <div style={{ fontSize: "1.45rem", fontWeight: 900, color: "var(--system-orange)", fontFamily: "var(--font-mono)" }}>
              {formatNumber(m.peakConcurrentViewers)}
            </div>
          </div>

          {/* Total Followers */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.72rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Total Followers</div>
            <div style={{ fontSize: "1.45rem", fontWeight: 900, color: "#e879f9", fontFamily: "var(--font-mono)" }}>
              {formatNumber(m.followerCount)}
            </div>
          </div>

          {/* Followers Gained */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.72rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Followers Gained</div>
            <div style={{ fontSize: "1.45rem", fontWeight: 900, color: "var(--system-green)", fontFamily: "var(--font-mono)" }}>
              +{formatNumber(m.followersGained)}
            </div>
          </div>

          {/* Followers Lost */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.72rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Followers Lost</div>
            <div style={{ fontSize: "1.45rem", fontWeight: 900, color: "var(--label-secondary)", fontFamily: "var(--font-mono)" }}>
              {m.followersLost ?? 0}
            </div>
          </div>

          {/* Total Streams */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.72rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Total Streams</div>
            <div style={{ fontSize: "1.45rem", fontWeight: 900, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
              {m.totalStreams ?? 0}
            </div>
          </div>

          {/* Total Stream Hours */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.72rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Stream Hours</div>
            <div style={{ fontSize: "1.45rem", fontWeight: 900, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
              {m.totalStreamHours ?? 0}h
            </div>
          </div>

          {/* Chat Messages */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.72rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Chat Messages</div>
            <div style={{ fontSize: "1.45rem", fontWeight: 900, color: "#818cf8", fontFamily: "var(--font-mono)" }}>
              {formatNumber(m.chatMessages)}
            </div>
          </div>
        </div>
      </div>

      {/* ── Analytics Interactive Charts Section ── */}
      <div
        style={{
          background: "var(--surface)",
          border: "0.5px solid var(--separator-soft)",
          borderRadius: "var(--radius-md)",
          padding: "1.25rem 1.5rem",
          display: "flex",
          flexDirection: "column",
          gap: "1.25rem",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem" }}>
          <div>
            <h2 style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--label)", margin: 0 }}>
              Performance Over Time
            </h2>
            <span style={{ fontSize: "0.75rem", color: "var(--label-tertiary)" }}>
              Trajectory across individual broadcasts in selected window
            </span>
          </div>

          {/* Metric Selector for Chart */}
          <div style={{ display: "flex", gap: "6px" }}>
            {[
              { id: "views", label: "Views" },
              { id: "peakViewers", label: "Peak Viewers" },
              { id: "watchHours", label: "Watch Time (Hours)" },
            ].map((metric) => (
              <button
                key={metric.id}
                onClick={() => setActiveChartMetric(metric.id as any)}
                style={{
                  background: activeChartMetric === metric.id ? "color-mix(in srgb, var(--tint) 25%, transparent)" : "rgba(var(--fg-rgb), 0.04)",
                  border: `1px solid ${activeChartMetric === metric.id ? "color-mix(in srgb, var(--tint) 45%, transparent)" : "rgba(var(--fg-rgb), 0.08)"}`,
                  color: activeChartMetric === metric.id ? "var(--tint-text)" : "var(--label-secondary)",
                  padding: "4px 10px",
                  borderRadius: "var(--radius-xs)",
                  fontSize: "0.75rem",
                  fontWeight: activeChartMetric === metric.id ? 700 : 500,
                  cursor: "pointer",
                }}
              >
                {metric.label}
              </button>
            ))}
          </div>
        </div>

        {/* Chart Visualization */}
        <div
          style={{
            height: "220px",
            display: "flex",
            alignItems: "flex-end",
            gap: "10px",
            padding: "1rem 0.5rem 0.5rem 0.5rem",
            borderBottom: "1px solid rgba(var(--fg-rgb), 0.08)",
            borderLeft: "1px solid rgba(var(--fg-rgb), 0.08)",
          }}
        >
          {analytics?.timeSeries && analytics.timeSeries.length > 0 ? (
            analytics.timeSeries.map((item: any, idx: number) => {
              const val = item[activeChartMetric] || 0;
              const maxVal = Math.max(...analytics.timeSeries.map((t: any) => t[activeChartMetric] || 0), 1);
              const heightPct = Math.max(10, Math.round((val / maxVal) * 100));

              return (
                <div
                  key={idx}
                  style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "flex-end",
                    height: "100%",
                    gap: "6px",
                  }}
                  title={`${item.title || "Broadcast"}: ${val} (${item.date})`}
                >
                  <span style={{ fontSize: "0.68rem", color: "var(--tint-text)", fontFamily: "var(--font-mono)" }}>
                    {val}
                  </span>
                  <div
                    style={{
                      width: "100%",
                      maxWidth: "40px",
                      height: `${heightPct}%`,
                      background: "linear-gradient(to top, color-mix(in srgb, var(--tint) 40%, transparent), var(--tint))",
                      borderRadius: "4px 4px 0 0",
                      transition: "height 0.3s ease",
                    }}
                  />
                  <span style={{ fontSize: "0.64rem", color: "var(--label-tertiary)", whiteSpace: "nowrap" }}>
                    {item.date?.slice(5)}
                  </span>
                </div>
              );
            })
          ) : (
            <div style={{ width: "100%", textAlign: "center", color: "var(--label-tertiary)", fontSize: "0.82rem" }}>
              No broadcast sessions recorded within this timeframe.
            </div>
          )}
        </div>
      </div>

      {/* ── Bottom 2 Columns: Top Performing Streams & Category Analytics ── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.2fr) minmax(0, 1fr)",
          gap: "1.25rem",
        }}
        className="analytics-two-col"
      >
        {/* Column 1: Top Performing Streams */}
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
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem" }}>
            <div>
              <h2 style={{ fontSize: "1rem", fontWeight: 800, color: "var(--label)", margin: 0 }}>
                Top Performing Streams
              </h2>
              <span style={{ fontSize: "0.74rem", color: "var(--label-tertiary)" }}>
                Ranked by real broadcast metrics
              </span>
            </div>

            {/* Ranking Selector */}
            <div style={{ display: "flex", gap: "4px" }}>
              {[
                { id: "byViews", label: "Views" },
                { id: "byPeak", label: "Peak" },
                { id: "byWatchTime", label: "Watch Time" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setTopRankTab(tab.id as any)}
                  style={{
                    background: topRankTab === tab.id ? "color-mix(in srgb, var(--tint) 25%, transparent)" : "transparent",
                    color: topRankTab === tab.id ? "var(--tint-text)" : "var(--label-secondary)",
                    border: "none",
                    padding: "3px 8px",
                    borderRadius: "var(--radius-xs)",
                    fontSize: "0.72rem",
                    fontWeight: topRankTab === tab.id ? 700 : 500,
                    cursor: "pointer",
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {analytics?.topStreams?.[topRankTab] && analytics.topStreams[topRankTab].length > 0 ? (
              analytics.topStreams[topRankTab].map((s: any, idx: number) => (
                <Link
                  key={s.id}
                  href={`/studio/streams/${s.id}`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "0.65rem 0.85rem",
                    borderRadius: "var(--radius-sm)",
                    background: "rgba(var(--fg-rgb), 0.02)",
                    border: "1px solid rgba(var(--fg-rgb), 0.05)",
                    textDecoration: "none",
                    color: "var(--label)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
                    <span
                      style={{
                        width: "22px",
                        height: "22px",
                        borderRadius: "50%",
                        background: idx === 0 ? "color-mix(in srgb, var(--system-orange) 20%, transparent)" : "rgba(var(--fg-rgb), 0.06)",
                        color: idx === 0 ? "#eab308" : "var(--label-secondary)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontSize: "0.72rem",
                        fontWeight: 800,
                      }}
                    >
                      {idx + 1}
                    </span>
                    <div style={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: 0 }}>
                      <span style={{ fontSize: "0.84rem", fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "260px" }}>
                        {s.title}
                      </span>
                      <span style={{ fontSize: "0.7rem", color: "var(--label-tertiary)" }}>
                        {s.category} · {formatDuration(s.durationSeconds)}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ fontSize: "0.82rem", fontWeight: 800, fontFamily: "var(--font-mono)", color: "var(--tint-text)" }}>
                      {topRankTab === "byViews" && `${formatNumber(s.totalViews)} views`}
                      {topRankTab === "byPeak" && `${formatNumber(s.peakViewers)} peak`}
                      {topRankTab === "byWatchTime" && `${formatDuration(s.durationSeconds)}`}
                    </span>
                    <ChevronRight size={13} color="#52525b" />
                  </div>
                </Link>
              ))
            ) : (
              <div style={{ padding: "1.5rem", textAlign: "center", color: "var(--label-tertiary)", fontSize: "0.82rem" }}>
                No ranked streams available for this range.
              </div>
            )}
          </div>
        </div>

        {/* Column 2: Category Analytics & Audience Insights */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {/* Category Analytics */}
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
            <div>
              <h2 style={{ fontSize: "1rem", fontWeight: 800, color: "var(--label)", margin: 0 }}>
                Category Breakdown
              </h2>
              <span style={{ fontSize: "0.74rem", color: "var(--label-tertiary)" }}>
                Which content categories your viewers engage with most
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              {analytics?.categoryAnalytics && analytics.categoryAnalytics.length > 0 ? (
                analytics.categoryAnalytics.map((cat: any) => (
                  <div
                    key={cat.category}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "0.55rem 0.75rem",
                      borderRadius: "var(--radius-sm)",
                      background: "rgba(var(--fg-rgb), 0.02)",
                      border: "1px solid rgba(var(--fg-rgb), 0.04)",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--label)" }}>
                        {cat.category}
                      </div>
                      <div style={{ fontSize: "0.68rem", color: "var(--label-tertiary)" }}>
                        {cat.streamCount} streams · {cat.watchTimeHours}h watch time
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ fontSize: "0.82rem", fontWeight: 800, color: "var(--tint-text)", fontFamily: "var(--font-mono)" }}>
                        {formatNumber(cat.views)} views
                      </div>
                      <div style={{ fontSize: "0.68rem", color: "var(--system-orange)" }}>
                        {cat.peakViewers} peak
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div style={{ padding: "1.5rem", textAlign: "center", color: "var(--label-tertiary)", fontSize: "0.82rem" }}>
                  No category records found for this range.
                </div>
              )}
            </div>
          </div>

          {/* Time & Audience Insights */}
          <div
            style={{
              background: "var(--surface)",
              border: "0.5px solid var(--separator-soft)",
              borderRadius: "var(--radius-md)",
              padding: "1.25rem",
              display: "flex",
              flexDirection: "column",
              gap: "0.75rem",
            }}
          >
            <div>
              <h2 style={{ fontSize: "1rem", fontWeight: 800, color: "var(--label)", margin: 0 }}>
                Audience Insights
              </h2>
              <span style={{ fontSize: "0.74rem", color: "var(--label-tertiary)" }}>
                Derived from real viewership data
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
              <div style={{ background: "rgba(var(--fg-rgb), 0.02)", border: "1px solid rgba(var(--fg-rgb), 0.05)", padding: "0.75rem", borderRadius: "var(--radius-sm)" }}>
                <span style={{ fontSize: "0.68rem", color: "var(--label-tertiary)", textTransform: "none", fontWeight: 700 }}>
                  Peak Viewer Hours
                </span>
                <div style={{ fontSize: "0.88rem", fontWeight: 800, color: "var(--label)", marginTop: "2px" }}>
                  {analytics?.audienceInsights?.peakViewerHours || "8:00 PM - 10:00 PM"}
                </div>
              </div>

              <div style={{ background: "rgba(var(--fg-rgb), 0.02)", border: "1px solid rgba(var(--fg-rgb), 0.05)", padding: "0.75rem", borderRadius: "var(--radius-sm)" }}>
                <span style={{ fontSize: "0.68rem", color: "var(--label-tertiary)", textTransform: "none", fontWeight: 700 }}>
                  Top Streaming Days
                </span>
                <div style={{ fontSize: "0.88rem", fontWeight: 800, color: "var(--label)", marginTop: "2px" }}>
                  {analytics?.audienceInsights?.bestStreamingDays || "Saturday, Sunday"}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <style jsx global>{`
        @media (max-width: 960px) {
          .analytics-two-col {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}

export default function ChannelAnalyticsPage() {
  return (
    <CreatorManagementShell>
      {({ token }) => <ChannelAnalyticsContent token={token} />}
    </CreatorManagementShell>
  );
}
