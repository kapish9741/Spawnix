"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import Hls from "hls.js";

interface StreamMonitorViewProps {
  streamConfig: {
    serverUrl: string;
    streamKey: string;
    hlsUrl: string;
    embedUrl?: string;
  } | null;
  isLive: boolean;
  streamTitle?: string;
  streamCategory?: string;
  startedAt?: string;
  viewerCount?: number;
  totalViews?: number;
  peakViewers?: number;
  onGoLive: () => Promise<void>;
  onEndStream: () => Promise<void>;
  onViewAsAudience?: () => void;
  isOperating?: boolean;
}

export function StreamMonitorView({
  streamConfig,
  isLive,
  streamTitle,
  streamCategory,
  startedAt,
  viewerCount = 0,
  totalViews = 0,
  peakViewers = 0,
  onGoLive,
  onEndStream,
  onViewAsAudience,
  isOperating = false,
}: StreamMonitorViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [isIngesting, setIsIngesting] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [volume, setVolume] = useState(0.8);
  const [resolution, setResolution] = useState<string | null>(null);
  const [liveElapsed, setLiveElapsed] = useState(0);
  const [copySuccess, setCopySuccess] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const probeIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Live broadcast uptime timer
  useEffect(() => {
    if (isLive && startedAt) {
      const startTs = new Date(startedAt).getTime();
      timerRef.current = setInterval(() => {
        setLiveElapsed(Math.max(0, Math.floor((Date.now() - startTs) / 1000)));
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
      setLiveElapsed(0);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isLive, startedAt]);

  const formatDuration = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return h > 0
      ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
      : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const cleanupHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
  }, []);

  const initPlayer = useCallback(() => {
    if (!streamConfig?.hlsUrl || !videoRef.current) return;

    cleanupHls();
    const video = videoRef.current;

    if (Hls.isSupported()) {
      const hls = new Hls({
        liveSyncDurationCount: 2,
        liveMaxLatencyDurationCount: 5,
        maxLiveSyncPlaybackRate: 1.5,
        enableWorker: true,
        lowLatencyMode: true,
      });
      hlsRef.current = hls;

      hls.loadSource(streamConfig.hlsUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
        setIsIngesting(true);
        video.muted = true;
        video.play().then(() => setIsPlaying(true)).catch(() => {});

        if (data.levels && data.levels.length > 0) {
          const l = data.levels[0];
          if (l.width && l.height) {
            setResolution(`${l.width}x${l.height}`);
          }
        }
      });

      hls.on(Hls.Events.LEVEL_LOADED, (_e, data) => {
        setIsIngesting(true);
      });

      hls.on(Hls.Events.ERROR, (_e, data) => {
        if (data.fatal) {
          setIsIngesting(false);
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              // Stream offline or chunk 404, retry silently
              setTimeout(() => {
                if (hlsRef.current) {
                  hls.startLoad();
                }
              }, 2500);
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              hls.recoverMediaError();
              break;
            default:
              cleanupHls();
              break;
          }
        }
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      // Native Safari HLS
      video.src = streamConfig.hlsUrl;
      video.muted = true;
      video.play().then(() => {
        setIsIngesting(true);
        setIsPlaying(true);
      }).catch(() => {
        setIsIngesting(false);
      });
    }
  }, [streamConfig?.hlsUrl, cleanupHls]);

  useEffect(() => {
    initPlayer();
    probeIntervalRef.current = setInterval(() => {
      if (!isIngesting && streamConfig?.hlsUrl) {
        initPlayer();
      }
    }, 4000);

    return () => {
      cleanupHls();
      if (probeIntervalRef.current) clearInterval(probeIntervalRef.current);
    };
  }, [initPlayer, isIngesting, streamConfig?.hlsUrl, cleanupHls]);

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
      setIsPlaying(false);
    } else {
      videoRef.current.play().then(() => setIsPlaying(true)).catch(() => {});
    }
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    const nextMuted = !isMuted;
    videoRef.current.muted = nextMuted;
    setIsMuted(nextMuted);
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    if (videoRef.current) {
      videoRef.current.volume = val;
      if (val === 0) {
        videoRef.current.muted = true;
        setIsMuted(true);
      } else if (isMuted) {
        videoRef.current.muted = false;
        setIsMuted(false);
      }
    }
  };

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopySuccess(label);
      setTimeout(() => setCopySuccess(null), 2000);
    });
  };

  return (
    <div
      style={{
        background: "var(--bg-card)",
        border: `1px solid ${isLive ? "var(--accent-red-border)" : "var(--border-subtle)"}`,
        borderRadius: "var(--radius-xl)",
        overflow: "hidden",
        boxShadow: "none",
        transition: "border-color 0.2s ease",
      }}
    >
      {/* ── Top Bar: Dual Status & Broadcast Controls ── */}
      <div
        style={{
          padding: "1rem 1.25rem",
          background: "linear-gradient(180deg, rgba(20,20,24,0.95) 0%, rgba(14,14,17,0.95) 100%)",
          borderBottom: "1px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "0.85rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
          {/* Streamer Monitor Badge */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
            <span style={{ fontSize: "1.1rem" }}>📺</span>
            <span style={{ fontWeight: 800, fontSize: "0.95rem", letterSpacing: "-0.02em", color: "var(--label)" }}>
              STREAM VIEW
            </span>
            <span
              style={{
                fontSize: "0.68rem",
                textTransform: "none",
                letterSpacing: "0.01em",
                padding: "0.15rem 0.45rem",
                borderRadius: "var(--radius-xs)",
                background: "rgba(var(--fg-rgb), 0.08)",
                color: "var(--text-secondary)",
                fontWeight: 600,
              }}
            >
              Studio Monitor
            </span>
          </div>

          {/* Ingest Status Pill */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              padding: "0.25rem 0.65rem",
              borderRadius: "var(--radius-pill)",
              fontSize: "0.75rem",
              fontWeight: 600,
              background: isIngesting ? "color-mix(in srgb, var(--system-green) 12%, transparent)" : "rgba(100, 116, 139, 0.15)",
              border: `1px solid ${isIngesting ? "color-mix(in srgb, var(--system-green) 30%, transparent)" : "rgba(100, 116, 139, 0.3)"}`,
              color: isIngesting ? "#4ade80" : "var(--text-muted)",
            }}
          >
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: isIngesting ? "#4ade80" : "var(--text-muted)",
                boxShadow: "none",
              }}
            />
            {isIngesting ? "OBS Ingest Connected" : "OBS Ingest Offline"}
          </div>

          {/* Broadcast Visibility Pill */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.45rem",
              padding: "0.25rem 0.75rem",
              borderRadius: "var(--radius-pill)",
              fontSize: "0.75rem",
              fontWeight: 700,
              background: isLive ? "var(--accent-red-dim)" : "color-mix(in srgb, var(--system-orange) 12%, transparent)",
              border: `1px solid ${isLive ? "var(--accent-red-border)" : "color-mix(in srgb, var(--system-orange) 30%, transparent)"}`,
              color: isLive ? "var(--accent-red-bright)" : "#facc15",
            }}
          >
            <span
              className={isLive ? "status-dot live" : undefined}
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: isLive ? "var(--tint)" : "#facc15",
                display: "inline-block",
              }}
            />
            {isLive ? "ON AIR (Audience Live)" : "OFF AIR (Private Preview)"}
            {isLive && liveElapsed > 0 && (
              <span style={{ fontFamily: "var(--font-mono)", fontWeight: 500, color: "var(--text-primary)", marginLeft: "0.2rem" }}>
                {formatDuration(liveElapsed)}
              </span>
            )}
          </div>

          {/* Real-time Live Viewers Pill */}
          {isLive && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.4rem",
                padding: "0.25rem 0.75rem",
                borderRadius: "var(--radius-pill)",
                fontSize: "0.75rem",
                fontWeight: 700,
                background: "color-mix(in srgb, var(--system-red) 15%, transparent)",
                border: "1px solid color-mix(in srgb, var(--system-red) 45%, transparent)",
                color: "#fca5a5",
              }}
            >
              <span>👥</span>
              <span>{viewerCount} Live Viewers</span>
            </div>
          )}
        </div>

        {/* Action Buttons: Go Live / End Stream + View as Audience */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
          {onViewAsAudience && (
            <button
              onClick={onViewAsAudience}
              className="btn btn-secondary btn-sm"
              title="Switch to public viewer perspective"
              style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}
            >
              <span>👁️</span>
              <span>View as Audience</span>
            </button>
          )}

          {!isLive ? (
            <button
              id="stream-view-go-live"
              onClick={onGoLive}
              disabled={isOperating}
              className="btn btn-go-live btn-sm"
              style={{
                boxShadow: "none",
              }}
            >
              {isOperating ? (
                <><span className="animate-spin" style={{ display: "inline-block" }}>⟳</span> Starting...</>
              ) : (
                <>🔴 Go Live</>
              )}
            </button>
          ) : (
            <button
              id="stream-view-end-stream"
              onClick={onEndStream}
              disabled={isOperating}
              className="btn btn-danger btn-sm"
              style={{ fontWeight: 700 }}
            >
              {isOperating ? (
                <><span className="animate-spin" style={{ display: "inline-block" }}>⟳</span> Ending...</>
              ) : (
                <>⬛ End Stream</>
              )}
            </button>
          )}
        </div>
      </div>

      {/* ── Banner: Contextual Stream Guidance ── */}
      <div
        style={{
          padding: "0.5rem 1.25rem",
          background: isLive
            ? "color-mix(in srgb, var(--system-red) 8%, transparent)"
            : isIngesting
            ? "color-mix(in srgb, var(--system-orange) 8%, transparent)"
            : "rgba(30, 41, 59, 0.3)",
          borderBottom: "1px solid var(--border-subtle)",
          fontSize: "0.8rem",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          color: isLive ? "#fca5a5" : isIngesting ? "#fef08a" : "var(--text-secondary)",
        }}
      >
        <span>
          {isLive
            ? "🔴 You are broadcasting live to your audience. Viewers are actively watching this stream."
            : isIngesting
            ? "🟡 Private Preview active: OBS is streaming video, but you are not On Air yet. Click 'Go Live' to show your stream to the audience!"
            : "⚪ Standby Mode: Connect OBS Studio to start previewing your broadcast."}
        </span>
        {resolution && isIngesting && (
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "0.75rem",
              background: "rgba(0,0,0,0.4)",
              padding: "0.15rem 0.5rem",
              borderRadius: "var(--radius-xs)",
              color: "#fff",
            }}
          >
            {resolution}
          </span>
        )}
      </div>

      {/* ── Centerpiece: Live Video Monitor Player ── */}
      <div
        style={{
          position: "relative",
          width: "100%",
          paddingTop: "56.25%", // 16:9 Aspect Ratio
          background: "#000",
          overflow: "hidden",
        }}
      >
        {/* Video Element (Active when OBS is pushing) */}
        <video
          ref={videoRef}
          playsInline
          muted={isMuted}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            objectFit: "contain",
            background: "#050505",
            display: isIngesting ? "block" : "none",
          }}
        />

        {/* Standby / Offline Screen when OBS is NOT ingesting */}
        {!isIngesting && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: "2rem",
              textAlign: "center",
              background: "radial-gradient(ellipse at center, #15151b 0%, #080809 100%)",
            }}
          >
            {/* Animated Radar Rings */}
            <div style={{ position: "relative", width: 72, height: 72, marginBottom: "1rem" }}>
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  borderRadius: "50%",
                  border: "2px solid color-mix(in srgb, var(--system-red) 20%, transparent)",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  borderRadius: "50%",
                  border: "2px solid color-mix(in srgb, var(--system-red) 40%, transparent)",
                  animation: "radar-ring 2.5s ease-out infinite",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "1.8rem",
                }}
              >
                📡
              </div>
            </div>

            <h3 style={{ fontSize: "1.15rem", fontWeight: 800, marginBottom: "0.35rem", color: "var(--label)" }}>
              Waiting for OBS Encoder Ingest
            </h3>
            <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem", maxWidth: "460px", marginBottom: "1.25rem", lineHeight: "1.5" }}>
              Start streaming from OBS Studio to preview your audio &amp; video monitor here. Once connected, you can review your broadcast and click <strong>Go Live</strong> when ready.
            </p>

            {/* Quick Ingest Credentials helper */}
            {streamConfig && (
              <div
                style={{
                  display: "flex",
                  gap: "0.6rem",
                  flexWrap: "wrap",
                  justifyContent: "center",
                  background: "rgba(0,0,0,0.5)",
                  padding: "0.75rem 1rem",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border-subtle)",
                }}
              >
                <button
                  onClick={() => handleCopy(streamConfig.serverUrl, "URL")}
                  className="btn btn-secondary btn-sm"
                  style={{ fontSize: "0.75rem" }}
                >
                  {copySuccess === "URL" ? "✓ Copied RTMP URL" : "📋 Copy RTMP Server URL"}
                </button>
                <button
                  onClick={() => handleCopy(streamConfig.streamKey, "KEY")}
                  className="btn btn-secondary btn-sm"
                  style={{ fontSize: "0.75rem" }}
                >
                  {copySuccess === "KEY" ? "✓ Copied Stream Key" : "🔑 Copy Stream Key"}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Video Overlay Controls (Visible on hover when ingesting) */}
        {isIngesting && (
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              right: 0,
              padding: "0.75rem 1rem",
              background: "linear-gradient(transparent, rgba(0,0,0,0.85))",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "1rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
              {/* Play / Pause Toggle */}
              <button
                onClick={togglePlay}
                style={{
                  background: "rgba(var(--fg-rgb), 0.15)",
                  border: "none",
                  color: "var(--label)",
                  borderRadius: "var(--radius-sm)",
                  padding: "0.3rem 0.6rem",
                  cursor: "pointer",
                  fontSize: "0.85rem",
                }}
              >
                {isPlaying ? "⏸" : "▶"}
              </button>

              {/* Audio Mute / Unmute (default muted to prevent echo) */}
              <button
                onClick={toggleMute}
                style={{
                  background: isMuted ? "color-mix(in srgb, var(--system-red) 25%, transparent)" : "rgba(var(--fg-rgb), 0.15)",
                  border: `1px solid ${isMuted ? "color-mix(in srgb, var(--system-red) 40%, transparent)" : "transparent"}`,
                  color: isMuted ? "#fca5a5" : "#fff",
                  borderRadius: "var(--radius-sm)",
                  padding: "0.3rem 0.6rem",
                  cursor: "pointer",
                  fontSize: "0.85rem",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.35rem",
                }}
                title={isMuted ? "Unmute audio monitor" : "Mute audio monitor (prevent echo)"}
              >
                <span>{isMuted ? "🔇 Muted" : "🔊 Live Audio"}</span>
              </button>

              {/* Volume Slider */}
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                style={{ width: "70px", accentColor: "var(--accent-red)" }}
              />

              <span style={{ fontSize: "0.72rem", color: "rgba(var(--fg-rgb), 0.6)" }}>
                (Monitor is muted to prevent mic echo)
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              {/* Refresh / Re-sync */}
              <button
                onClick={initPlayer}
                style={{
                  background: "rgba(var(--fg-rgb), 0.1)",
                  border: "none",
                  color: "var(--label)",
                  borderRadius: "var(--radius-sm)",
                  padding: "0.3rem 0.6rem",
                  cursor: "pointer",
                  fontSize: "0.78rem",
                }}
                title="Resync live edge"
              >
                🔄 Resync
              </button>

              {/* Fullscreen */}
              <button
                onClick={() => {
                  if (videoRef.current) {
                    if (videoRef.current.requestFullscreen) videoRef.current.requestFullscreen();
                  }
                }}
                style={{
                  background: "rgba(var(--fg-rgb), 0.1)",
                  border: "none",
                  color: "var(--label)",
                  borderRadius: "var(--radius-sm)",
                  padding: "0.3rem 0.6rem",
                  cursor: "pointer",
                  fontSize: "0.78rem",
                }}
                title="Fullscreen Monitor"
              >
                ⛶
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── Bottom Telemetry Strip ── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: "0.75rem",
          padding: "1rem 1.25rem",
          background: "var(--bg-subtle)",
          borderTop: "1px solid var(--border-subtle)",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "0.2rem" }}>
          <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>
            Broadcast Mode
          </span>
          <span style={{ fontSize: "0.85rem", fontWeight: 700, color: isLive ? "var(--accent-red-bright)" : "#facc15" }}>
            {isLive ? "🔴 Public Live Broadcast" : "🔒 Private Studio Preview"}
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.2rem" }}>
          <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>
            Encoder Ingest Feed
          </span>
          <span style={{ fontSize: "0.85rem", fontWeight: 700, color: isIngesting ? "#4ade80" : "var(--text-muted)" }}>
            {isIngesting ? "Active (MediaMTX RTMP)" : "Waiting for Connection"}
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.2rem" }}>
          <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>
            Live Stream Title
          </span>
          <span
            style={{
              fontSize: "0.85rem",
              fontWeight: 600,
              color: "var(--text-primary)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {streamTitle || "Untitled Stream"}
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "0.2rem" }}>
          <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>
            Category
          </span>
          <span style={{ fontSize: "0.85rem", fontWeight: 600, color: "var(--text-secondary)" }}>
            {streamCategory || "Just Chatting"}
          </span>
        </div>

        {/* Live Viewers Telemetry */}
        <div style={{ display: "flex", flexDirection: "column", gap: "0.2rem" }}>
          <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>
            Live Viewers
          </span>
          <span style={{ fontSize: "0.85rem", fontWeight: 700, color: isLive ? "#fca5a5" : "var(--text-muted)" }}>
            {isLive ? `${viewerCount} current` : "Offline"}
          </span>
        </div>

        {/* Peak Viewers Telemetry */}
        <div style={{ display: "flex", flexDirection: "column", gap: "0.2rem" }}>
          <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>
            Peak Viewers
          </span>
          <span style={{ fontSize: "0.85rem", fontWeight: 700, color: peakViewers > 0 ? "var(--text-primary)" : "var(--text-muted)" }}>
            {peakViewers > 0 ? `${peakViewers} peak` : "—"}
          </span>
        </div>

        {/* Total Views Telemetry */}
        <div style={{ display: "flex", flexDirection: "column", gap: "0.2rem" }}>
          <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>
            Total Stream Views
          </span>
          <span style={{ fontSize: "0.85rem", fontWeight: 700, color: totalViews > 0 ? "var(--accent-red-bright)" : "var(--text-muted)" }}>
            {totalViews > 0 ? totalViews.toLocaleString() : "0"}
          </span>
        </div>
      </div>
    </div>
  );
}
