"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Eye,
  Users,
  Flame,
  Clock,
  MessageSquare,
  Scissors,
  Check,
  Save,
  Image as ImageIcon,
  Tag,
  AlertCircle,
  TrendingUp,
  Activity,
  Layers,
  Sparkles,
} from "lucide-react";
import { CreatorManagementShell } from "../../../../components/studio/CreatorManagementShell";
import { api } from "../../../../lib/api";

const CATEGORIES = [
  "BGMI",
  "VALORANT",
  "JUST_CHATTING",
  "MINECRAFT",
  "GTA_V",
  "ESPORTS",
  "CODING",
  "MUSIC",
];

function StreamDetailPageContent({ token }: { token: string | null }) {
  const params = useParams();
  const router = useRouter();
  const streamId = params.streamId as string;

  const [stream, setStream] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  // Editable metadata state
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [streamCategory, setStreamCategory] = useState("JUST_CHATTING");
  const [language, setLanguage] = useState("English");
  const [tagsInput, setTagsInput] = useState("");
  const [thumbnailUrl, setThumbnailUrl] = useState("");

  const loadStreamDetails = useCallback(async () => {
    if (!token || !streamId) return;
    setLoading(true);
    try {
      const res = await api.dashboard.getPastStream(streamId, token);
      if (res.success && res.data) {
        setStream(res.data);
        setTitle(res.data.title || "");
        setDescription(res.data.description || "");
        setStreamCategory(res.data.streamCategory || "JUST_CHATTING");
        setLanguage(res.data.language || "English");
        setTagsInput(Array.isArray(res.data.tags) ? res.data.tags.join(", ") : "");
        setThumbnailUrl(res.data.thumbnailUrl || "");
      } else {
        setErrorMsg(res.error || "Failed to load stream details");
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to load stream details");
    } finally {
      setLoading(false);
    }
  }, [token, streamId]);

  useEffect(() => {
    loadStreamDetails();
  }, [loadStreamDetails]);

  const handleSaveChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !streamId) return;
    setSaving(true);
    setErrorMsg("");
    setSaveSuccess(false);

    try {
      const tags = tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await api.dashboard.updatePastStream(
        streamId,
        {
          title,
          description,
          thumbnailUrl,
          streamCategory,
          tags,
        },
        token
      );

      if (res.success) {
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3000);
      } else {
        setErrorMsg(res.error || "Failed to update stream metadata");
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Failed to update stream metadata");
    } finally {
      setSaving(false);
    }
  };

  const formatDuration = (secs?: number) => {
    if (!secs) return "0m";
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) return `${h}h ${m}m ${s}s`;
    return `${m}m ${s}s`;
  };

  const formatNumber = (num?: number) => {
    if (!num && num !== 0) return "0";
    if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return num.toLocaleString();
  };

  const formatDate = (dateStr?: string | Date) => {
    if (!dateStr) return "—";
    return new Date(dateStr).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  if (loading) {
    return (
      <div style={{ padding: "3rem", textAlign: "center", color: "var(--label-secondary)" }}>
        Loading broadcast record...
      </div>
    );
  }

  if (!stream) {
    return (
      <div style={{ padding: "3rem", textAlign: "center", color: "var(--system-red)" }}>
        {errorMsg || "Broadcast not found."}
        <div style={{ marginTop: "1rem" }}>
          <Link href="/studio/streams" style={{ color: "var(--tint-text)", textDecoration: "underline" }}>
            Return to Previous Streams
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.75rem" }}>
      {/* ── Top Bar: Back & Title ── */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "1rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <Link
            href="/studio/streams"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: "36px",
              height: "36px",
              borderRadius: "var(--radius-sm)",
              background: "rgba(var(--fg-rgb), 0.05)",
              border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))",
              color: "var(--label)",
              textDecoration: "none",
            }}
          >
            <ArrowLeft size={16} />
          </Link>
          <div>
            <div style={{ fontSize: "0.72rem", color: "var(--accent-purple-bright, var(--tint-text))", fontWeight: 700, textTransform: "none" }}>
              Stream Details & Analytics
            </div>
            <h1 style={{ fontSize: "1.5rem", fontWeight: 900, color: "var(--label)", margin: "2px 0 0 0" }}>
              {stream.title}
            </h1>
            <span style={{ fontSize: "0.76rem", color: "var(--label-tertiary)" }}>
              Broadcast ended on {formatDate(stream.endedAt || stream.createdAt)}
            </span>
          </div>
        </div>

        {/* Status Badge */}
        <div
          style={{
            padding: "4px 12px",
            borderRadius: "var(--radius-sm)",
            background: "color-mix(in srgb, var(--tint) 15%, transparent)",
            border: "1px solid color-mix(in srgb, var(--tint) 30%, transparent)",
            color: "var(--tint-text)",
            fontSize: "0.78rem",
            fontWeight: 700,
            textTransform: "none",
            letterSpacing: "0.01em",
          }}
        >
          {stream.status}
        </div>
      </div>

      {/* ── Immutable Stream Analytics Overview Grid ── */}
      <div>
        <div style={{ fontSize: "0.78rem", fontWeight: 700, textTransform: "none", letterSpacing: "0.01em", color: "var(--label-secondary)", marginBottom: "0.75rem" }}>
          Stream Technical Metrics (Immutable)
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
            <div style={{ fontSize: "0.7rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Total Views</div>
            <div style={{ fontSize: "1.4rem", fontWeight: 900, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
              {formatNumber(stream.totalViews)}
            </div>
          </div>

          {/* Unique Viewers */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.7rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Unique Viewers</div>
            <div style={{ fontSize: "1.4rem", fontWeight: 900, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
              {formatNumber(stream.uniqueViewers)}
            </div>
          </div>

          {/* Avg Concurrent */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.7rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Avg Concurrent</div>
            <div style={{ fontSize: "1.4rem", fontWeight: 900, color: "var(--tint-text)", fontFamily: "var(--font-mono)" }}>
              {formatNumber(stream.averageConcurrentViewers)}
            </div>
          </div>

          {/* Peak Concurrent */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.7rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Peak Viewers</div>
            <div style={{ fontSize: "1.4rem", fontWeight: 900, color: "var(--system-orange)", fontFamily: "var(--font-mono)" }}>
              {formatNumber(stream.peakConcurrentViewers)}
            </div>
          </div>

          {/* Watch Time */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.7rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Watch Time</div>
            <div style={{ fontSize: "1.4rem", fontWeight: 900, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
              {stream.watchTimeHours}h
            </div>
          </div>

          {/* Avg Watch Duration */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.7rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Avg Watch Time</div>
            <div style={{ fontSize: "1.4rem", fontWeight: 900, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
              {formatDuration(stream.averageWatchDurationSeconds)}
            </div>
          </div>

          {/* Followers Gained */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.7rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Followers Gained</div>
            <div style={{ fontSize: "1.4rem", fontWeight: 900, color: "var(--system-green)", fontFamily: "var(--font-mono)" }}>
              +{stream.followersGained}
            </div>
          </div>

          {/* Chat Messages */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.7rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Chat Messages</div>
            <div style={{ fontSize: "1.4rem", fontWeight: 900, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
              {formatNumber(stream.chatMessagesCount)}
            </div>
          </div>

          {/* Clips Created */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.7rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Clips Created</div>
            <div style={{ fontSize: "1.4rem", fontWeight: 900, color: "#818cf8", fontFamily: "var(--font-mono)" }}>
              {stream.clipsCount}
            </div>
          </div>

          {/* Duration */}
          <div style={{ background: "var(--bg-glass-card, rgba(18, 18, 22, 0.7))", border: "1px solid var(--border-subtle, rgba(var(--fg-rgb), 0.08))", borderRadius: "var(--radius-sm)", padding: "0.9rem 1rem" }}>
            <div style={{ fontSize: "0.7rem", color: "var(--label-tertiary)", fontWeight: 600 }}>Stream Duration</div>
            <div style={{ fontSize: "1.4rem", fontWeight: 900, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
              {formatDuration(stream.durationSeconds)}
            </div>
          </div>
        </div>
      </div>

      {/* ── Stream Performance Timeline Chart ── */}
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
              Concurrent Viewers Timeline
            </h2>
            <span style={{ fontSize: "0.74rem", color: "var(--label-tertiary)" }}>
              Real viewer trajectory throughout this broadcast
            </span>
          </div>

          {!stream.hasGranularTimeSeries && (
            <span
              style={{
                fontSize: "0.72rem",
                color: "var(--system-yellow)",
                background: "color-mix(in srgb, var(--system-orange) 10%, transparent)",
                border: "1px solid color-mix(in srgb, var(--system-orange) 25%, transparent)",
                padding: "2px 8px",
                borderRadius: "var(--radius-xs)",
              }}
            >
              Session Milestones (High-frequency per-second snapshot storage pending)
            </span>
          )}
        </div>

        {/* Timeline Chart Visual */}
        <div
          style={{
            height: "190px",
            display: "flex",
            alignItems: "flex-end",
            gap: "12px",
            padding: "12px 1rem",
            borderBottom: "1px solid rgba(var(--fg-rgb), 0.08)",
            borderLeft: "1px solid rgba(var(--fg-rgb), 0.08)",
            position: "relative",
          }}
        >
          {stream.timeline && stream.timeline.length > 0 ? (
            stream.timeline.map((pt: any, i: number) => {
              const maxViewers = Math.max(stream.peakConcurrentViewers, 1);
              const heightPct = Math.max(14, Math.round((pt.viewers / maxViewers) * 100));
              return (
                <div
                  key={i}
                  style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "flex-end",
                    height: "100%",
                    gap: "6px",
                  }}
                  title={`${pt.label || "Milestone"}: ${pt.viewers} viewers at ${new Date(pt.timestamp).toLocaleTimeString()}`}
                >
                  <span style={{ fontSize: "0.7rem", color: "var(--tint-text)", fontWeight: 700 }}>
                    {pt.viewers}
                  </span>
                  <div
                    style={{
                      width: "100%",
                      maxWidth: "48px",
                      height: `${heightPct}%`,
                      background:
                        pt.label === "Peak"
                          ? "linear-gradient(to top, var(--tint-pressed), var(--tint), #f97316)"
                          : "linear-gradient(to top, color-mix(in srgb, var(--tint) 40%, transparent), var(--tint))",
                      borderRadius: "4px 4px 0 0",
                      transition: "height 0.3s ease",
                      border: pt.label === "Peak" ? "1px solid #f97316" : "none",
                    }}
                  />
                  <span style={{ fontSize: "0.65rem", color: "var(--label-tertiary)", whiteSpace: "nowrap" }}>
                    {pt.label || new Date(pt.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
              );
            })
          ) : (
            <div style={{ width: "100%", textAlign: "center", color: "var(--label-tertiary)", fontSize: "0.82rem" }}>
              Timeline data points will populate here once viewer sessions finish aggregating.
            </div>
          )}
        </div>
      </div>

      {/* ── Edit Stream Metadata Form ── */}
      <div
        style={{
          background: "var(--surface)",
          border: "0.5px solid var(--separator-soft)",
          borderRadius: "var(--radius-md)",
          padding: "1.5rem",
        }}
      >
        <div style={{ marginBottom: "1.25rem" }}>
          <h2 style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--label)", margin: 0 }}>
            Edit Stream Information
          </h2>
          <p style={{ fontSize: "0.78rem", color: "var(--label-secondary)", margin: "4px 0 0 0" }}>
            Update public recording title, tags, description, and thumbnail poster. Historical metrics remain immutable.
          </p>
        </div>

        <form onSubmit={handleSaveChanges} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
          {/* Row 1: Title & Category */}
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 2fr) minmax(0, 1fr)", gap: "1rem" }} className="form-two-col">
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--label)" }}>
                Broadcast Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                style={{
                  background: "rgba(var(--fg-rgb), 0.04)",
                  border: "1px solid rgba(var(--fg-rgb), 0.1)",
                  borderRadius: "var(--radius-sm)",
                  padding: "0.6rem 0.85rem",
                  color: "var(--label)",
                  fontSize: "0.85rem",
                  outline: "none",
                }}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--label)" }}>
                Category
              </label>
              <select
                value={streamCategory}
                onChange={(e) => setStreamCategory(e.target.value)}
                style={{
                  background: "var(--bg-tertiary)",
                  border: "1px solid rgba(var(--fg-rgb), 0.1)",
                  borderRadius: "var(--radius-sm)",
                  padding: "0.6rem 0.85rem",
                  color: "var(--label)",
                  fontSize: "0.85rem",
                  outline: "none",
                  cursor: "pointer",
                }}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 2: Language & Tags */}
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 2fr)", gap: "1rem" }} className="form-two-col">
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--label)" }}>
                Broadcast Language
              </label>
              <input
                type="text"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                placeholder="e.g. English, Hindi"
                style={{
                  background: "rgba(var(--fg-rgb), 0.04)",
                  border: "1px solid rgba(var(--fg-rgb), 0.1)",
                  borderRadius: "var(--radius-sm)",
                  padding: "0.6rem 0.85rem",
                  color: "var(--label)",
                  fontSize: "0.85rem",
                  outline: "none",
                }}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--label)" }}>
                Tags (comma separated)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="e.g. Competitive, Ranked, SoloQ, Highlights"
                style={{
                  background: "rgba(var(--fg-rgb), 0.04)",
                  border: "1px solid rgba(var(--fg-rgb), 0.1)",
                  borderRadius: "var(--radius-sm)",
                  padding: "0.6rem 0.85rem",
                  color: "var(--label)",
                  fontSize: "0.85rem",
                  outline: "none",
                }}
              />
            </div>
          </div>

          {/* Description */}
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--label)" }}>
              Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Tell viewers what this stream was about..."
              style={{
                background: "rgba(var(--fg-rgb), 0.04)",
                border: "1px solid rgba(var(--fg-rgb), 0.1)",
                borderRadius: "var(--radius-sm)",
                padding: "0.6rem 0.85rem",
                color: "var(--label)",
                fontSize: "0.85rem",
                outline: "none",
                resize: "vertical",
              }}
            />
          </div>

          {/* Thumbnail URL */}
          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--label)" }}>
              Thumbnail Image URL
            </label>
            <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
              <input
                type="url"
                value={thumbnailUrl}
                onChange={(e) => setThumbnailUrl(e.target.value)}
                placeholder="https://images.unsplash.com/..."
                style={{
                  flex: 1,
                  background: "rgba(var(--fg-rgb), 0.04)",
                  border: "1px solid rgba(var(--fg-rgb), 0.1)",
                  borderRadius: "var(--radius-sm)",
                  padding: "0.6rem 0.85rem",
                  color: "var(--label)",
                  fontSize: "0.85rem",
                  outline: "none",
                }}
              />
              {thumbnailUrl && (
                <div
                  style={{
                    width: "48px",
                    height: "36px",
                    borderRadius: "var(--radius-xs)",
                    background: `url(${thumbnailUrl}) center/cover no-repeat`,
                    border: "1px solid rgba(var(--fg-rgb), 0.2)",
                  }}
                />
              )}
            </div>
          </div>

          {/* Feedback & Actions */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "0.5rem" }}>
            <div>
              {saveSuccess && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", color: "var(--system-green)", fontSize: "0.82rem" }}>
                  <Check size={14} /> Metadata saved successfully!
                </span>
              )}
              {errorMsg && (
                <span style={{ display: "inline-flex", alignItems: "center", gap: "5px", color: "var(--system-red)", fontSize: "0.82rem" }}>
                  <AlertCircle size={14} /> {errorMsg}
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                background: "var(--tint)",
                color: "#fff",
                padding: "0.65rem 1.4rem",
                borderRadius: "var(--radius-sm)",
                fontWeight: 700,
                fontSize: "0.85rem",
                border: "none",
                cursor: saving ? "not-allowed" : "pointer",
                boxShadow: "0 4px 14px color-mix(in srgb, var(--tint) 30%, transparent)",
              }}
            >
              <Save size={15} />
              <span>{saving ? "Saving..." : "Save Changes"}</span>
            </button>
          </div>
        </form>
      </div>

      <style jsx global>{`
        @media (max-width: 768px) {
          .form-two-col {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
}

export default function StreamDetailPage() {
  return (
    <CreatorManagementShell>
      {({ token }) => <StreamDetailPageContent token={token} />}
    </CreatorManagementShell>
  );
}
