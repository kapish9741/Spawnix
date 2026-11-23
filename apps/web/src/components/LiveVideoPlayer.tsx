"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import Hls from "hls.js";
import { api } from "../lib/api";

interface LiveVideoPlayerProps {
  streamId?: string | null;
  streamKey?: string | null;
  hlsUrl?: string | null;
  masterPlaylistUrl?: string | null;
  embedUrl?: string | null;
  streamTitle?: string;
  creatorName?: string;
  isPublicLive?: boolean;
  category?: string;
  thumbnailUrl?: string;
  viewerCount?: number;
  totalViews?: number;
  token?: string | null;
  onRefresh?: () => void;
  availableQualities?: string[];
  transcodingStatus?: string;
}

export interface PlayerQualityLevel {
  index: number;
  name: string;
  width: number;
  height: number;
  bitrate: number;
}

export function LiveVideoPlayer({
  streamId,
  streamKey,
  hlsUrl: propHlsUrl,
  masterPlaylistUrl: propMasterPlaylistUrl,
  embedUrl: propEmbedUrl,
  streamTitle = "Live Broadcast",
  creatorName = "Creator",
  isPublicLive,
  category,
  thumbnailUrl,
  viewerCount = 0,
  totalViews = 0,
  token,
  onRefresh,
  availableQualities,
  transcodingStatus,
}: LiveVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const recordedInitialViewRef = useRef<string | null>(null);
  const qualityMenuRef = useRef<HTMLDivElement | null>(null);

  const [isLive, setIsLive] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [volume, setVolume] = useState(1);
  const [resolution, setResolution] = useState<string | null>(null);
  const [playerMode, setPlayerMode] = useState<"hls" | "embed">("hls");
  const [statusMessage, setStatusMessage] = useState<string>("Connecting to media server...");
  const [retryCount, setRetryCount] = useState(0);
  const [watchXpToast, setWatchXpToast] = useState<string | null>(null);

  // ABR Quality Selection State
  const [availableLevels, setAvailableLevels] = useState<PlayerQualityLevel[]>([]);
  const [selectedQuality, setSelectedQuality] = useState<string>("auto");
  const [activeAutoLevelName, setActiveAutoLevelName] = useState<string | null>(null);
  const [showQualityMenu, setShowQualityMenu] = useState<boolean>(false);

  // streamKey fallback is the creator's private preview only; viewers always receive a playback URL.
  const effectiveHlsUrl =
    propMasterPlaylistUrl ||
    propHlsUrl ||
    (streamKey ? `http://localhost:8888/live/${encodeURIComponent(streamKey)}/index.m3u8` : null);

  const effectiveEmbedUrl =
    propEmbedUrl ||
    (streamKey
      ? `http://localhost:8888/live/${encodeURIComponent(streamKey)}/?autoplay=1&muted=1&controls=1`
      : null);

  const cleanupHls = useCallback(() => {
    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }
    setAvailableLevels([]);
    setSelectedQuality("auto");
    setActiveAutoLevelName(null);
  }, []);

  const loadStream = useCallback(() => {
    if (isPublicLive === false) {
      cleanupHls();
      setIsLive(false);
      setStatusMessage("This channel is offline. Playback starts automatically when the creator goes live.");
      return;
    }
    if (!effectiveHlsUrl || !videoRef.current || playerMode !== "hls") return;

    cleanupHls();
    const video = videoRef.current;

    // Check Hls.js support
    if (Hls.isSupported()) {
      const hls = new Hls({
        liveSyncDurationCount: 3,
        liveMaxLatencyDurationCount: 6,
        maxLiveSyncPlaybackRate: 1.5,
        enableWorker: true,
        lowLatencyMode: true,
      });
      hlsRef.current = hls;

      hls.loadSource(effectiveHlsUrl);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        setIsLive(true);
        setStatusMessage("");
        video.play().catch(() => {
          // Autoplay policy prevented playback, remains paused or muted
        });

        // Parse all ABR variant levels from master playlist
        const parsedLevels: PlayerQualityLevel[] = (data.levels || []).map((lvl, index) => {
          let name = lvl.attrs?.NAME;
          if (!name) {
            if (lvl.height >= 1080) name = "1080p";
            else if (lvl.height >= 720) name = "720p";
            else if (lvl.height >= 480) name = "480p";
            else if (lvl.height >= 360) name = "360p";
            else name = `${lvl.height || 720}p`;
          }
          return {
            index,
            name,
            width: lvl.width,
            height: lvl.height,
            bitrate: lvl.bitrate,
          };
        });
        setAvailableLevels(parsedLevels);

        if (parsedLevels.length > 0) {
          const l = parsedLevels[0];
          if (l.width && l.height) {
            setResolution(`${l.width}x${l.height}`);
          }
        }
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        const lvl = hls.levels[data.level];
        if (lvl) {
          let name = lvl.attrs?.NAME;
          if (!name) {
            if (lvl.height >= 1080) name = "1080p";
            else if (lvl.height >= 720) name = "720p";
            else if (lvl.height >= 480) name = "480p";
            else if (lvl.height >= 360) name = "360p";
            else name = `${lvl.height}p`;
          }
          setActiveAutoLevelName(name);
          if (lvl.width && lvl.height) {
            setResolution(`${lvl.width}x${lvl.height}`);
          }
        }
      });

      hls.on(Hls.Events.LEVEL_LOADED, (_event, data) => {
        setIsLive(true);
        setStatusMessage("");
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR:
              // Stream probably offline / 404 or connection dropped
              setIsLive(false);
              setStatusMessage("Waiting for OBS stream to start broadcasting...");
              // Retry loading manifest after 3s
              setTimeout(() => {
                setRetryCount((c) => c + 1);
              }, 3000);
              break;
            case Hls.ErrorTypes.MEDIA_ERROR:
              hls.recoverMediaError();
              break;
            default:
              cleanupHls();
              setIsLive(false);
              setStatusMessage("Stream disconnected. Retrying...");
              setTimeout(() => {
                setRetryCount((c) => c + 1);
              }, 3000);
              break;
          }
        }
      });
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      // Native HLS for Safari / iOS
      video.src = effectiveHlsUrl;
      video.addEventListener("loadedmetadata", () => {
        setIsLive(true);
        setStatusMessage("");
        video.play().catch(() => {});
        if (video.videoWidth && video.videoHeight) {
          setResolution(`${video.videoWidth}x${video.videoHeight}`);
        }
      });

      video.addEventListener("error", () => {
        setIsLive(false);
        setStatusMessage("Waiting for OBS stream to start broadcasting...");
        setTimeout(() => {
          setRetryCount((c) => c + 1);
        }, 3000);
      });
    } else {
      setPlayerMode("embed");
    }
  }, [effectiveHlsUrl, playerMode, cleanupHls, isPublicLive]);

  useEffect(() => {
    loadStream();
    return () => {
      cleanupHls();
    };
  }, [loadStream, retryCount, isPublicLive]);

  // Send view record & periodic heartbeat when stream is actively playing
  useEffect(() => {
    if (!isLive || !isPlaying) return;

    const currentStreamId = streamId || "active";

    // Initial view record
    if (recordedInitialViewRef.current !== currentStreamId) {
      recordedInitialViewRef.current = currentStreamId;
      api.stream.recordView({ streamId: currentStreamId, durationSeconds: 0 }, token || undefined).catch(() => {});
    }

    // Periodic heartbeat every 30s to accrue watch duration and live view stats & XP
    const heartbeatTimer = setInterval(() => {
      api.stream
        .recordView({ streamId: currentStreamId, durationSeconds: 30 }, token || undefined)
        .then((res: any) => {
          if (res?.success && res.data?.xpAwarded) {
            setWatchXpToast(`+${res.data.xpAwarded} XP Watched (Lv. ${res.data.currentLevel})`);
            setTimeout(() => setWatchXpToast(null), 4000);
          }
        })
        .catch(() => {});
    }, 30000);

    return () => clearInterval(heartbeatTimer);
  }, [isLive, isPlaying, streamId, token]);

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (videoRef.current.paused) {
      videoRef.current.play();
      setIsPlaying(true);
    } else {
      videoRef.current.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    const newMuted = !videoRef.current.muted;
    videoRef.current.muted = newMuted;
    setIsMuted(newMuted);
    if (!newMuted && volume === 0) {
      videoRef.current.volume = 0.5;
      setVolume(0.5);
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = parseFloat(e.target.value);
    setVolume(val);
    if (videoRef.current) {
      videoRef.current.volume = val;
      videoRef.current.muted = val === 0;
      setIsMuted(val === 0);
    }
  };

  const toggleFullscreen = () => {
    if (!videoRef.current) return;
    if (!document.fullscreenElement) {
      videoRef.current.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  // Keep watching in a floating window while browsing elsewhere (Chrome, Edge, Safari).
  const [pipSupported, setPipSupported] = useState(false);
  useEffect(() => {
    setPipSupported(typeof document !== "undefined" && document.pictureInPictureEnabled === true);
  }, []);
  const togglePictureInPicture = () => {
    const video = videoRef.current;
    if (!video) return;
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture().catch(() => {});
    } else {
      video.requestPictureInPicture?.().catch(() => {});
    }
  };

  const handleSelectQuality = (qualityName: string) => {
    if (!hlsRef.current) return;
    if (qualityName === "auto") {
      hlsRef.current.currentLevel = -1; // Standard native ABR
      setSelectedQuality("auto");
    } else {
      const target = availableLevels.find((l) => l.name === qualityName);
      if (target) {
        hlsRef.current.currentLevel = target.index;
        setSelectedQuality(qualityName);
        if (target.width && target.height) {
          setResolution(`${target.width}x${target.height}`);
        }
      }
    }
    setShowQualityMenu(false);
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (qualityMenuRef.current && !qualityMenuRef.current.contains(e.target as Node)) {
        setShowQualityMenu(false);
      }
    };
    if (showQualityMenu) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showQualityMenu]);

  const handleReload = () => {
    cleanupHls();
    setStatusMessage("Reloading stream...");
    setRetryCount((c) => c + 1);
    onRefresh?.();
  };

  return (
    <div
      className="card"
      style={{
        padding: "0",
        overflow: "hidden",
        position: "relative",
        background: "#050507",
        border: "1px solid var(--border-subtle)",
        borderRadius: "var(--radius-lg)",
      }}
    >
      {/* 16:9 Aspect Ratio Video Stage */}
      <div
        style={{
          position: "relative",
          width: "100%",
          aspectRatio: "16 / 9",
          background: "#08080c",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        {/* Floating Watch XP Toast */}
        {watchXpToast && (
          <div className="lg-glass"
            style={{
              position: "absolute",
              top: "1rem",
              right: "1rem",
              zIndex: 35,
              color: "#fb923c",
              fontWeight: 800,
              fontSize: "0.75rem",
              padding: "0.35rem 0.75rem",
              borderRadius: "var(--radius-pill)",
              display: "flex",
              alignItems: "center",
              gap: "0.35rem",
              pointerEvents: "none",
            }}
          >
            <span>⚡</span>
            <span>{watchXpToast}</span>
          </div>
        )}

        {/* Real HTML5 Video element with HLS */}
        {playerMode === "hls" && (
          <video
            ref={videoRef}
            autoPlay
            muted={isMuted}
            playsInline
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onLoadedMetadata={() => {
              if (videoRef.current?.videoWidth) {
                setResolution(`${videoRef.current.videoWidth}x${videoRef.current.videoHeight}`);
              }
            }}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "contain",
              display: isLive ? "block" : "none",
            }}
          />
        )}

        {/* Embedded Iframe fallback mode */}
        {playerMode === "embed" && effectiveEmbedUrl && (
          <iframe
            src={effectiveEmbedUrl}
            style={{
              width: "100%",
              height: "100%",
              border: "none",
            }}
            allow="autoplay; fullscreen; encrypted-media"
            title="MediaMTX Live Stream"
          />
        )}

        {/* Offline / Standby State (When stream has not started or is paused in OBS) */}
        {!isLive && playerMode === "hls" && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              background: "#08080a",
              padding: "2rem",
              textAlign: "center",
            }}
          >
            {/* Radar Pulse Icon */}
            <div
              style={{
                position: "relative",
                width: "80px",
                height: "80px",
                marginBottom: "1.25rem",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  borderRadius: "50%",
                  border: "1px solid rgba(255, 255, 255, 0.1)",
                }}
              />
              <div
                style={{
                  width: "56px",
                  height: "56px",
                  borderRadius: "50%",
                  background: "#18181b",
                  border: "1px solid rgba(255, 255, 255, 0.12)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "none",
                  zIndex: 2,
                }}
              >
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2">
                  <path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9" />
                  <path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5" />
                  <circle cx="12" cy="12" r="2" />
                  <path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5" />
                  <path d="M19.1 4.9C23 8.8 23 15.1 19.1 19" />
                </svg>
              </div>
            </div>

            <h3 style={{ fontSize: "1.25rem", fontWeight: 800, color: "#fff", marginBottom: "0.4rem" }}>
              {isPublicLive === false ? "Stream is Currently Offline" : "Stream is Offline"}
            </h3>
            <p style={{ color: "var(--text-secondary)", fontSize: "0.875rem", maxWidth: "420px", lineHeight: "1.5" }}>
              {isPublicLive === false
                ? "The creator is currently offline. The stream starts here automatically when they go live from OBS."
                : statusMessage || "Waiting for stream from OBS Studio..."}
            </p>
            {isPublicLive === false ? (
              <p style={{ color: "var(--text-muted)", fontSize: "0.75rem", marginTop: "0.5rem" }}>
                Auto-sync active: Checking for live broadcast every few seconds...
              </p>
            ) : (
              <p style={{ color: "var(--text-muted)", fontSize: "0.75rem", marginTop: "0.5rem" }}>
                Open OBS Studio → paste your Stream Key below → click <strong>Start Streaming</strong>.
              </p>
            )}

            <button
              onClick={handleReload}
              className="btn btn-secondary btn-sm"
              style={{ marginTop: "1rem", borderColor: "rgba(224, 122, 95, 0.4)", color: "var(--accent-peach)" }}
            >
              🔄 Check Stream Now
            </button>
          </div>
        )}

        {/* Top Overlay Badge: Live indicator & mode switcher */}
        <div
          style={{
            position: "absolute",
            top: "1rem",
            left: "1rem",
            right: "1rem",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            pointerEvents: "none",
            zIndex: 10,
          }}
        >
          {/* Live / Offline Status & Live Viewers Count */}
          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
            {isLive ? (
              <>
                <span
                  className="badge"
                  style={{
                    background: "var(--accent-purple)",
                    color: "#fff",
                    fontWeight: 800,
                    display: "flex",
                    alignItems: "center",
                    gap: "0.4rem",
                    boxShadow: "none",
                    letterSpacing: "0.04em",
                  }}
                >
                  <span
                    style={{
                      width: "8px",
                      height: "8px",
                      borderRadius: "50%",
                      background: "#fff",
                      animation: "pulse 1.5s infinite",
                    }}
                  />
                  LIVE
                </span>

                {/* Real-time Live Viewer Count Badge */}
                <span
                  className="badge lg-glass-clear"
                  style={{
                    color: "#fca5a5",
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    gap: "0.35rem",
                  }}
                >
                  <span style={{ fontSize: "0.8rem" }}>👥</span>
                  {viewerCount} {viewerCount === 1 ? "viewer" : "viewers"}
                </span>

                {totalViews > 0 && (
                  <span className="lg-glass-clear"
                    style={{
                      padding: "0.2rem 0.55rem",
                      borderRadius: "var(--radius-xs)",
                      fontSize: "0.72rem",
                      color: "#cbd5e1",
                      fontWeight: 600,
                    }}
                  >
                    👁️ {totalViews.toLocaleString()} views
                  </span>
                )}
              </>
            ) : (
              <span
                className="badge"
                style={{
                  background: "rgba(39, 39, 42, 0.8)",
                  color: "var(--text-muted)",
                  fontWeight: 600,
                }}
              >
                OFFLINE
              </span>
            )}

            {resolution && isLive && (
              <span className="lg-glass-clear"
                style={{
                  padding: "0.2rem 0.5rem",
                  borderRadius: "var(--radius-xs)",
                  fontSize: "0.75rem",
                  color: "#f4f4f5",
                  fontWeight: 600,
                }}
              >
                {resolution}
              </span>
            )}
          </div>

          {/* Player Mode Switcher */}
          <div style={{ pointerEvents: "auto", display: "flex", gap: "0.4rem" }}>
            <button
              onClick={() => setPlayerMode("hls")}
              className={`btn btn-sm ${playerMode === "hls" ? "btn-primary" : "btn-secondary"}`}
              style={{ fontSize: "0.7rem", padding: "0.2rem 0.6rem" }}
            >
              HLS Player
            </button>
            <button
              onClick={() => setPlayerMode("embed")}
              className={`btn btn-sm ${playerMode === "embed" ? "btn-primary" : "btn-secondary"}`}
              style={{ fontSize: "0.7rem", padding: "0.2rem 0.6rem" }}
            >
              Direct Embed
            </button>
            {effectiveHlsUrl && (
              <a
                href={effectiveEmbedUrl || effectiveHlsUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-secondary btn-sm"
                title="Open stream preview in a separate tab"
                style={{ fontSize: "0.7rem", padding: "0.2rem 0.6rem" }}
              >
                ↗ External
              </a>
            )}
          </div>
        </div>

        {/* Unmute Prompt Banner when Video is Playing Muted */}
        {isLive && isMuted && (
          <button
            onClick={toggleMute}
            style={{
              position: "absolute",
              top: "4rem",
              left: "50%",
              transform: "translateX(-50%)",
              background: "rgba(0, 0, 0, 0.75)",
              border: "1px solid rgba(224, 122, 95, 0.6)",
              borderRadius: "20px",
              padding: "0.4rem 1rem",
              color: "#fff",
              fontSize: "0.8rem",
              fontWeight: 600,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              zIndex: 10,
              boxShadow: "0 4px 14px rgba(0,0,0,0.5)",
            }}
          >
            🔊 Click to Unmute Audio
          </button>
        )}

        {/* Bottom Control Bar */}
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            padding: "0.75rem 1.25rem",
            background: "linear-gradient(to top, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.3) 70%, transparent 100%)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: "0.8rem",
            zIndex: 10,
          }}
        >
          {/* Left Controls */}
          <div style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}>
            <button
              onClick={togglePlay}
              style={{
                background: "none",
                border: "none",
                color: "#fff",
                cursor: "pointer",
                padding: "4px",
                display: "flex",
                alignItems: "center",
              }}
              title={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="6" y="4" width="4" height="16" />
                  <rect x="14" y="4" width="4" height="16" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
              )}
            </button>

            {/* Volume / Mute */}
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
              <button
                onClick={toggleMute}
                style={{
                  background: "none",
                  border: "none",
                  color: "#fff",
                  cursor: "pointer",
                  padding: "4px",
                  display: "flex",
                  alignItems: "center",
                }}
                title={isMuted ? "Unmute" : "Mute"}
              >
                {isMuted ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <line x1="1" y1="1" x2="23" y2="23" stroke="#fff" strokeWidth="2" />
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  </svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" fill="none" stroke="#fff" strokeWidth="2" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" fill="none" stroke="#fff" strokeWidth="2" />
                  </svg>
                )}
              </button>

              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                style={{ width: "65px", accentColor: "var(--accent-peach)", cursor: "pointer" }}
              />
            </div>

            <span style={{ color: "var(--text-muted)", fontSize: "0.75rem" }}>
              {isLive ? "● LIVE Broadcast" : "Offline"}
            </span>
          </div>

          {/* Right Controls */}
          <div style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}>
            {/* ABR Quality Selector Dropdown */}
            {isLive && (
              <div ref={qualityMenuRef} style={{ position: "relative" }}>
                <button className="lg-glass-clear"
                  onClick={() => setShowQualityMenu((prev) => !prev)}
                  style={{
                    color: selectedQuality !== "auto" ? "var(--accent-peach)" : "#fff",
                    borderRadius: "var(--radius-pill)",
                    padding: "0.25rem 0.55rem",
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    display: "flex",
                    alignItems: "center",
                    gap: "0.35rem",
                    cursor: "pointer",
                    transition: "all 0.15s ease",
                  }}
                  title="Adaptive Bitrate Quality Settings"
                >
                  <span style={{ fontSize: "0.78rem" }}>⚙</span>
                  <span>
                    {selectedQuality === "auto"
                      ? `Auto ${activeAutoLevelName ? `(${activeAutoLevelName})` : ""}`
                      : selectedQuality}
                  </span>
                </button>

                {showQualityMenu && (
                  <div className="lg-glass"
                    style={{
                      position: "absolute",
                      bottom: "calc(100% + 8px)",
                      right: 0,
                      borderRadius: "var(--radius-md)",
                      padding: "0.45rem",
                      minWidth: "165px",
                      zIndex: 50,
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.25rem",
                    }}
                  >
                    <div
                      style={{
                        fontSize: "0.65rem",
                        fontWeight: 800,
                        color: "var(--text-muted)",
                        padding: "0.25rem 0.5rem",
                        textTransform: "none",
                        letterSpacing: "0.01em",
                        borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                        marginBottom: "0.2rem",
                      }}
                    >
                      Stream Quality
                    </div>

                    {/* Auto (ABR) Option */}
                    <button
                      onClick={() => handleSelectQuality("auto")}
                      style={{
                        background: selectedQuality === "auto" ? "rgba(224, 122, 95, 0.18)" : "transparent",
                        color: selectedQuality === "auto" ? "var(--accent-peach)" : "#f4f4f5",
                        border: "none",
                        borderRadius: "var(--radius-sm)",
                        padding: "0.35rem 0.55rem",
                        fontSize: "0.75rem",
                        textAlign: "left",
                        cursor: "pointer",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        fontWeight: selectedQuality === "auto" ? 700 : 500,
                      }}
                    >
                      <span>Auto (ABR)</span>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                        {activeAutoLevelName && selectedQuality === "auto" && (
                          <span style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>{activeAutoLevelName}</span>
                        )}
                        {selectedQuality === "auto" && <span style={{ color: "var(--accent-peach)", fontWeight: 800 }}>✓</span>}
                      </div>
                    </button>

                    {/* Quality variants list */}
                    {availableLevels.map((lvl) => {
                      const isSelected = selectedQuality === lvl.name;
                      const mbps = lvl.bitrate ? (lvl.bitrate / 1000000).toFixed(1) : null;
                      return (
                        <button
                          key={lvl.name}
                          onClick={() => handleSelectQuality(lvl.name)}
                          style={{
                            background: isSelected ? "rgba(224, 122, 95, 0.18)" : "transparent",
                            color: isSelected ? "var(--accent-peach)" : "#f4f4f5",
                            border: "none",
                            borderRadius: "var(--radius-sm)",
                            padding: "0.35rem 0.55rem",
                            fontSize: "0.75rem",
                            textAlign: "left",
                            cursor: "pointer",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            fontWeight: isSelected ? 700 : 500,
                          }}
                        >
                          <span>{lvl.name}</span>
                          <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                            {mbps && (
                              <span style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>{mbps}M</span>
                            )}
                            {isSelected && <span style={{ color: "var(--accent-peach)", fontWeight: 800 }}>✓</span>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <button
              onClick={handleReload}
              style={{
                background: "none",
                border: "none",
                color: "var(--text-secondary)",
                cursor: "pointer",
                fontSize: "0.75rem",
                display: "flex",
                alignItems: "center",
                gap: "0.3rem",
              }}
              title="Resync video stream"
            >
              🔄 Resync
            </button>

            {pipSupported && (
              <button
                onClick={togglePictureInPicture}
                aria-label="Picture in picture"
                title="Picture in picture"
                style={{
                  background: "none",
                  border: "none",
                  color: "#fff",
                  cursor: "pointer",
                  padding: "4px",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" aria-hidden>
                  <rect x="2" y="4" width="20" height="16" rx="2" />
                  <rect x="12" y="11" width="8" height="6" rx="1" fill="#fff" />
                </svg>
              </button>
            )}

            <button
              onClick={toggleFullscreen}
              aria-label="Fullscreen"
              style={{
                background: "none",
                border: "none",
                color: "#fff",
                cursor: "pointer",
                padding: "4px",
                display: "flex",
                alignItems: "center",
              }}
              title="Fullscreen"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2">
                <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Stream Info Header below player */}
      <div style={{ padding: "1.25rem 1.5rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem" }}>
          <div>
            <h2 style={{ fontSize: "1.2rem", fontWeight: 800, color: "#fff" }}>
              {streamTitle}
            </h2>
            <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem", marginTop: "0.25rem" }}>
              Broadcasting by <span style={{ color: "var(--accent-peach)", fontWeight: 700 }}>{creatorName}</span>
            </p>
          </div>

          <div style={{ display: "flex", gap: "0.5rem" }}>
            <span className="badge badge-peach">MediaMTX HLS</span>
            <span className="badge badge-peach">RTMP Ingest</span>
            {isLive && <span className="badge badge-online">Streaming</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
