"use client";

import React, { useState, useEffect, useCallback } from "react";
import { channelRoomId, formatSuperChatAmount, studioRoomId } from "@repo/common";
import { useRouter } from "next/navigation";
import { StudioHeader } from "./StudioHeader";
import { StreamPreview } from "./StreamPreview";
import { UnifiedChat } from "./UnifiedChat";
import { PlatformSync } from "./PlatformSync";
import { EffectsPanel } from "./EffectsPanel";
import { ObsBridgeProvider } from "./obs/ObsBridgeProvider";
import { AlertPanel, StudioAlert } from "./AlertPanel";
import { VideoProcessing } from "./VideoProcessing";
import { AudioMonitor } from "./AudioMonitor";
import { QuickActions } from "./QuickActions";
import { StreamInfo } from "./StreamInfo";
import { OBSSetup } from "./OBSSetup";
import { api, type StudioStateDto } from "../../lib/api";
import type { StreamConfigStatus } from "../../lib/streamKey";
import { useSpawniXWebSocket } from "../../lib/useWebSocket";
import {
  Radio,
  Play,
  Settings,
  Flame,
  Clock,
  Eye,
  Key,
  Copy,
  Check,
  Sparkles,
  Layers,
  ArrowRight,
  Shield,
  Activity,
} from "lucide-react";

interface CreatorStudioProps {
  user: any | null;
  token: string | null;
  onBackToDashboard?: () => void;
}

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

