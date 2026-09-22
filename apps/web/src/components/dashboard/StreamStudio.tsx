"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { api } from "../../lib/api";
import { StreamMonitorView } from "./StreamMonitorView";

const STREAM_CATEGORIES = [
  { value: "GAMING",        label: "Gaming",        icon: "🎮" },
  { value: "ASMR",          label: "ASMR",           icon: "🎧" },
  { value: "IRL",           label: "IRL",             icon: "📷" },
  { value: "MUSIC",         label: "Music",          icon: "🎵" },
  { value: "SPORTS",        label: "Sports",         icon: "⚽" },
  { value: "CREATIVE",      label: "Creative",       icon: "🎨" },
  { value: "TALK",          label: "Talk Show",      icon: "🎙️" },
  { value: "EDUCATION",     label: "Education",      icon: "📚" },
  { value: "COOKING",       label: "Cooking",        icon: "🍳" },
  { value: "TRAVEL",        label: "Travel",         icon: "✈️" },
  { value: "TECH",          label: "Technology",     icon: "💻" },
  { value: "JUST_CHATTING", label: "Just Chatting",  icon: "💬" },
];

interface StreamStudioProps {
  user: any;
  token: string | null;
  isLive: boolean;
  streamStatus: any;
  onLiveChange: (live: boolean) => void;
  onViewAsAudience?: () => void;
}

