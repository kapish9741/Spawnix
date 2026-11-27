"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import Hls from "hls.js";
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize,
  Minimize,
  Radio,
  Sliders,
  AlertCircle,
  Eye,
} from "lucide-react";

interface StreamPreviewProps {
  hlsUrl?: string | null;
  masterPlaylistUrl?: string | null;
  isLive: boolean;
  streamTitle?: string;
  creatorName?: string;
  resolution?: string;
  fps?: number;
  bitrate?: string;
  duration?: string;
  availableQualities?: string[];
  transcodingStatus?: string;
  viewerCount?: number;
  /** Local-only CSS filter preview (effects panel). Never affects the broadcast. */
  videoFilter?: string;
}

export function StreamPreview({
  hlsUrl,
  masterPlaylistUrl,
  isLive,
  streamTitle = "Live Broadcast",
  creatorName = "Creator",
  resolution = "1080p",
  fps = 60,
  bitrate = "6.2 Mbps",
  duration = "00:00:00",
  availableQualities = [],
  transcodingStatus,
  viewerCount = 0,
  videoFilter = "none",
}: StreamPreviewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [volume, setVolume] = useState(0.8);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [activeLevelLabel, setActiveLevelLabel] = useState<string>(resolution);
  const [selectedQuality, setSelectedQuality] = useState<string>("auto");
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);

  const effectiveUrl = masterPlaylistUrl || hlsUrl;

  const cleanupHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !effectiveUrl || !isLive) {
      cleanupHls();
      return;
    }

    cleanupHls();
    setStreamError(null);

    if (Hls.isSupported()) {
      const hls = new Hls({
        liveSyncDurationCount: 3,
        liveMaxLatencyDurationCount: 6,
        maxLiveSyncPlaybackRate: 1.5,
        enableWorker: true,
        lowLatencyMode: true,
      });
      hlsRef.current = hls;

      hls.loadSource(effectiveUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        video
          .play()
          .then(() => setIsPlaying(true))
          .catch(() => setIsPlaying(false));
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        const lvl = hls.levels[data.level];
        if (lvl) {
          setActiveLevelLabel(`${lvl.height}p`);
        }
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              hls.startLoad();
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              hls.recoverMediaError();
              break;
            default:
              cleanupHls();
              setStreamError("Stream preview unavailable. Verify OBS is streaming.");
              break;
          }
        }
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = effectiveUrl;
      video
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }

    return () => {
      cleanupHls();
    };
  }, [effectiveUrl, isLive, cleanupHls]);

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
      setIsPlaying(false);
    } else {
      videoRef.current
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => {});
    }
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    const next = !isMuted;
    setIsMuted(next);
    videoRef.current.muted = next;
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    if (videoRef.current) {
      videoRef.current.volume = val;
      if (val === 0) {
        setIsMuted(true);
        videoRef.current.muted = true;
      } else if (isMuted) {
        setIsMuted(false);
        videoRef.current.muted = false;
      }
    }
  };

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const handleSelectQuality = (q: string) => {
    setSelectedQuality(q);
    setQualityMenuOpen(false);
    if (!hlsRef.current) return;
    if (q === "auto") {
      hlsRef.current.currentLevel = -1;
      setActiveLevelLabel(resolution);
    } else {
      const height = parseInt(q, 10);
      const idx = hlsRef.current.levels.findIndex((l) => l.height === height);
      if (idx !== -1) {
        hlsRef.current.currentLevel = idx;
        setActiveLevelLabel(q);
      }
    }
  };

  return (
    <div
      ref={containerRef}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        setQualityMenuOpen(false);
      }}
      style={{
        position: "relative",
        width: "100%",
        aspectRatio: "16 / 9",
        background: "#08080a",
        borderRadius: "var(--radius-sm)",
        overflow: "hidden",
        border: "1px solid rgba(255, 255, 255, 0.08)",
        boxShadow: "none",
      }}
    >
      {/* Video Element */}
      <video
        ref={videoRef}
        playsInline
        autoPlay
        muted={isMuted}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          background: "#08080a",
          display: isLive ? "block" : "none",
          filter: videoFilter,
        }}
      />
      {videoFilter !== "none" && isLive && (
        <span
          role="note"
          style={{
            position: "absolute",
            bottom: 52,
            left: 12,
            fontSize: "0.66rem",
            fontWeight: 600,
            padding: "3px 8px",
            borderRadius: 4,
            background: "rgba(0,0,0,0.65)",
            color: "#fbbf24",
            border: "1px solid rgba(251,191,36,0.35)",
            pointerEvents: "none",
          }}
        >
          Effect preview · this tab only
        </span>
      )}

      {/* Offline / Inactive Placeholder State */}
      {!isLive && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            background: "#0c0c0e",
            color: "var(--label-secondary)",
            gap: "0.75rem",
            padding: "1rem",
            textAlign: "center",
          }}
        >
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: "50%",
              background: "rgba(255, 255, 255, 0.04)",
              border: "1px solid rgba(255, 255, 255, 0.08)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--label-tertiary)",
            }}
          >
            <Radio size={24} />
          </div>
          <div>
            <h4 style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--label)", margin: "0 0 4px" }}>
              Stream Preview Offline
            </h4>
            <p style={{ fontSize: "0.78rem", color: "var(--label-tertiary)", margin: 0, maxWidth: "340px" }}>
              Start broadcasting from OBS or click <strong>Go Live</strong> to activate the preview
              and multi-bitrate HLS feed.
            </p>
          </div>
        </div>
      )}

      {/* Permanent subtle top bar inside video preview */}
      <div
        style={{
          position: "absolute",
          top: "10px",
          left: "12px",
          right: "12px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          pointerEvents: "none",
          zIndex: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          {isLive ? (
            <div className="lg-glass-clear"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "5px",
                padding: "2px 8px",
                borderRadius: "var(--radius-xs)",
                color: "var(--tint-text)",
                fontSize: "0.7rem",
                fontWeight: 800,
                letterSpacing: "0.04em",
              }}
            >
              <span className="live-dot" style={{ width: 6, height: 6 }} />
              <span>LIVE PREVIEW</span>
            </div>
          ) : null}

          {isLive && (
            <div className="lg-glass-clear"
              style={{
                padding: "2px 7px",
                borderRadius: "var(--radius-xs)",
                color: "var(--label)",
                fontSize: "0.68rem",
                fontFamily: "var(--font-mono)",
                fontWeight: 600,
              }}
            >
              {activeLevelLabel} • {fps} FPS
            </div>
          )}
        </div>

        {isLive && (
          <div className="lg-glass-clear"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "4px",
              padding: "2px 8px",
              borderRadius: "var(--radius-xs)",
              color: "var(--label)",
              fontSize: "0.68rem",
              fontFamily: "var(--font-mono)",
              fontWeight: 600,
            }}
          >
            <Eye size={12} color="var(--tint-text)" />
            <span>{viewerCount}</span>
          </div>
        )}
      </div>

      {/* Floating Hover Controls (Fade in on mouse hover) */}
      {isLive && (
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            padding: "0.8rem 1rem",
            background:
              "linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.3) 70%, transparent 100%)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            opacity: isHovered ? 1 : 0,
            pointerEvents: isHovered ? "auto" : "none",
            transition: "opacity 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
            zIndex: 20,
          }}
        >
          {/* Left Controls: Play/Pause, Mute, Volume */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
            <button
              onClick={togglePlay}
              className="btn-icon"
              style={{
                width: 32,
                height: 32,
                background: "rgba(255, 255, 255, 0.12)",
                border: "1px solid rgba(255, 255, 255, 0.18)",
                color: "#fff",
              }}
            >
              {isPlaying ? <Pause size={15} /> : <Play size={15} fill="#fff" />}
            </button>

            <button
              onClick={toggleMute}
              className="btn-icon"
              style={{
                width: 32,
                height: 32,
                background: "rgba(255, 255, 255, 0.12)",
                border: "1px solid rgba(255, 255, 255, 0.18)",
                color: "#fff",
              }}
            >
              {isMuted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>

            {/* Volume Slider */}
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={isMuted ? 0 : volume}
              onChange={handleVolumeChange}
              style={{
                width: "70px",
                accentColor: "var(--accent-purple-bright)",
                cursor: "pointer",
              }}
            />
          </div>

          {/* Right Controls: Quality Dropdown, Fullscreen */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            {/* Quality Selector */}
            <div style={{ position: "relative" }}>
              <button
                onClick={() => setQualityMenuOpen((v) => !v)}
                className="btn btn-secondary btn-sm"
                style={{
                  background: "rgba(255, 255, 255, 0.12)",
                  border: "1px solid rgba(255, 255, 255, 0.18)",
                  color: "#fff",
                  fontSize: "0.72rem",
                  padding: "0.25rem 0.55rem",
                  gap: "4px",
                }}
              >
                <Sliders size={12} />
                <span>{selectedQuality === "auto" ? `Auto (${activeLevelLabel})` : selectedQuality}</span>
              </button>

              {qualityMenuOpen && (
                <div className="lg-glass"
                  style={{
                    position: "absolute",
                    bottom: "calc(100% + 8px)",
                    right: 0,
                    borderRadius: "var(--radius-sm)",
                    padding: "4px",
                    minWidth: "120px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "2px",
                  }}
                >
                  <button
                    onClick={() => handleSelectQuality("auto")}
                    style={{
                      background: selectedQuality === "auto" ? "color-mix(in srgb, var(--tint) 20%, transparent)" : "transparent",
                      color: selectedQuality === "auto" ? "var(--tint-text)" : "var(--label)",
                      border: "none",
                      padding: "5px 8px",
                      fontSize: "0.72rem",
                      fontWeight: selectedQuality === "auto" ? 700 : 500,
                      textAlign: "left",
                      borderRadius: "var(--radius-xs)",
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                    }}
                  >
                    <span>Auto (ABR)</span>
                    {selectedQuality === "auto" && <span>✓</span>}
                  </button>
                  {(availableQualities.length > 0 ? availableQualities : ["1080p", "720p", "480p", "360p"]).map(
                    (q) => (
                      <button
                        key={q}
                        onClick={() => handleSelectQuality(q)}
                        style={{
                          background: selectedQuality === q ? "color-mix(in srgb, var(--tint) 20%, transparent)" : "transparent",
                          color: selectedQuality === q ? "var(--tint-text)" : "var(--label)",
                          border: "none",
                          padding: "5px 8px",
                          fontSize: "0.72rem",
                          fontWeight: selectedQuality === q ? 700 : 500,
                          textAlign: "left",
                          borderRadius: "var(--radius-xs)",
                          cursor: "pointer",
                          display: "flex",
                          justifyContent: "space-between",
                        }}
                      >
                        <span>{q}</span>
                        {selectedQuality === q && <span>✓</span>}
                      </button>
                    )
                  )}
                </div>
              )}
            </div>

            {/* Fullscreen Button */}
            <button
              onClick={toggleFullscreen}
              className="btn-icon"
              style={{
                width: 32,
                height: 32,
                background: "rgba(255, 255, 255, 0.12)",
                border: "1px solid rgba(255, 255, 255, 0.18)",
                color: "#fff",
              }}
              title="Fullscreen"
            >
              {isFullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
