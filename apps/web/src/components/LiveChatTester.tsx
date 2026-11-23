"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { channelRoomId, formatSuperChatAmount, SUPER_CHAT_MIN_POINTS } from "@repo/common";
import { useSpawniXWebSocket } from "../lib/useWebSocket";
import { StreamKeyManager, StreamConfigData } from "./StreamKeyManager";
import { LiveVideoPlayer } from "./LiveVideoPlayer";
import { PredictionWidget } from "./predictions/PredictionWidget";
import { api } from "../lib/api";

interface LiveChatTesterProps {
  token: string | null;
  user: any | null;
  roomId?: string;
  setRoomId?: (room: string) => void;
  ws?: ReturnType<typeof useSpawniXWebSocket>;
  onHostWatchParty?: (party: any) => void;
  onSignInPrompt?: () => void;
}

const EMOJIS = [
  "🔥", "❤️", "😂", "😭", "💀", "👑", "🚀", "🎮", 
  "⚡", "🎉", "💯", "👏", "🥳", "🎯", "💎", "🍿", 
  "🏆", "👀", "✨", "🌟", "👍", "😱", "🤩", "🤖"
];

export function LiveChatTester({
  token,
  user,
  roomId: propRoomId,
  setRoomId: propSetRoomId,
  ws: propWs,
  onHostWatchParty,
  onSignInPrompt,
}: LiveChatTesterProps) {
  const [internalRoomId, setInternalRoomId] = useState("");
  const roomId = propRoomId ?? internalRoomId;
  const setRoomId = propSetRoomId ?? setInternalRoomId;

  const [inputText, setInputText] = useState("");
  const [streamConfig, setStreamConfig] = useState<StreamConfigData | null>(null);
  const [showKeyManager, setShowKeyManager] = useState(false);
  const [publicStatus, setPublicStatus] = useState<any>(null);

  // New features state
  const [showPredictions, setShowPredictions] = useState(true);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  // Super Chat state
  const [showSuperChatModal, setShowSuperChatModal] = useState(false);
  const [superChatAmount, setSuperChatAmount] = useState<number>(100);
  const [superChatMessage, setSuperChatMessage] = useState("");
  const [superChatSubmitting, setSuperChatSubmitting] = useState(false);
  const [superChatError, setSuperChatError] = useState<string | null>(null);
  const [superChatSuccess, setSuperChatSuccess] = useState<string | null>(null);

  // Watch Party creation modal from this stream
  const [showPartyModal, setShowPartyModal] = useState(false);
  const [partyName, setPartyName] = useState("");
  const [partyDescription, setPartyDescription] = useState("");
  const [partyIsPublic, setPartyIsPublic] = useState(true);
  const [partyMaxMembers, setPartyMaxMembers] = useState(10);
  const [partyCreating, setPartyCreating] = useState(false);
  const [partyError, setPartyError] = useState<string | null>(null);

  const emojiPickerRef = useRef<HTMLDivElement>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  // Poll public stream status
  const fetchStatus = useCallback(async () => {
    const res = await api.stream.getPublicStatus();
    if (res.success && res.data) {
      setPublicStatus(res.data);
      // Follow the featured channel's chat unless the parent controls the room.
      const creatorId = res.data.creator?.id;
      if (creatorId) setInternalRoomId((prev) => prev || channelRoomId(creatorId));
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 3500);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  // Click outside to close emoji picker
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (emojiPickerRef.current && !emojiPickerRef.current.contains(event.target as Node)) {
        setShowEmojiPicker(false);
      }
    }
    if (showEmojiPicker) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showEmojiPicker]);

  const fallbackWs = useSpawniXWebSocket(token, roomId);
  const {
    status,
    messages,
    viewerCount: wsViewerCount,
    lastError,
    latencyMs,
    activePrediction,
    setActivePrediction,
    top3Leaderboard,
    superChats,
    connect,
    disconnect,
    sendChatMessage,
    ping,
    timeoutUser,
    deleteChatMessage,
    clearMessages,
  } = propWs ?? fallbackWs;

  // Auto-scroll chat to bottom
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const effectiveViewers = wsViewerCount || publicStatus?.viewerCount || 0;
  const isCreator = Boolean(
    user && (user.id === publicStatus?.creator?.id || user.username === publicStatus?.creator?.username)
  );

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    const sent = sendChatMessage(inputText.trim());
    if (sent) {
      setInputText("");
      setShowEmojiPicker(false);
    }
  };

  const handleAddEmoji = (emoji: string) => {
    setInputText((prev) => prev + emoji);
  };

  // Super Chat Tier Styling
  const getSuperChatStyle = (amount: number) => {
    if (amount >= 1000) {
      return {
        bg: "rgba(220, 38, 38, 0.2)",
        border: "1px solid color-mix(in srgb, var(--system-red) 40%, transparent)",
        badgeBg: "var(--system-red)",
        badgeColor: "#fff",
        glow: "none",
        textColor: "#fee2e2",
      };
    }
    if (amount >= 500) {
      return {
        bg: "color-mix(in srgb, var(--system-orange) 15%, transparent)",
        border: "1px solid color-mix(in srgb, var(--system-orange) 40%, transparent)",
        badgeBg: "var(--system-orange)",
        badgeColor: "#000",
        glow: "none",
        textColor: "#fef3c7",
      };
    }
    if (amount >= 100) {
      return {
        bg: "rgba(59, 130, 246, 0.15)",
        border: "1px solid rgba(99, 102, 241, 0.35)",
        badgeBg: "#3b82f6",
        badgeColor: "#fff",
        glow: "none",
        textColor: "#e0e7ff",
      };
    }
    return {
      bg: "rgba(6, 182, 212, 0.12)",
      border: "1px solid rgba(6, 182, 212, 0.3)",
      badgeBg: "#06b6d4",
      badgeColor: "#fff",
      glow: "none",
      textColor: "#e0f2fe",
    };
  };

  const handleSendSuperChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setSuperChatError("Please sign in to send a Super Chat");
      return;
    }
    if (superChatAmount < SUPER_CHAT_MIN_POINTS) {
      setSuperChatError(`Minimum Super Chat is ${SUPER_CHAT_MIN_POINTS} points`);
      return;
    }
    if (!superChatMessage.trim()) {
      setSuperChatError("Please enter a message");
      return;
    }

    setSuperChatSubmitting(true);
    setSuperChatError(null);
    setSuperChatSuccess(null);

    const res = await api.superChat.send(
      {
        roomId,
        amount: superChatAmount,
        message: superChatMessage.trim(),
      },
      token
    );

    setSuperChatSubmitting(false);
    if (res.success) {
      const remaining = (res.data as { remainingPoints?: number } | undefined)?.remainingPoints;
      setSuperChatSuccess(
        `${formatSuperChatAmount(superChatAmount)} Super Chat sent!` +
          (typeof remaining === "number" ? ` ${remaining.toLocaleString()} points left.` : "")
      );
      setSuperChatMessage("");
      setTimeout(() => {
        setShowSuperChatModal(false);
        setSuperChatSuccess(null);
      }, 1000);
    } else {
      setSuperChatError(res.error || "Failed to send Super Chat");
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 400px", gap: "1.5rem" }}>
      {/* ── Left Column: Video, Encoder Settings, Prediction Widget ── */}
      <div style={{ display: "flex", flexDirection: "column", gap: "1.2rem" }}>
        {/* Real Live Video Player */}
        <LiveVideoPlayer
          streamId={publicStatus?.streamId ?? null}
          streamKey={streamConfig?.streamKey ?? null}
          hlsUrl={publicStatus?.hlsUrl ?? null}
          masterPlaylistUrl={publicStatus?.masterPlaylistUrl ?? null}
          availableQualities={publicStatus?.availableQualities ?? []}
          transcodingStatus={publicStatus?.transcodingStatus ?? undefined}
          embedUrl={streamConfig?.embedUrl}
          isPublicLive={publicStatus ? publicStatus.isLive : false}
          streamTitle={
            publicStatus?.streamTitle ||
            (user ? `${user.displayName || user.username}'s Live Broadcast` : "Live Broadcast")
          }
          creatorName={
            publicStatus?.creator?.displayName ||
            publicStatus?.creator?.username ||
            (user ? user.displayName || user.username : "Creator")
          }
          category={publicStatus?.streamCategory}
          thumbnailUrl={publicStatus?.thumbnailUrl}
          viewerCount={effectiveViewers}
          totalViews={publicStatus?.totalViews || 0}
          token={token}
        />

        {/* Broadcast Meta Header */}
        <div className="card" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "1rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: "50%",
                background: "var(--bg-tertiary)",
                border: "1px solid rgba(var(--fg-rgb), 0.12)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 800,
                fontSize: "1.1rem",
                color: "var(--label)",
                boxShadow: "none",
              }}
            >
              {(publicStatus?.creator?.displayName?.[0] || publicStatus?.creator?.username?.[0] || "S").toUpperCase()}
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <h2 style={{ fontSize: "1.05rem", fontWeight: 800, color: "var(--text-primary)" }}>
                  {publicStatus?.streamTitle || "SpawniX Broadcast"}
                </h2>
                {publicStatus?.isLive ? (
                  <>
                    <span className="badge badge-live">● LIVE</span>
                    <span className="badge" style={{ background: "color-mix(in srgb, var(--system-red) 15%, transparent)", border: "1px solid color-mix(in srgb, var(--system-red) 40%, transparent)", color: "#fca5a5", fontSize: "0.72rem" }}>
                      👥 {effectiveViewers} viewers
                    </span>
                    {typeof publicStatus?.totalViews === "number" && publicStatus.totalViews > 0 && (
                      <span className="badge" style={{ background: "rgba(var(--fg-rgb), 0.06)", color: "var(--text-secondary)", fontSize: "0.72rem" }}>
                        👁️ {publicStatus.totalViews.toLocaleString()} views
                      </span>
                    )}
                  </>
                ) : (
                  <span className="badge" style={{ background: "rgba(100,116,139,0.2)", color: "var(--text-muted)" }}>
                    ⚪ OFFLINE
                  </span>
                )}
              </div>
              <div style={{ fontSize: "0.82rem", color: "var(--text-secondary)", marginTop: "0.15rem" }}>
                @{publicStatus?.creator?.username || "creator"}
                {publicStatus?.streamCategory && (
                  <span style={{ marginLeft: "0.5rem", color: "var(--accent-red-bright)", fontWeight: 600 }}>
                    • {publicStatus.streamCategory}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
            <button
              onClick={() => {
                if (!token) {
                  onSignInPrompt?.();
                  return;
                }
                const defaultTitle = publicStatus?.streamTitle || `${user?.displayName || user?.username || "Live"} Stream`;
                setPartyName(`${defaultTitle} Watch Party`);
                setPartyDescription(`Watching ${defaultTitle} together!`);
                setShowPartyModal(true);
              }}
              className="btn btn-secondary btn-sm"
              style={{
                fontSize: "0.78rem",
                fontWeight: 700,
                border: "1px solid color-mix(in srgb, var(--tint) 40%, transparent)",
                color: "var(--tint-text)",
                boxShadow: "none",
                display: "flex",
                alignItems: "center",
                gap: "0.35rem",
                padding: "0.35rem 0.75rem",
              }}
              title="Host a synchronized Watch Party with friends"
            >
              🎭 Host Watch Party
            </button>
            <button
              onClick={() => setShowPredictions(!showPredictions)}
              className="btn btn-secondary btn-sm"
              style={{
                fontSize: "0.75rem",
                background: showPredictions ? "color-mix(in srgb, var(--tint) 20%, transparent)" : undefined,
                borderColor: showPredictions ? "color-mix(in srgb, var(--tint) 50%, transparent)" : undefined,
                color: showPredictions ? "var(--tint-text)" : undefined,
              }}
            >
              🎯 {showPredictions ? "Hide Predictions" : "Predictions"}
            </button>
            <button
              onClick={() => setShowKeyManager(!showKeyManager)}
              className="btn btn-secondary btn-sm"
              style={{ fontSize: "0.75rem" }}
            >
              {showKeyManager ? "▲ Hide Settings" : "⚙️ Settings"}
            </button>
          </div>
        </div>

        {/* Embedded Virtual Prediction Widget */}
        {showPredictions && (
          <PredictionWidget
            streamId={publicStatus?.streamId || "main"}
            token={token}
            user={user}
            isCreator={isCreator}
            prediction={activePrediction}
            onPredictionUpdate={setActivePrediction}
          />
        )}

        {/* Collapsible Encoder Settings */}
        {showKeyManager && (
          <StreamKeyManager token={token} user={user} onConfigChange={setStreamConfig} />
        )}
      </div>

      {/* ── Right Column: Real-time WebSocket Chat & Super Chat ── */}
      <div
        className="card"
        style={{
          display: "flex",
          flexDirection: "column",
          height: "720px",
          padding: "1rem",
          position: "relative",
        }}
      >
        {/* Chat Header & WS Status */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            paddingBottom: "0.6rem",
            borderBottom: "1px solid var(--border-subtle)",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <h3 style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--label)" }}>Stream Chat</h3>
              {user && (
                <span
                  title={`Your Level: ${user.level ?? 1}`}
                  style={{
                    fontSize: "0.65rem",
                    fontWeight: 800,
                    padding: "0.1rem 0.4rem",
                    borderRadius: "var(--radius-pill)",
                    background: "color-mix(in srgb, var(--system-orange) 20%, transparent)",
                    border: "1px solid color-mix(in srgb, var(--system-orange) 40%, transparent)",
                    color: "#fb923c",
                  }}
                >
                  Lv.{user.level ?? 1}
                </span>
              )}
            </div>
            <span style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
              {roomId} • +5 XP / chat
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
            {status === "CONNECTED" ? (
              <button onClick={disconnect} className="btn btn-danger btn-sm" style={{ padding: "0.2rem 0.45rem", fontSize: "0.7rem" }}>
                Disconnect
              </button>
            ) : (
              <button
                onClick={connect}
                disabled={!token}
                className="btn btn-primary btn-sm"
                style={{ padding: "0.2rem 0.45rem", fontSize: "0.7rem" }}
              >
                Connect
              </button>
            )}

            <button
              onClick={ping}
              disabled={status !== "CONNECTED"}
              className="btn btn-secondary btn-sm"
              title="Measure ping"
              style={{ padding: "0.2rem 0.45rem", fontSize: "0.7rem" }}
            >
              {latencyMs !== null ? `${latencyMs}ms` : "Ping"}
            </button>
          </div>
        </div>

        {/* ── Top 3 Compact Widget Strip ── */}
        {top3Leaderboard && top3Leaderboard.length > 0 && (
          <div style={{
            background: "rgba(var(--fg-rgb), 0.03)",
            borderBottom: "1px solid rgba(var(--fg-rgb), 0.06)",
            padding: "0.35rem 0.5rem",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            overflowX: "auto",
            fontSize: "0.72rem",
          }}>
            <span style={{ fontWeight: 800, color: "#fbbf24", display: "flex", alignItems: "center", gap: "2px" }}>
              🏆 Top:
            </span>
            {top3Leaderboard.map((u, idx) => (
              <div
                key={u.userId}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.25rem",
                  background: idx === 0 ? "color-mix(in srgb, var(--system-orange) 12%, transparent)" : idx === 1 ? "rgba(148, 163, 184, 0.12)" : "rgba(205, 127, 50, 0.12)",
                  padding: "0.15rem 0.45rem",
                  borderRadius: "var(--radius-pill)",
                  border: `1px solid ${idx === 0 ? "color-mix(in srgb, var(--system-orange) 30%, transparent)" : idx === 1 ? "rgba(148, 163, 184, 0.3)" : "rgba(205, 127, 50, 0.3)"}`,
                  whiteSpace: "nowrap",
                }}
              >
                <span>{idx === 0 ? "🥇" : idx === 1 ? "🥈" : "🥉"}</span>
                <span style={{ fontWeight: 700, color: "var(--label)" }}>{u.username}</span>
                <span style={{ color: "var(--text-muted)", fontSize: "0.65rem" }}>Lv.{u.level}</span>
              </div>
            ))}
          </div>
        )}

        {/* Pinned Super Chats Ribbon */}
        {superChats && superChats.length > 0 && (
          <div style={{
            display: "flex",
            gap: "0.4rem",
            overflowX: "auto",
            padding: "0.4rem 0",
            borderBottom: "1px solid rgba(var(--fg-rgb), 0.06)",
          }}>
            {superChats.slice(0, 5).map((sc) => {
              const scStyle = getSuperChatStyle(sc.amount);
              return (
                <div
                  key={sc.id}
                  style={{
                    background: scStyle.bg,
                    border: scStyle.border,
                    borderRadius: "var(--radius-lg)",
                    padding: "0.2rem 0.6rem",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.4rem",
                    fontSize: "0.72rem",
                    whiteSpace: "nowrap",
                    cursor: "pointer",
                    boxShadow: scStyle.glow,
                  }}
                  title={`"${sc.message}"`}
                >
                  <span style={{ fontWeight: 800, color: "var(--label)" }}>
                    {sc.displayName || sc.username}
                  </span>
                  <span style={{
                    background: scStyle.badgeBg,
                    color: scStyle.badgeColor,
                    padding: "0.1rem 0.4rem",
                    borderRadius: "var(--radius-sm)",
                    fontWeight: 800,
                    fontSize: "0.68rem",
                  }}>
                    {formatSuperChatAmount(sc.amount, sc.currency)}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Warning if no token */}
        {!token && (
          <div
            style={{
              padding: "0.4rem 0.6rem",
              background: "color-mix(in srgb, var(--system-orange) 10%, transparent)",
              border: "1px solid color-mix(in srgb, var(--system-orange) 30%, transparent)",
              borderRadius: "var(--radius-sm)",
              fontSize: "0.72rem",
              color: "#fbbf24",
              marginTop: "0.4rem",
            }}
          >
            Sign in first on the Auth tab to chat and participate.
          </div>
        )}

        {lastError && (
          <div
            style={{
              padding: "0.4rem 0.6rem",
              background: "color-mix(in srgb, var(--system-red) 10%, transparent)",
              border: "1px solid color-mix(in srgb, var(--system-red) 30%, transparent)",
              borderRadius: "var(--radius-sm)",
              fontSize: "0.72rem",
              color: "#f87171",
              marginTop: "0.4rem",
            }}
          >
            {lastError}
          </div>
        )}

        {/* ── Messages Feed ── */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: "0.5rem",
            padding: "0.6rem 0.2rem 0.6rem 0",
          }}
        >
          {messages.length === 0 ? (
            <div style={{ margin: "auto", textAlign: "center", color: "var(--text-muted)", fontSize: "0.85rem" }}>
              <p>No messages yet.</p>
              <p style={{ fontSize: "0.75rem", marginTop: "0.25rem" }}>
                {status === "CONNECTED" ? "Say hello in the chat!" : "Connect to start receiving chat messages."}
              </p>
            </div>
          ) : (
            messages.map((m) => {
              if (m.isSystem) {
                return (
                  <div
                    key={m.id}
                    style={{
                      fontSize: "0.75rem",
                      color: "var(--system-orange)",
                      background: "color-mix(in srgb, var(--system-orange) 10%, transparent)",
                      border: "1px dashed color-mix(in srgb, var(--system-orange) 30%, transparent)",
                      borderRadius: "var(--radius-sm)",
                      padding: "0.3rem 0.6rem",
                      textAlign: "center",
                      fontWeight: 600,
                    }}
                  >
                    {m.message}
                  </div>
                );
              }

              // Super Chat Highlighted Card
              if (m.isSuperChat && m.superChat) {
                const scStyle = getSuperChatStyle(m.superChat.amount);
                return (
                  <div
                    key={m.id}
                    style={{
                      background: scStyle.bg,
                      border: scStyle.border,
                      borderRadius: "var(--radius-md)",
                      padding: "0.65rem 0.8rem",
                      boxShadow: scStyle.glow,
                      fontSize: "0.82rem",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.35rem" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                        <span style={{
                          background: scStyle.badgeBg,
                          color: scStyle.badgeColor,
                          fontWeight: 900,
                          fontSize: "0.78rem",
                          padding: "2px 8px",
                          borderRadius: "var(--radius-md)",
                        }}>
                          {formatSuperChatAmount(m.superChat.amount, m.superChat.currency)}
                        </span>
                        <span style={{ fontWeight: 800, color: "var(--label)" }}>
                          {m.displayName || m.username}
                        </span>
                        <span style={{ fontSize: "0.65rem", color: "rgba(var(--fg-rgb), 0.7)" }}>
                          Lv.{m.userLevel ?? 1}
                        </span>
                      </div>
                      <span style={{ fontSize: "0.68rem", color: "rgba(var(--fg-rgb), 0.6)" }}>
                        {m.timestamp}
                      </span>
                    </div>
                    <div style={{ color: scStyle.textColor, fontWeight: 600, wordBreak: "break-word" }}>
                      {m.message}
                    </div>
                  </div>
                );
              }

              const isMe = user?.username === m.username;
              const senderLvl = m.userLevel || (isMe ? user?.level || 1 : 1);
              const topRank = m.topRank;

              return (
                <div
                  key={m.id}
                  style={{
                    background: isMe ? "rgba(224, 122, 95, 0.08)" : "var(--bg-subtle)",
                    border: isMe ? "1px solid rgba(224, 122, 95, 0.2)" : "1px solid var(--border-subtle)",
                    borderRadius: "var(--radius-sm)",
                    padding: "0.45rem 0.6rem",
                    fontSize: "0.8125rem",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.2rem" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
                      {/* Top 3 rank badge */}
                      {topRank === 1 ? (
                        <span title="Rank #1 Leaderboard" style={{ fontSize: "0.8rem" }}>🥇</span>
                      ) : topRank === 2 ? (
                        <span title="Rank #2 Leaderboard" style={{ fontSize: "0.8rem" }}>🥈</span>
                      ) : topRank === 3 ? (
                        <span title="Rank #3 Leaderboard" style={{ fontSize: "0.8rem" }}>🥉</span>
                      ) : null}

                      {/* Level badge */}
                      <span
                        style={{
                          fontSize: "0.6rem",
                          fontWeight: 800,
                          padding: "0.08rem 0.3rem",
                          borderRadius: "var(--radius-xs)",
                          background:
                            topRank === 1
                              ? "color-mix(in srgb, var(--system-orange) 25%, transparent)"
                              : senderLvl >= 10
                              ? "color-mix(in srgb, var(--system-orange) 20%, transparent)"
                              : "rgba(100, 116, 139, 0.25)",
                          border:
                            topRank === 1
                              ? "1px solid color-mix(in srgb, var(--system-orange) 60%, transparent)"
                              : senderLvl >= 10
                              ? "1px solid color-mix(in srgb, var(--system-orange) 50%, transparent)"
                              : "1px solid rgba(148, 163, 184, 0.3)",
                          color: topRank === 1 ? "#fef08a" : senderLvl >= 10 ? "#fbbf24" : "#94a3b8",
                          letterSpacing: "0.02em",
                        }}
                        title={`Level ${senderLvl}`}
                      >
                        Lv.{senderLvl}
                      </span>

                      <span
                        style={{
                          fontWeight: 700,
                          color: isMe ? "var(--accent-peach)" : "#93c5fd",
                        }}
                      >
                        {m.displayName || m.username}
                      </span>
                    </div>
                    <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>{m.timestamp}</span>
                  </div>
                  <p style={{ color: "var(--text-primary)", wordBreak: "break-word", margin: 0 }}>
                    {m.message}
                  </p>
                </div>
              );
            })
          )}
          <div ref={chatBottomRef} />
        </div>

        {/* ── Super Chat Modal ── */}
        {showSuperChatModal && (
          <div style={{
            position: "absolute",
            bottom: "70px",
            left: "12px",
            right: "12px",
            background: "#16161a",
            border: "1px solid rgba(var(--fg-rgb), 0.12)",
            borderRadius: "var(--radius-md)",
            padding: "16px",
            boxShadow: "0 16px 36px rgba(0, 0, 0, 0.7)",
            zIndex: 100,
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
              <strong style={{ fontSize: "14px", color: "#fde047", display: "flex", alignItems: "center", gap: "6px" }}>
                <span>💰</span> Send a Super Chat
              </strong>
              <button
                type="button"
                onClick={() => setShowSuperChatModal(false)}
                style={{ background: "transparent", border: "none", color: "var(--label-secondary)", cursor: "pointer", fontSize: "16px" }}
              >
                ✕
              </button>
            </div>

            {superChatError && (
              <div style={{ background: "color-mix(in srgb, var(--system-red) 15%, transparent)", color: "#fca5a5", padding: "6px 10px", borderRadius: "var(--radius-sm)", fontSize: "11px", marginBottom: "10px" }}>
                ⚠️ {superChatError}
              </div>
            )}
            {superChatSuccess && (
              <div style={{ background: "color-mix(in srgb, var(--system-green) 15%, transparent)", color: "#86efac", padding: "6px 10px", borderRadius: "var(--radius-sm)", fontSize: "11px", marginBottom: "10px" }}>
                ✓ {superChatSuccess}
              </div>
            )}

            <form onSubmit={handleSendSuperChat} style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              {/* Presets */}
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {[50, 100, 250, 500, 1000, 2000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setSuperChatAmount(amt)}
                    style={{
                      padding: "4px 8px",
                      borderRadius: "var(--radius-sm)",
                      fontSize: "11px",
                      fontWeight: 700,
                      cursor: "pointer",
                      border: superChatAmount === amt ? "1px solid #fde047" : "1px solid rgba(var(--fg-rgb), 0.1)",
                      background: superChatAmount === amt ? "color-mix(in srgb, var(--system-orange) 20%, transparent)" : "rgba(var(--fg-rgb), 0.04)",
                      color: superChatAmount === amt ? "#fde047" : "#cbd5e1",
                    }}
                  >
                    {formatSuperChatAmount(amt)}
                  </button>
                ))}
              </div>

              {/* Message */}
              <textarea
                value={superChatMessage}
                onChange={(e) => setSuperChatMessage(e.target.value)}
                placeholder="Highlight your message to the creator..."
                maxLength={200}
                rows={2}
                required
                style={{
                  background: "rgba(0, 0, 0, 0.5)",
                  border: "1px solid rgba(var(--fg-rgb), 0.12)",
                  borderRadius: "var(--radius-sm)",
                  padding: "8px",
                  color: "#fff",
                  fontSize: "12px",
                  resize: "none",
                  outline: "none",
                }}
              />

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "10px", color: "var(--label-secondary)" }}>
                  {superChatMessage.length}/200 chars
                </span>
                <button
                  type="submit"
                  disabled={superChatSubmitting || !superChatMessage.trim()}
                  style={{
                    background: "linear-gradient(135deg, var(--system-yellow), #ca8a04)",
                    border: "none",
                    borderRadius: "var(--radius-sm)",
                    padding: "6px 14px",
                    color: "#000",
                    fontWeight: 800,
                    fontSize: "12px",
                    cursor: "pointer",
                  }}
                >
                  {superChatSubmitting ? "Sending..." : `Send ${formatSuperChatAmount(superChatAmount)}`}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ── Unicode Emoji Picker Popover ── */}
        {showEmojiPicker && (
          <div
            ref={emojiPickerRef}
            style={{
              position: "absolute",
              bottom: "65px",
              left: "12px",
              background: "var(--bg-glass-heavy)",
              border: "1px solid rgba(var(--fg-rgb), 0.15)",
              borderRadius: "var(--radius-md)",
              padding: "8px",
              boxShadow: "0 10px 30px rgba(0, 0, 0, 0.6)",
              display: "grid",
              gridTemplateColumns: "repeat(6, 1fr)",
              gap: "4px",
              zIndex: 90,
            }}
          >
            {EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => handleAddEmoji(emoji)}
                style={{
                  background: "transparent",
                  border: "none",
                  fontSize: "1.2rem",
                  cursor: "pointer",
                  padding: "4px",
                  borderRadius: "var(--radius-sm)",
                  transition: "transform 0.1s ease",
                }}
                onMouseEnter={(e) => {
                  (e.currentTarget as HTMLButtonElement).style.transform = "scale(1.2)";
                }}
                onMouseLeave={(e) => {
                  (e.currentTarget as HTMLButtonElement).style.transform = "scale(1)";
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        {/* ── Input bar with Emoji & Super Chat buttons ── */}
        <form onSubmit={handleSendMessage} style={{ display: "flex", gap: "0.4rem", marginTop: "0.5rem" }}>
          <button
            type="button"
            onClick={() => setShowEmojiPicker(!showEmojiPicker)}
            className="btn btn-secondary btn-sm"
            style={{ padding: "0.4rem 0.5rem", fontSize: "1rem" }}
            title="Emoji picker"
          >
            😀
          </button>

          <input
            className="input-field"
            style={{ fontSize: "0.85rem", flex: 1 }}
            placeholder={status === "CONNECTED" ? "Send a message... (max 500 chars)" : "Connect to send messages"}
            value={inputText}
            maxLength={500}
            onChange={(e) => setInputText(e.target.value)}
            disabled={status !== "CONNECTED"}
          />

          <button
            type="button"
            onClick={() => setShowSuperChatModal(!showSuperChatModal)}
            disabled={status !== "CONNECTED"}
            style={{
              background: "linear-gradient(135deg, color-mix(in srgb, var(--system-orange) 20%, transparent), color-mix(in srgb, var(--system-orange) 30%, transparent))",
              border: "1px solid color-mix(in srgb, var(--system-orange) 50%, transparent)",
              color: "#fde047",
              fontWeight: 800,
              fontSize: "0.75rem",
              padding: "0.4rem 0.65rem",
              borderRadius: "var(--radius-sm)",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
            title="Send highlighted Super Chat"
          >
            Super Chat
          </button>

          <button
            type="submit"
            disabled={status !== "CONNECTED" || !inputText.trim()}
            className="btn btn-primary btn-sm"
            style={{ padding: "0.5rem 0.85rem" }}
          >
            Send
          </button>
        </form>
      </div>

      {/* ── Host Watch Party Modal ── */}
      {showPartyModal && (
        <div style={{
          WebkitBackdropFilter: "blur(8px)",
          position: "fixed",
          inset: 0,
          background: "rgba(0, 0, 0, 0.45)",
          backdropFilter: "blur(8px)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 1000,
          padding: "1rem",
        }}>
          <div style={{
            background: "#141418",
            border: "1px solid rgba(var(--fg-rgb), 0.12)",
            borderRadius: "var(--radius-lg)",
            padding: "1.75rem",
            maxWidth: "460px",
            width: "100%",
            boxShadow: "0 20px 40px rgba(0, 0, 0, 0.7)",
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <span style={{ fontSize: "1.4rem" }}>🎭</span>
                <h3 style={{ fontSize: "1.15rem", fontWeight: 800 }}>Host Watch Party</h3>
              </div>
              <button
                onClick={() => setShowPartyModal(false)}
                className="btn btn-secondary btn-sm"
                style={{ padding: "0.2rem 0.5rem" }}
              >✕</button>
            </div>

            <div style={{
              background: "rgba(var(--fg-rgb), 0.04)",
              borderRadius: "var(--radius-md)",
              padding: "0.75rem",
              marginBottom: "1.2rem",
              display: "flex",
              alignItems: "center",
              gap: "0.6rem",
            }}>
              <span style={{ fontSize: "1.2rem" }}>📺</span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>Selected Stream:</div>
                <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--label)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {publicStatus?.streamTitle || "Live Broadcast"}
                </div>
              </div>
              <span className="badge badge-live" style={{ fontSize: "0.65rem" }}>● LIVE</span>
            </div>

            {partyError && (
              <div style={{
                padding: "0.6rem",
                borderRadius: "var(--radius-sm)",
                background: "color-mix(in srgb, var(--system-red) 15%, transparent)",
                border: "1px solid color-mix(in srgb, var(--system-red) 30%, transparent)",
                color: "#f87171",
                fontSize: "0.8rem",
                marginBottom: "1rem",
              }}>
                {partyError}
              </div>
            )}

            <form onSubmit={async (e) => {
              e.preventDefault();
              if (!token) return;
              setPartyCreating(true);
              setPartyError(null);
              // Never fall back to the stream key: party members receive this id.
              const targetStreamId = publicStatus?.streamId;
              if (!targetStreamId) {
                setPartyCreating(false);
                setPartyError("This channel has no stream to watch yet.");
                return;
              }
              const defaultName = `${publicStatus?.streamTitle || "Stream"} Watch Party`;
              const res = await api.watchParty.create({
                name: partyName.trim() || defaultName,
                description: partyDescription.trim() || undefined,
                streamId: targetStreamId,
                isPublic: partyIsPublic,
                maxMembers: partyMaxMembers,
                voiceEnabled: true,
              }, token);

              setPartyCreating(false);
              if (!res.success) {
                setPartyError(res.error || "Failed to create watch party");
                return;
              }

              setShowPartyModal(false);
              if (onHostWatchParty) {
                onHostWatchParty(res.data);
              }
            }} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
              <div>
                <label style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--text-secondary)", marginBottom: "0.3rem", display: "block" }}>
                  Party Name
                </label>
                <input
                  className="input-field"
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  placeholder="e.g. Valorant Finals with Friends"
                  required
                />
              </div>

              <div>
                <label style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--text-secondary)", marginBottom: "0.3rem", display: "block" }}>
                  Description (Optional)
                </label>
                <input
                  className="input-field"
                  value={partyDescription}
                  onChange={(e) => setPartyDescription(e.target.value)}
                  placeholder="Come hang out and chat!"
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                <div>
                  <label style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--text-secondary)", marginBottom: "0.3rem", display: "block" }}>
                    Privacy
                  </label>
                  <select
                    className="input-field"
                    value={partyIsPublic ? "public" : "private"}
                    onChange={(e) => setPartyIsPublic(e.target.value === "public")}
                  >
                    <option value="public">🌐 Public (Anyone can join)</option>
                    <option value="private">🔒 Private (Invite code only)</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--text-secondary)", marginBottom: "0.3rem", display: "block" }}>
                    Max Participants ({partyMaxMembers})
                  </label>
                  <input
                    type="range"
                    min={2}
                    max={20}
                    value={partyMaxMembers}
                    onChange={(e) => setPartyMaxMembers(parseInt(e.target.value, 10))}
                    style={{ width: "100%", accentColor: "var(--tint)", marginTop: "0.5rem" }}
                  />
                </div>
              </div>

              <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.5rem" }}>
                <button
                  type="button"
                  onClick={() => setShowPartyModal(false)}
                  className="btn btn-secondary"
                  style={{ flex: 1 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={partyCreating}
                  className="btn btn-primary"
                  style={{
                    flex: 2,
                    background: "var(--tint)",
                    border: "none",
                    fontWeight: 700,
                  }}
                >
                  {partyCreating ? "Creating Party..." : "🚀 Launch Watch Party"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