export function StreamStudio({ user, token, isLive, streamStatus, onLiveChange, onViewAsAudience }: StreamStudioProps) {
  const [streamConfig, setStreamConfig] = useState<any>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [category, setCategory] = useState("JUST_CHATTING");
  const [showKey, setShowKey] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [going, setGoing] = useState(false);
  const [ending, setEnding] = useState(false);
  const [liveElapsed, setLiveElapsed] = useState(0);
  const [regenerating, setRegenerating] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadConfig = useCallback(async () => {
    if (!token) return;
    const res = await api.stream.getConfig(token);
    if (res.success && res.data) setStreamConfig(res.data);
  }, [token]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  // Pre-fill form from streamStatus
  useEffect(() => {
    if (streamStatus) {
      if (streamStatus.streamTitle) setTitle(streamStatus.streamTitle);
      if (streamStatus.streamDescription) setDescription(streamStatus.streamDescription);
      if (streamStatus.thumbnailUrl) setThumbnailUrl(streamStatus.thumbnailUrl);
      if (streamStatus.streamCategory) setCategory(streamStatus.streamCategory);
    }
  }, [streamStatus]);

  // Live timer
  useEffect(() => {
    if (isLive && streamStatus?.startedAt) {
      const startTs = new Date(streamStatus.startedAt).getTime();
      timerRef.current = setInterval(() => {
        setLiveElapsed(Math.floor((Date.now() - startTs) / 1000));
      }, 1000);
    } else {
      if (timerRef.current) clearInterval(timerRef.current);
      setLiveElapsed(0);
    }
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [isLive, streamStatus?.startedAt]);

  const formatDuration = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return h > 0
      ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
      : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(id);
      setTimeout(() => setCopied(null), 2000);
    });
  };

  const handleSaveSetup = async () => {
    if (!token) return;
    setSaving(true);
    setSaveSuccess(false);
    const res = await api.stream.updateSetup(token, { title, description, thumbnailUrl, streamCategory: category });
    setSaving(false);
    if (res.success) {
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    }
  };

  const handleGoLive = async () => {
    if (!token) return;
    setGoing(true);
    // Save setup first
    if (title) await api.stream.updateSetup(token, { title, description, thumbnailUrl, streamCategory: category });
    const res = await api.stream.goLive(token);
    setGoing(false);
    if (res.success) onLiveChange(true);
  };

  const handleEndStream = async () => {
    if (!token) return;
    if (!confirm("Are you sure you want to end your live stream?")) return;
    setEnding(true);
    const res = await api.stream.endStream(token);
    setEnding(false);
    if (res.success) onLiveChange(false);
  };

  const handleRegenerate = async () => {
    if (!token) return;
    if (!confirm("Regenerate your stream key? This will immediately revoke the current key.")) return;
    setRegenerating(true);
    const res = await api.stream.regenerateKey(token);
    setRegenerating(false);
    if (res.success && res.data) setStreamConfig(res.data);
  };

  const catInfo = STREAM_CATEGORIES.find((c) => c.value === category);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem", animation: "slide-up 0.3s ease" }}>
      {/* ── Header ── */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "1rem" }}>
        <div>
          <h1 style={{ fontSize: "1.6rem", fontWeight: 800, letterSpacing: "-0.03em", marginBottom: "0.25rem" }}>
            🎬 Stream Studio
          </h1>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.875rem" }}>
            Configure your broadcast and go live
          </p>
        </div>

        {/* Live Pill */}
        {isLive && (
          <div style={{
            display: "flex", alignItems: "center", gap: "0.75rem",
            padding: "0.6rem 1.25rem", borderRadius: "var(--radius-md)",
            background: "var(--accent-red-dim)", border: "1px solid var(--accent-red-border)",
          }}>
            <span className="status-dot live" />
            <span style={{ fontWeight: 700, color: "var(--accent-red-bright)", fontSize: "0.95rem" }}>LIVE</span>
            {liveElapsed > 0 && (
              <span style={{ fontFamily: "var(--font-mono)", fontSize: "0.9rem", color: "var(--text-secondary)" }}>
                {formatDuration(liveElapsed)}
              </span>
            )}
          </div>
        )}
      </div>

      {/* ── Stream View: Streamer Studio Monitor & Broadcast Controls ── */}
      <StreamMonitorView
        streamConfig={streamConfig}
        isLive={isLive}
        streamTitle={title || streamStatus?.streamTitle}
        streamCategory={catInfo?.label}
        startedAt={streamStatus?.startedAt}
        viewerCount={streamStatus?.viewerCount || 0}
        totalViews={streamStatus?.totalViews || 0}
        peakViewers={streamStatus?.peakViewers || 0}
        onGoLive={handleGoLive}
        onEndStream={handleEndStream}
        onViewAsAudience={onViewAsAudience}
        isOperating={going || ending}
      />

      {/* ── Two-column layout ── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1.5rem" }}>
        {/* Left: Stream Setup */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
              <h2 style={{ fontSize: "1rem", fontWeight: 700 }}>Stream Setup</h2>
              {saveSuccess && (
                <span style={{ fontSize: "0.8rem", color: "#27ae60", fontWeight: 600, animation: "fade-in 0.2s ease" }}>
                  ✓ Saved!
                </span>
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <div>
                <label className="form-label" htmlFor="stream-title">Stream Title</label>
                <input
                  id="stream-title"
                  className="input-field"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="What are you streaming today?"
                  maxLength={120}
                />
              </div>

              <div>
                <label className="form-label" htmlFor="stream-description">Description</label>
                <textarea
                  id="stream-description"
                  className="input-field"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Tell viewers what your stream is about..."
                  rows={3}
                />
              </div>

              <div>
                <label className="form-label" htmlFor="stream-thumbnail">Thumbnail URL</label>
                <input
                  id="stream-thumbnail"
                  className="input-field"
                  value={thumbnailUrl}
                  onChange={(e) => setThumbnailUrl(e.target.value)}
                  placeholder="https://example.com/thumbnail.jpg"
                />
                {thumbnailUrl && (
                  <div style={{ marginTop: "0.6rem", borderRadius: "var(--radius-sm)", overflow: "hidden", height: 90, background: "var(--bg-subtle)" }}>
                    <img
                      src={thumbnailUrl}
                      alt="Thumbnail preview"
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                      onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="form-label">Category</label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                  {STREAM_CATEGORIES.map((cat) => (
                    <button
                      key={cat.value}
                      className={`category-chip${category === cat.value ? " selected" : ""}`}
                      onClick={() => setCategory(cat.value)}
                    >
                      <span>{cat.icon}</span>
                      <span>{cat.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <button
                id="btn-save-setup"
                className="btn btn-red"
                onClick={handleSaveSetup}
                disabled={saving}
                style={{ marginTop: "0.25rem" }}
              >
                {saving ? "Saving..." : "💾 Save Setup"}
              </button>
            </div>
          </div>
        </div>

        {/* Right: Stream Key + Encoder */}
        <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
          {/* Stream Key Card */}
          <div className="card">
            <h2 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "1.25rem" }}>Stream Key</h2>
            {streamConfig ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.85rem" }}>
                {/* RTMP URL */}
                <div>
                  <label className="form-label">RTMP Server URL</label>
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    <input
                      className="input-field"
                      value={streamConfig.serverUrl || "rtmp://localhost:1935/live"}
                      readOnly
                      style={{ fontFamily: "var(--font-mono)", fontSize: "0.8rem" }}
                    />
                    <button
                      className="btn btn-silver btn-sm"
                      style={{ flexShrink: 0 }}
                      onClick={() => copyToClipboard(streamConfig.serverUrl || "rtmp://localhost:1935/live", "server")}
                    >
                      {copied === "server" ? "✓" : "Copy"}
                    </button>
                  </div>
                </div>

                {/* Stream Key */}
                <div>
                  <label className="form-label">Stream Key</label>
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    <input
                      className="input-field"
                      value={showKey ? streamConfig.streamKey : `${"•".repeat(20)}${streamConfig.keyLast4}`}
                      readOnly
                      style={{ fontFamily: "var(--font-mono)", fontSize: "0.8rem" }}
                    />
                    <button className="btn btn-silver btn-sm" style={{ flexShrink: 0 }} onClick={() => setShowKey((v) => !v)}>
                      {showKey ? "Hide" : "Show"}
                    </button>
                    <button
                      className="btn btn-silver btn-sm"
                      style={{ flexShrink: 0 }}
                      onClick={() => copyToClipboard(streamConfig.streamKey, "key")}
                    >
                      {copied === "key" ? "✓" : "Copy"}
                    </button>
                  </div>
                </div>

                <button
                  id="btn-regen-key"
                  className="btn btn-danger btn-sm"
                  onClick={handleRegenerate}
                  disabled={regenerating}
                >
                  {regenerating ? "Regenerating..." : "🔄 Regenerate Key"}
                </button>
              </div>
            ) : (
              <div style={{ color: "var(--text-muted)", fontSize: "0.875rem" }}>Loading stream key...</div>
            )}
          </div>

          {/* Encoder Settings Card */}
          <div className="card">
            <h2 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "1.25rem" }}>
              OBS Encoder Settings
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
              {[
                ["Encoder",     "x264 or NVENC (H.264)"],
                ["Rate Control","CBR"],
                ["Bitrate",     "2500–6000 Kbps"],
                ["Keyframe Int","2 seconds"],
                ["Resolution",  "1920×1080 (1080p)"],
                ["FPS",         "30 or 60"],
                ["Audio",       "AAC, 128–160 Kbps, 44.1 kHz"],
              ].map(([key, val]) => (
                <div key={key} style={{
                  display: "flex", justifyContent: "space-between",
                  padding: "0.45rem 0.7rem", borderRadius: "var(--radius-sm)",
                  background: "var(--bg-subtle)",
                }}>
                  <span style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 600 }}>{key}</span>
                  <span style={{ fontSize: "0.78rem", color: "var(--text-secondary)", fontFamily: "var(--font-mono)" }}>{val}</span>
                </div>
              ))}
            </div>
          </div>

          {/* HLS Playback Info */}
          {streamConfig && (
            <div className="card" style={{ borderColor: "var(--border-subtle)" }}>
              <h2 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: "1rem" }}>Playback URLs</h2>
              <div style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
                <div>
                  <label className="form-label">HLS Stream (for viewers)</label>
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    <input
                      className="input-field"
                      value={streamConfig.hlsUrl}
                      readOnly
                      style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem" }}
                    />
                    <button
                      className="btn btn-silver btn-sm"
                      style={{ flexShrink: 0 }}
                      onClick={() => copyToClipboard(streamConfig.hlsUrl, "hls")}
                    >
                      {copied === "hls" ? "✓" : "Copy"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
