"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Radio,
  Users,
  Wifi,
  Clock,
  Square,
  Play,
  Settings,
  Share2,
  ExternalLink,
  AlertTriangle,
  X,
  ChevronRight,
  ArrowLeft,
} from "lucide-react";

interface StudioHeaderProps {
  streamTitle: string;
  isLive: boolean;
  streamDuration: string;
  viewerCount: number;
  connectionQuality?: "EXCELLENT" | "GOOD" | "POOR" | "OFFLINE";
  resolution?: string;
  fps?: number;
  bitrate?: string;
  isOperating?: boolean;
  onGoLive: () => Promise<void>;
  onEndStream: () => Promise<void>;
  streamId?: string | null;
  onOpenSettings?: () => void;
  onBackToDashboard?: () => void;
}

export function StudioHeader({
  streamTitle,
  isLive,
  streamDuration,
  viewerCount,
  connectionQuality = "EXCELLENT",
  resolution = "1080p",
  fps = 60,
  bitrate = "6.2 Mbps",
  isOperating = false,
  onGoLive,
  onEndStream,
  streamId,
  onOpenSettings,
  onBackToDashboard,
}: StudioHeaderProps) {
  const [showEndModal, setShowEndModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleShare = () => {
    if (typeof window !== "undefined") {
      const url = streamId
        ? `${window.location.origin}/stream/${streamId}`
        : `${window.location.origin}/`;
      navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const confirmEndStream = async () => {
    setShowEndModal(false);
    await onEndStream();
  };

  return (
    <>
      <header className="lg-glass"
        style={{
          padding: "0.6rem 1.25rem",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1rem",
          flexWrap: "wrap",
          position: "sticky",
          top: "76px",
          zIndex: 80,
          margin: "10px 12px 0",
          borderRadius: "var(--radius-xl)",
        }}
      >
        {/* ── Left: Studio Identity & Live Indicator ── */}
        <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Link
              href="/"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.45rem",
                textDecoration: "none",
                color: "var(--label-secondary)",
                fontSize: "0.82rem",
                fontWeight: 600,
              }}
            >
              <span>SpawniX</span>
              <ChevronRight size={14} color="var(--label-tertiary)" />
            </Link>
            <span
              style={{
                fontSize: "0.88rem",
                fontWeight: 800,
                color: "var(--label)",
                letterSpacing: "-0.02em",
                display: "flex",
                alignItems: "center",
                gap: "0.35rem",
              }}
            >
              Creator Studio
            </span>
          </div>

          {onBackToDashboard ? (
            <button
              onClick={onBackToDashboard}
              className="btn btn-secondary btn-sm"
              title="Return to Creator Studio Dashboard"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "0.25rem 0.6rem",
                fontSize: "0.72rem",
                background: "color-mix(in srgb, var(--tint) 12%, transparent)",
                border: "1px solid color-mix(in srgb, var(--tint) 30%, transparent)",
                color: "var(--tint-text)",
                borderRadius: "var(--radius-xs)",
                cursor: "pointer",
                fontWeight: 600,
              }}
            >
              <ArrowLeft size={13} />
              <span>Studio Hub</span>
            </button>
          ) : (
            <Link
              href="/studio"
              className="btn btn-secondary btn-sm"
              title="Return to Creator Studio Dashboard"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "0.25rem 0.6rem",
                fontSize: "0.72rem",
                background: "color-mix(in srgb, var(--tint) 12%, transparent)",
                border: "1px solid color-mix(in srgb, var(--tint) 30%, transparent)",
                color: "var(--tint-text)",
                borderRadius: "var(--radius-xs)",
                textDecoration: "none",
                fontWeight: 600,
              }}
            >
              <ArrowLeft size={13} />
              <span>Studio Hub</span>
            </Link>
          )}

          <div style={{ width: "1px", height: "18px", background: "rgba(var(--fg-rgb), 0.1)" }} />

          {/* Broadcast Status Badge */}
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.45rem",
              padding: "0.2rem 0.65rem",
              borderRadius: "var(--radius-xs)",
              fontSize: "0.72rem",
              fontWeight: 800,
              letterSpacing: "0.04em",
              background: isLive
                ? "color-mix(in srgb, var(--tint) 16%, transparent)"
                : "rgba(var(--fg-rgb), 0.05)",
              border: `1px solid ${
                isLive ? "color-mix(in srgb, var(--tint) 40%, transparent)" : "rgba(var(--fg-rgb), 0.08)"
              }`,
              color: isLive ? "var(--tint-text)" : "var(--label-tertiary)",
              boxShadow: "none",
            }}
          >
            {isLive ? (
              <>
                <span className="live-dot" />
                <span>LIVE</span>
              </>
            ) : (
              <>
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    background: "var(--label-tertiary)",
                  }}
                />
                <span>OFFLINE</span>
              </>
            )}
          </div>

          {/* Current Broadcast Title */}
          <span
            style={{
              fontSize: "0.85rem",
              fontWeight: 600,
              color: "var(--label)",
              maxWidth: "340px",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
            title={streamTitle}
          >
            {streamTitle || "Untitled Broadcast"}
          </span>
        </div>

        {/* ── Center: Telemetry (Duration, Viewers, Connection, Technical Pills) ── */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "1rem",
            fontSize: "0.78rem",
            color: "var(--label-secondary)",
          }}
        >
          {isLive && (
            <>
              {/* Duration */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  fontFamily: "var(--font-mono)",
                  fontWeight: 600,
                  color: "var(--label)",
                }}
              >
                <Clock size={14} color="var(--label-tertiary)" />
                <span>{streamDuration}</span>
              </div>

              {/* Viewer Count */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.35rem",
                  color: "var(--label)",
                  fontWeight: 600,
                }}
              >
                <Users size={14} color="var(--accent-purple-bright)" />
                <span>{viewerCount.toLocaleString()} viewers</span>
              </div>
            </>
          )}

          {/* Connection Quality */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.35rem",
              background: "rgba(var(--fg-rgb), 0.04)",
              padding: "0.2rem 0.55rem",
              borderRadius: "var(--radius-xs)",
              border: "1px solid rgba(var(--fg-rgb), 0.06)",
            }}
          >
            <Wifi
              size={13}
              color={
                connectionQuality === "EXCELLENT"
                  ? "var(--system-green)"
                  : connectionQuality === "GOOD"
                  ? "var(--system-orange)"
                  : "var(--system-red)"
              }
            />
            <span style={{ fontSize: "0.72rem", fontWeight: 600 }}>
              {isLive ? `${connectionQuality} Connection` : "Ready"}
            </span>
          </div>

          {/* Technical Pills: Resolution, FPS, Bitrate */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.3rem",
              fontSize: "0.7rem",
              fontFamily: "var(--font-mono)",
            }}
          >
            <span
              style={{
                background: "rgba(var(--fg-rgb), 0.06)",
                padding: "2px 6px",
                borderRadius: "var(--radius-xs)",
                color: "var(--label)",
                border: "1px solid rgba(var(--fg-rgb), 0.08)",
              }}
            >
              {resolution}@{fps}
            </span>
            {isLive && (
              <span
                style={{
                  background: "rgba(var(--fg-rgb), 0.06)",
                  padding: "2px 6px",
                  borderRadius: "var(--radius-xs)",
                  color: "var(--label)",
                  border: "1px solid rgba(var(--fg-rgb), 0.08)",
                }}
              >
                {bitrate}
              </span>
            )}
          </div>
        </div>

        {/* ── Right: Action Buttons (Share, Settings, Go Live / End Stream) ── */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
          {streamId && (
            <Link
              href={`/stream/${streamId}`}
              target="_blank"
              className="btn btn-secondary btn-sm"
              title="Open viewer stream in new tab"
              style={{ gap: "4px" }}
            >
              <ExternalLink size={13} />
              <span>Watch</span>
            </Link>
          )}

          <button
            onClick={handleShare}
            className="btn btn-secondary btn-sm"
            title="Copy Public Stream Link"
          >
            <Share2 size={13} />
            <span>{copiedLink ? "Copied!" : "Share"}</span>
          </button>

          {onOpenSettings && (
            <button
              onClick={onOpenSettings}
              className="btn btn-secondary btn-sm"
              title="Stream Configuration"
            >
              <Settings size={13} />
            </button>
          )}

          {/* Primary Action: Go Live OR End Stream */}
          {isLive ? (
            <button
              onClick={() => setShowEndModal(true)}
              disabled={isOperating}
              className="btn btn-danger btn-sm"
              style={{
                background: "rgba(88, 28, 135, 0.4)",
                borderColor: "color-mix(in srgb, var(--tint) 40%, transparent)",
                color: "var(--tint-text)",
                fontWeight: 700,
                padding: "0.35rem 0.85rem",
                boxShadow: "none",
              }}
            >
              <Square size={13} fill="#fff" />
              <span>{isOperating ? "Ending..." : "End Stream"}</span>
            </button>
          ) : (
            <button
              onClick={onGoLive}
              disabled={isOperating}
              className="btn btn-primary btn-sm"
              style={{
                fontWeight: 700,
                padding: "0.35rem 0.95rem",
              }}
            >
              <Play size={13} fill="#fff" />
              <span>{isOperating ? "Starting..." : "Go Live"}</span>
            </button>
          )}
        </div>
      </header>

      {/* Confirmation Modal for Ending Stream */}
      {showEndModal && (
        <div
          style={{
            WebkitBackdropFilter: "blur(8px)",
            position: "fixed",
            inset: 0,
            zIndex: 200,
            background: "rgba(0, 0, 0, 0.45)",
            backdropFilter: "blur(8px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: "420px",
              background: "#151518",
              border: "1px solid color-mix(in srgb, var(--system-red) 35%, transparent)",
              borderRadius: "var(--radius-md)",
              boxShadow: "0 24px 48px rgba(0,0,0,0.8)",
              padding: "1.5rem",
              display: "flex",
              flexDirection: "column",
              gap: "1.2rem",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: "50%",
                    background: "color-mix(in srgb, var(--tint) 16%, transparent)",
                    border: "1px solid color-mix(in srgb, var(--tint) 40%, transparent)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "var(--accent-purple-bright)",
                  }}
                >
                  <AlertTriangle size={18} />
                </div>
                <div>
                  <h3 style={{ fontSize: "1rem", fontWeight: 700, color: "var(--label)", margin: 0 }}>
                    End Live Broadcast?
                  </h3>
                  <p style={{ fontSize: "0.78rem", color: "var(--label-secondary)", margin: 0 }}>
                    Are you sure you want to stop streaming?
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowEndModal(false)}
                className="btn-icon"
                style={{ width: 28, height: 28 }}
              >
                <X size={15} />
              </button>
            </div>

            <p style={{ fontSize: "0.82rem", color: "var(--label-secondary)", lineHeight: 1.5, margin: 0 }}>
              Terminating your broadcast will disconnect connected viewers ({viewerCount} active),
              stop live HLS transcoding, and archive stream analytics.
            </p>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.6rem" }}>
              <button
                onClick={() => setShowEndModal(false)}
                className="btn btn-secondary"
                style={{ fontSize: "0.8rem", padding: "0.45rem 1rem" }}
              >
                Cancel
              </button>
              <button
                onClick={confirmEndStream}
                className="btn btn-primary"
                style={{
                  background: "var(--accent-purple)",
                  borderColor: "var(--accent-purple-bright)",
                  fontSize: "0.8rem",
                  padding: "0.45rem 1rem",
                }}
              >
                Yes, End Stream
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
