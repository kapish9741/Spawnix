"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Heart, Radio } from "lucide-react";
import type { ChannelDto } from "@repo/common";
import { Navbar } from "../../components/Navbar";
import { LiveVideoPlayer } from "../../components/LiveVideoPlayer";
import { ChannelChat } from "../../components/channel/ChannelChat";
import { ChannelVideos } from "../../components/media/ChannelVideos";
import { ClipButton } from "../../components/media/ClipButton";
import { api, LOCAL_STORAGE_TOKEN, LOCAL_STORAGE_USER } from "../../lib/api";
import { useSpawniXWebSocket } from "../../lib/useWebSocket";

type LoadState = "loading" | "ready" | "not-found" | "error";

function formatRelative(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const minutes = Math.round(diffMs / 60000);
  if (minutes < 60) return `${Math.max(1, minutes)}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export default function ChannelPage() {
  const params = useParams();
  const username = String(params?.username ?? "").toLowerCase();

  const [user, setUser] = useState<any | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [channel, setChannel] = useState<ChannelDto | null>(null);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [followPending, setFollowPending] = useState(false);
  const [followError, setFollowError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const savedToken = localStorage.getItem(LOCAL_STORAGE_TOKEN);
      const savedUser = localStorage.getItem(LOCAL_STORAGE_USER);
      if (savedToken) setToken(savedToken);
      if (savedUser) setUser(JSON.parse(savedUser));
    } catch {}
    setSessionLoaded(true);
  }, []);

  const loadChannel = useCallback(async () => {
    const res = await api.channels.get(username, token);
    if (res.success && res.data) {
      setChannel(res.data);
      setLoadState("ready");
    } else {
      setLoadState(res.status === 404 || res.status === 400 ? "not-found" : "error");
    }
  }, [username, token]);

  useEffect(() => {
    if (!sessionLoaded || !username) return;
    void loadChannel();
  }, [sessionLoaded, username, loadChannel]);

  // Connect as soon as we know the room; guests are fine.
  const ws = useSpawniXWebSocket(sessionLoaded ? token : null, channel?.roomId ?? "");

  // Go live / offline in place when the creator starts or stops OBS.
  useEffect(() => {
    if (ws.lastStreamEvent) void loadChannel();
  }, [ws.lastStreamEvent, loadChannel]);

  const toggleFollow = async () => {
    if (!channel || !token) return;
    const wasFollowing = channel.isFollowing;
    setFollowError(null);
    setFollowPending(true);
    // Optimistic: flip immediately, reconcile with the server's count.
    setChannel({
      ...channel,
      isFollowing: !wasFollowing,
      followerCount: channel.followerCount + (wasFollowing ? -1 : 1),
    });
    const res = wasFollowing
      ? await api.channels.unfollow(channel.creator.username, token)
      : await api.channels.follow(channel.creator.username, token);
    setFollowPending(false);
    if (res.success && res.data) {
      setChannel((c) => (c ? { ...c, isFollowing: res.data!.following, followerCount: res.data!.followerCount } : c));
    } else {
      setChannel((c) => (c ? { ...c, isFollowing: wasFollowing, followerCount: channel.followerCount } : c));
      setFollowError(res.error || "Couldn't update follow. Try again.");
    }
  };

  const isOwnChannel = Boolean(user && channel && user.id === channel.creator.id);
  const viewerCount = ws.status === "CONNECTED" ? ws.viewerCount : channel?.stream?.viewerCount ?? 0;

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", color: "var(--text-primary)" }}>
      <Navbar user={user} wsStatus={ws.status} isLive={channel?.isLive} />

      <main style={{ width: "100%", maxWidth: 1680, margin: "0 auto", padding: "1.25rem 16px" }}>
        {loadState === "loading" && (
          <div aria-busy="true" style={{ display: "grid", gap: "1rem" }}>
            <div className="card" style={{ aspectRatio: "16 / 9", maxHeight: "70vh" }} />
            <div className="card" style={{ height: 88 }} />
          </div>
        )}

        {loadState === "not-found" && (
          <div className="card" style={{ textAlign: "center", padding: "3rem 1rem" }}>
            <h1 style={{ fontSize: "1.25rem", marginBottom: 8 }}>Channel not found</h1>
            <p style={{ color: "var(--text-muted)", marginBottom: 16 }}>
              There's no SpawniX channel called @{username}.
            </p>
            <Link href="/browse" className="btn btn-secondary">
              Browse live channels
            </Link>
          </div>
        )}

        {loadState === "error" && (
          <div className="card" role="alert" style={{ textAlign: "center", padding: "3rem 1rem" }}>
            <p style={{ marginBottom: 16 }}>We couldn't load this channel.</p>
            <button className="btn btn-secondary" onClick={() => void loadChannel()}>
              Retry
            </button>
          </div>
        )}

        {loadState === "ready" && channel && (
          <div className="channel-layout">
            <div style={{ display: "flex", flexDirection: "column", gap: "1rem", minWidth: 0 }}>
              <LiveVideoPlayer
                key={channel.stream?.id ?? "offline"}
                streamId={channel.stream?.id ?? null}
                masterPlaylistUrl={channel.stream?.playbackUrl ?? null}
                isPublicLive={channel.isLive}
                streamTitle={channel.stream?.title ?? `${channel.creator.displayName} is offline`}
                creatorName={channel.creator.displayName}
                category={channel.stream?.streamCategory}
                thumbnailUrl={channel.stream?.thumbnailUrl ?? undefined}
                viewerCount={viewerCount}
                availableQualities={channel.stream?.availableQualities ?? []}
                transcodingStatus={channel.stream?.transcodingStatus}
                token={token}
                onRefresh={() => void loadChannel()}
              />

              <section className="card" style={{ display: "flex", gap: "1rem", alignItems: "center", flexWrap: "wrap" }}>
                <div
                  aria-hidden
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: "50%",
                    flexShrink: 0,
                    background: channel.creator.avatarUrl
                      ? `center / cover no-repeat url(${JSON.stringify(channel.creator.avatarUrl)})`
                      : "var(--bg-elevated)",
                    outline: channel.isLive ? "2px solid var(--status-live)" : "none",
                    outlineOffset: 2,
                  }}
                />
                <div style={{ flex: 1, minWidth: 200 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h1 style={{ fontSize: "1.1rem", fontWeight: 700 }}>{channel.creator.displayName}</h1>
                    {channel.isLive ? (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          fontSize: "0.7rem",
                          fontWeight: 700,
                          letterSpacing: "0.04em",
                          padding: "2px 8px",
                          borderRadius: "var(--radius-xs)",
                          background: "var(--status-live)",
                          color: "#fff",
                        }}
                      >
                        <Radio size={12} aria-hidden /> LIVE
                      </span>
                    ) : (
                      <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                        Offline{channel.lastStreamedAt ? ` · last live ${formatRelative(channel.lastStreamedAt)}` : ""}
                      </span>
                    )}
                  </div>
                  {channel.stream && (
                    <p style={{ marginTop: 4, fontSize: "0.95rem" }}>{channel.stream.title}</p>
                  )}
                  <p style={{ marginTop: 4, fontSize: "0.8rem", color: "var(--text-muted)" }}>
                    @{channel.creator.username} · {channel.followerCount.toLocaleString()}{" "}
                    {channel.followerCount === 1 ? "follower" : "followers"}
                  </p>
                </div>

                {channel.isLive && channel.stream && <ClipButton streamId={channel.stream.id} token={token} />}

                {isOwnChannel ? (
                  <Link href="/studio" className="btn btn-secondary">
                    Open Studio
                  </Link>
                ) : token ? (
                  <button
                    className={channel.isFollowing ? "btn btn-secondary" : "btn btn-primary"}
                    onClick={() => void toggleFollow()}
                    disabled={followPending}
                    aria-pressed={channel.isFollowing}
                  >
                    <Heart size={16} aria-hidden fill={channel.isFollowing ? "currentColor" : "none"} />
                    {channel.isFollowing ? "Following" : "Follow"}
                  </button>
                ) : (
                  <Link href="/settings" className="btn btn-primary">
                    <Heart size={16} aria-hidden /> Follow
                  </Link>
                )}
              </section>
              {followError && (
                <p role="alert" style={{ color: "var(--status-warning)", fontSize: "0.85rem" }}>
                  {followError}
                </p>
              )}

              {channel.creator.bio && (
                <section className="card">
                  <h2 style={{ fontSize: "0.9rem", fontWeight: 600, marginBottom: 6 }}>About</h2>
                  <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", whiteSpace: "pre-line" }}>
                    {channel.creator.bio}
                  </p>
                </section>
              )}

              <ChannelVideos username={channel.creator.username} />
            </div>

            <ChannelChat
              messages={ws.messages}
              viewerCount={viewerCount}
              status={ws.status}
              isGuest={!token || ws.isGuest}
              lastError={ws.lastError}
              onSend={ws.sendChatMessage}
              moderation={
                channel.viewerCanModerate && user
                  ? {
                      selfId: user.id,
                      onDelete: ws.deleteChatMessage,
                      onTimeout: ws.timeoutUser,
                      onBan: ws.banUser,
                    }
                  : undefined
              }
            />
          </div>
        )}
      </main>
    </div>
  );
}