export function CreatorStudio({ user, token, onBackToDashboard }: CreatorStudioProps) {
  const router = useRouter();

  // ── State: Stream & Server Config ──
  const [streamConfig, setStreamConfig] = useState<{
    serverUrl: string;
    streamKey: string;
    hlsUrl: string;
    embedUrl?: string;
  } | null>(null);

  const [publicStatus, setPublicStatus] = useState<any | null>(null);
  const [isLive, setIsLive] = useState(false);
  const [isOperating, setIsOperating] = useState(false);
  const [streamTitle, setStreamTitle] = useState("Ranked Gaming Broadcast");
  const [streamCategory, setStreamCategory] = useState("BGMI");
  const [streamDescription, setStreamDescription] = useState("");
  const [streamLanguage, setStreamLanguage] = useState("English");
  const [streamTags, setStreamTags] = useState("Competitive, Ranked");
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [streamDuration, setStreamDuration] = useState("00:00:00");
  const [viewerCount, setViewerCount] = useState(0);
  const [showObsSetup, setShowObsSetup] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  // Toggle for pre-broadcast setup view
  const [activeMode, setActiveMode] = useState<"setup" | "broadcast">("broadcast");

  // ── Real-time Alerts & control-room state ──
  const [rightTab, setRightTab] = useState<"chat" | "platforms" | "effects">("chat");
  const [studioState, setStudioState] = useState<StudioStateDto | null>(null);
  const [previewFilter, setPreviewFilter] = useState("none");
  const handlePreviewFilter = useCallback((f: string) => setPreviewFilter(f), []);
  const [alerts, setAlerts] = useState<StudioAlert[]>([
    {
      id: "a-1",
      type: "system",
      title: "Studio Engine Online",
      subtitle: "Multi-variant ABR pipeline ready",
      timeAgo: "1m",
    },
  ]);

  // One socket: the public channel room (chat, viewers) + the creator-only studio room
  // (audio meters, destination status, external chat). Chat is consumed by UnifiedChat
  // via subscribe(), so messages don't re-render the whole studio.
  const channelRoom = user?.id ? channelRoomId(user.id) : "";
  const ws = useSpawniXWebSocket(token, channelRoom, {
    extraRooms: user?.id ? [studioRoomId(user.id)] : [],
    trackMessages: false,
  });

  useEffect(() => {
    if (!token) return;
    void api.studio.getState(token).then((res) => {
      if (res.success && res.data) setStudioState(res.data);
    });
  }, [token]);

  // Fetch initial Creator Config (RTMP, streamKey, HLS URL)
  const [configStatus, setConfigStatus] = useState<StreamConfigStatus>("loading");
  const refreshConfig = useCallback(async () => {
    if (!token) return;
    setConfigStatus("loading");
    const res = await api.stream.getConfig(token);
    if (res.success && res.data) {
      setStreamConfig(res.data);
      setConfigStatus("ready");
    } else {
      setConfigStatus("error");
    }
  }, [token]);

  // Fetch live stream public status
  const refreshStatus = useCallback(async () => {
    if (!user?.username) return;
    const res = await api.stream.getPublicStatus(user.username);
    if (res.success && res.data) {
      setPublicStatus(res.data);
      setIsLive(Boolean(res.data.isLive));
      if (res.data.streamTitle) setStreamTitle(res.data.streamTitle);
      if (res.data.streamCategory) setStreamCategory(res.data.streamCategory);
      if (res.data.startedAt) setStartedAt(res.data.startedAt);
      if (typeof res.data.viewerCount === "number") setViewerCount(res.data.viewerCount);
    }
  }, [user?.username]);

  useEffect(() => {
    refreshConfig();
    refreshStatus();
    const interval = setInterval(refreshStatus, 8000);
    return () => clearInterval(interval);
  }, [refreshConfig, refreshStatus]);

  // Stopwatch for live stream duration
  useEffect(() => {
    if (!isLive || !startedAt) {
      setStreamDuration("00:00:00");
      return;
    }
    const startTs = new Date(startedAt).getTime();
    const timer = setInterval(() => {
      const secs = Math.max(0, Math.floor((Date.now() - startTs) / 1000));
      const h = Math.floor(secs / 3600);
      const m = Math.floor((secs % 3600) / 60);
      const s = secs % 60;
      setStreamDuration(
        h > 0
          ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
          : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
      );
    }, 1000);

    return () => clearInterval(timer);
  }, [isLive, startedAt]);

  // Super Chat alerts + react to OBS starting/stopping the stream.
  const { subscribe } = ws;
  useEffect(() => {
    return subscribe((ev) => {
      if (ev.type === "superchat.message" && ev.payload?.roomId === channelRoom) {
        setAlerts((prev) => [
          {
            id: `alert-${ev.payload.id}`,
            type: "superchat",
            title: ev.payload.displayName || ev.payload.username,
            subtitle: "sent Super Chat",
            amount: formatSuperChatAmount(Number(ev.payload.amount ?? 0), ev.payload.currency),
            timeAgo: "just now",
          },
          ...prev.slice(0, 49),
        ]);
      }
    });
  }, [subscribe, channelRoom]);

  useEffect(() => {
    if (ws.lastStreamEvent) void refreshStatus();
  }, [ws.lastStreamEvent, refreshStatus]);

  // Handle Go Live action
  const handleGoLive = async () => {
    if (!token) return;
    setIsOperating(true);
    await api.stream.updateSetup(token, {
      title: streamTitle,
      description: streamDescription,
      thumbnailUrl: thumbnailUrl,
      streamCategory: streamCategory,
    });

    const res = await api.stream.goLive(token);
    setIsOperating(false);
    if (res.success) {
      setIsLive(true);
      setActiveMode("broadcast");
      setStartedAt(new Date().toISOString());
      refreshStatus();
      setAlerts((prev) => [
        {
          id: `alert-${Date.now()}`,
          type: "system",
          title: "Stream Started",
          subtitle: "You are now broadcasting live",
          timeAgo: "just now",
        },
        ...prev,
      ]);
    }
  };

  // Handle End Stream action (destructive action -> redirects to /studio/streams/[streamId])
  const handleEndStream = async () => {
    if (!token) return;
    setIsOperating(true);
    const activeStreamId = publicStatus?.streamId;
    const res = await api.stream.endStream(token);
    setIsOperating(false);
    if (res.success) {
      setIsLive(false);
      setStartedAt(null);
      refreshStatus();

      // Redirect immediately to stream details & individual analytics
      if (activeStreamId) {
        router.push(`/studio/streams/${activeStreamId}`);
      } else {
        router.push("/studio/streams");
      }
    }
  };


  const handleCopyKey = () => {
    if (streamConfig?.streamKey) {
      navigator.clipboard.writeText(streamConfig.streamKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    }
  };


  return (
    <ObsBridgeProvider>
    <div
      style={{
        position: "relative",
        minHeight: "calc(100vh - 60px)",
        background: "transparent",
        color: "var(--label)",
        overflowX: "hidden",
      }}
    >
      {/* ── Studio Mission Control Header ── */}
      <StudioHeader
        streamTitle={streamTitle}
        isLive={isLive}
        streamDuration={streamDuration}
        viewerCount={viewerCount}
        connectionQuality={isLive ? "EXCELLENT" : "GOOD"}
        resolution={publicStatus?.sourceWidth ? `${publicStatus.sourceHeight}p` : "1080p"}
        fps={publicStatus?.sourceFps || 60}
        bitrate={publicStatus?.sourceBitrate ? `${Math.round(publicStatus.sourceBitrate / 1000)}k` : "6.2 Mbps"}
        isOperating={isOperating}
        onGoLive={handleGoLive}
        onEndStream={handleEndStream}
        streamId={publicStatus?.streamId}
        onOpenSettings={() => setShowObsSetup(true)}
        onBackToDashboard={onBackToDashboard}
      />

      {/* ── Pre-broadcast Setup State if not broadcasting & user opens setup ── */}
      {!isLive && activeMode === "setup" ? (
        <div
          style={{
            maxWidth: "800px",
            margin: "2rem auto",
            padding: "2rem",
            background: "var(--surface)",
            border: "0.5px solid var(--separator-soft)",
            borderRadius: "var(--radius-md)",
            display: "flex",
            flexDirection: "column",
            gap: "1.5rem",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontSize: "0.75rem", textTransform: "none", color: "var(--accent-purple-bright, var(--tint-text))", fontWeight: 700 }}>
                Stream Setup
              </div>
              <h2 style={{ fontSize: "1.4rem", fontWeight: 800, margin: "2px 0 0 0", color: "var(--label)" }}>
                Ready to Go Live?
              </h2>
              <p style={{ fontSize: "0.85rem", color: "var(--label-secondary)", margin: "4px 0 0 0" }}>
                Set your stream details before starting your broadcast.
              </p>
            </div>
            <button
              onClick={() => setActiveMode("broadcast")}
              style={{
                background: "rgba(var(--fg-rgb), 0.05)",
                border: "1px solid rgba(var(--fg-rgb), 0.1)",
                color: "var(--label)",
                padding: "0.45rem 0.85rem",
                borderRadius: "var(--radius-sm)",
                fontSize: "0.8rem",
                cursor: "pointer",
              }}
            >
              Switch to Live Preview Console
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: "1rem" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--label)" }}>Stream Title</label>
              <input
                type="text"
                value={streamTitle}
                onChange={(e) => setStreamTitle(e.target.value)}
                style={{
                  background: "rgba(var(--fg-rgb), 0.04)",
                  border: "1px solid rgba(var(--fg-rgb), 0.1)",
                  borderRadius: "var(--radius-sm)",
                  padding: "0.6rem 0.85rem",
                  color: "var(--label)",
                  fontSize: "0.85rem",
                }}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--label)" }}>Category</label>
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

          <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: "1rem" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--label)" }}>Language</label>
              <input
                type="text"
                value={streamLanguage}
                onChange={(e) => setStreamLanguage(e.target.value)}
                style={{
                  background: "rgba(var(--fg-rgb), 0.04)",
                  border: "1px solid rgba(var(--fg-rgb), 0.1)",
                  borderRadius: "var(--radius-sm)",
                  padding: "0.6rem 0.85rem",
                  color: "var(--label)",
                  fontSize: "0.85rem",
                }}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--label)" }}>Tags</label>
              <input
                type="text"
                value={streamTags}
                onChange={(e) => setStreamTags(e.target.value)}
                style={{
                  background: "rgba(var(--fg-rgb), 0.04)",
                  border: "1px solid rgba(var(--fg-rgb), 0.1)",
                  borderRadius: "var(--radius-sm)",
                  padding: "0.6rem 0.85rem",
                  color: "var(--label)",
                  fontSize: "0.85rem",
                }}
              />
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
            <label style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--label)" }}>Description</label>
            <textarea
              rows={3}
              value={streamDescription}
              onChange={(e) => setStreamDescription(e.target.value)}
              placeholder="What are you streaming today?"
              style={{
                background: "rgba(var(--fg-rgb), 0.04)",
                border: "1px solid rgba(var(--fg-rgb), 0.1)",
                borderRadius: "var(--radius-sm)",
                padding: "0.6rem 0.85rem",
                color: "var(--label)",
                fontSize: "0.85rem",
              }}
            />
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: "1rem", borderTop: "1px solid rgba(var(--fg-rgb), 0.08)" }}>
            <button
              onClick={() => setShowObsSetup(true)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                background: "transparent",
                border: "1px solid rgba(var(--fg-rgb), 0.15)",
                color: "var(--label)",
                padding: "0.65rem 1.1rem",
                borderRadius: "var(--radius-sm)",
                fontSize: "0.85rem",
                cursor: "pointer",
              }}
            >
              <Settings size={15} />
              <span>OBS Settings</span>
            </button>

            <button
              onClick={handleGoLive}
              disabled={isOperating}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                background: "var(--tint)",
                color: "#fff",
                padding: "0.75rem 1.75rem",
                borderRadius: "var(--radius-sm)",
                fontSize: "0.95rem",
                fontWeight: 700,
                border: "none",
                cursor: isOperating ? "not-allowed" : "pointer",
                boxShadow: "0 4px 18px color-mix(in srgb, var(--tint) 40%, transparent)",
              }}
            >
              <Play size={16} fill="#fff" />
              <span>{isOperating ? "Starting..." : "Start Streaming Now"}</span>
            </button>
          </div>
        </div>
      ) : (
        /* ── LIVE STUDIO MAIN BROADCAST WORKSPACE ── */
        <main
          style={{
            position: "relative",
            zIndex: 10,
            padding: "1rem 1.25rem",
            maxWidth: "1920px",
            margin: "0 auto",
            display: "flex",
            flexDirection: "column",
            gap: "1rem",
          }}
        >
          {/* Top Row: Left Dominant Video Preview — Right (Live Chat + Stream Activity) */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1fr) 360px",
              gap: "1rem",
              alignItems: "stretch",
            }}
            className="studio-live-main-grid"
          >
            {/* Dominant 16:9 Video Preview */}
            <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
              <StreamPreview
                hlsUrl={streamConfig?.hlsUrl || publicStatus?.hlsUrl}
                masterPlaylistUrl={publicStatus?.masterPlaylistUrl}
                isLive={isLive}
                streamTitle={streamTitle}
                creatorName={user?.displayName || user?.username || "Creator"}
                resolution={publicStatus?.sourceWidth ? `${publicStatus.sourceHeight}p` : "1080p"}
                fps={publicStatus?.sourceFps || 60}
                bitrate="6.2 Mbps"
                duration={streamDuration}
                availableQualities={publicStatus?.availableQualities || ["1080p", "720p", "480p", "360p"]}
                transcodingStatus={publicStatus?.transcodingStatus || "READY"}
                viewerCount={viewerCount}
                videoFilter={previewFilter}
              />
            </div>

            {/* Right Column: control-room tabs (Chat / Platforms / Effects) + Stream Activity */}
            <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem", minWidth: 0 }}>
              <div role="tablist" aria-label="Studio panels" className="studio-tabs">
                {([
                  ["chat", "Chat"],
                  ["platforms", "Platforms"],
                  ["effects", "Effects"],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    id={`studio-tab-${id}`}
                    aria-selected={rightTab === id}
                    aria-controls={`studio-panel-${id}`}
                    className="studio-tab"
                    onClick={() => setRightTab(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {/* Panels stay mounted so chat history, forms and OBS state survive tab switches. */}
              <div id="studio-panel-chat" role="tabpanel" aria-labelledby="studio-tab-chat" hidden={rightTab !== "chat"} style={{ height: 480 }}>
                <UnifiedChat
                  channelRoomId={channelRoom}
                  subscribe={subscribe}
                  spawnixStatus={ws.status}
                  onSendSpawnix={ws.sendChatMessage}
                  viewerCount={viewerCount}
                  initialSources={studioState?.chatSources ?? []}
                  destinations={studioState?.destinations ?? null}
                />
              </div>
              <div id="studio-panel-platforms" role="tabpanel" aria-labelledby="studio-tab-platforms" hidden={rightTab !== "platforms"} style={{ maxHeight: 640, overflowY: "auto" }}>
                <PlatformSync token={token} isLive={isLive} initial={studioState?.destinations ?? null} subscribe={subscribe} />
              </div>
              <div id="studio-panel-effects" role="tabpanel" aria-labelledby="studio-tab-effects" hidden={rightTab !== "effects"} style={{ maxHeight: 640, overflowY: "auto" }}>
                <EffectsPanel token={token} initial={studioState?.effects ?? null} onPreviewFilterChange={handlePreviewFilter} />
              </div>
              <div style={{ height: "180px" }}>
                <AlertPanel alerts={alerts} />
              </div>
            </div>
          </div>

          {/* Bottom Row: 4 Monitoring & Control Cards */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
              gap: "1rem",
            }}
            className="studio-bottom-grid"
          >
            {/* 1. Video Processing & ABR Monitor */}
            <VideoProcessing
              isLive={isLive}
              resolution={publicStatus?.sourceWidth ? `${publicStatus.sourceHeight}p` : "1080p"}
              bitrate="6.2 Mbps"
              fps={publicStatus?.sourceFps || 60}
              transcodingStatus={publicStatus?.transcodingStatus || "READY"}
              availableQualities={publicStatus?.availableQualities || ["1080p", "720p", "480p", "360p"]}
            />

            {/* 2. Audio Monitoring (dB Meters - No Sliders) */}
            <AudioMonitor
              isLive={isLive}
              streamId={publicStatus?.streamId}
              subscribe={subscribe}
              initialStatus={studioState?.audioMonitor ?? null}
            />

            {/* 3. Quick Actions */}
            <QuickActions
              onOpenObsSetup={() => setShowObsSetup(true)}
              onOpenStreamPage={() => {
                if (user?.username) {
                  window.open(`/${user.username}`, "_blank");
                }
              }}
              streamKey={streamConfig?.streamKey ?? null}
              keyStatus={configStatus}
            />

            {/* 4. Stream Info (Live Metadata Editor) */}
            <StreamInfo
              initialTitle={streamTitle}
              initialCategory={streamCategory}
              token={token}
              onUpdateSuccess={(updated) => {
                setStreamTitle(updated.title);
                setStreamCategory(updated.category);
                setAlerts((prev) => [
                  {
                    id: `alert-${Date.now()}`,
                    type: "system",
                    title: "Metadata Updated",
                    subtitle: updated.title,
                    timeAgo: "just now",
                  },
                  ...prev,
                ]);
              }}
            />
          </div>
        </main>
      )}

      {/* OBS Setup Modal */}
      {showObsSetup && (
        <OBSSetup
          serverUrl={streamConfig?.serverUrl ?? null}
          streamKey={streamConfig?.streamKey ?? null}
          status={configStatus}
          onRetry={() => void refreshConfig()}
          onClose={() => setShowObsSetup(false)}
        />
      )}

      {/* Responsive Styles */}
      <style jsx global>{`
        @media (max-width: 1100px) {
          .studio-live-main-grid {
            grid-template-columns: 1fr !important;
          }
          .studio-bottom-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          }
        }
        @media (max-width: 768px) {
          .studio-bottom-grid {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
    </ObsBridgeProvider>
  );
}
