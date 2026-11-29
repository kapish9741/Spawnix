"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Navbar } from "../components/Navbar";
import {
  Radio,
  Play,
  Video,
  Users,
  Trophy,
  Compass,
  ArrowRight,
  Flame,
  Zap,
  Sparkles,
} from "lucide-react";
import {
  api,
  LOCAL_STORAGE_TOKEN,
  LOCAL_STORAGE_USER,
  clearStoredSession,
} from "../lib/api";
import { useSpawniXWebSocket } from "../lib/useWebSocket";
import { FollowingRow } from "../components/FollowingRow";

export default function HomePage() {
  const [user, setUser] = useState<any | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [publicStatus, setPublicStatus] = useState<any | null>(null);
  const [top3, setTop3] = useState<any[]>([]);

  const ws = useSpawniXWebSocket(token, "");

  useEffect(() => {
    try {
      const savedToken = localStorage.getItem(LOCAL_STORAGE_TOKEN);
      const savedUser = localStorage.getItem(LOCAL_STORAGE_USER);
      if (savedToken) setToken(savedToken);
      if (savedUser) setUser(JSON.parse(savedUser));

      if (savedToken) {
        api.auth.me(savedToken).then((res) => {
          if (res.success && res.data) {
            setUser(res.data);
            try {
              localStorage.setItem(LOCAL_STORAGE_USER, JSON.stringify(res.data));
            } catch {}
          }
        });
      }
    } catch {}

    api.stream.getPublicStatus().then((res) => {
      if (res.success && res.data) {
        setPublicStatus(res.data);
      }
    });

    api.leaderboard.getTop3().then((res) => {
      if (res.success && res.data) {
        setTop3(res.data);
      }
    });
  }, []);

  const handleSignOut = () => {
    clearStoredSession();
    setToken(null);
    setUser(null);
  };

  const isLive = Boolean(publicStatus?.isLive);
  const streamId = publicStatus?.streamId || "main";

  return (
    <div style={{ minHeight: "100vh", background: "transparent", color: "var(--label)", display: "flex", flexDirection: "column" }}>
      {/* Global Minimal Navbar */}
      <Navbar user={user} onSignOut={handleSignOut} isLive={isLive} />

      <main
        style={{
          position: "relative",
          zIndex: 10,
          maxWidth: "1600px",
          margin: "0 auto",
          padding: "1.5rem 1.25rem 4rem",
          width: "100%",
          display: "flex",
          flexDirection: "column",
          gap: "2.5rem",
        }}
      >
        {/* ── HERO BANNER: Featured Live Stream ── */}
        <section
          style={{
            position: "relative",
            width: "100%",
            borderRadius: "var(--radius-md)",
            overflow: "hidden",
            background: "var(--bg-secondary)",
            border: "1px solid rgba(var(--fg-rgb), 0.08)",
            boxShadow: "none",
            padding: "2rem",
            display: "grid",
            gridTemplateColumns: "1.2fr 1fr",
            gap: "2rem",
            alignItems: "center",
          }}
          className="hero-section"
        >
          {/* Hero Left Content */}
          <div style={{ display: "flex", flexDirection: "column", gap: "1.2rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
              <div
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  background: isLive ? "color-mix(in srgb, var(--tint) 16%, transparent)" : "rgba(var(--fg-rgb), 0.06)",
                  border: `1px solid ${isLive ? "color-mix(in srgb, var(--tint) 40%, transparent)" : "rgba(var(--fg-rgb), 0.1)"}`,
                  color: isLive ? "var(--tint-text)" : "var(--label-secondary)",
                  padding: "0.25rem 0.7rem",
                  borderRadius: "20px",
                  fontSize: "0.72rem",
                  fontWeight: 800,
                  letterSpacing: "0.04em",
                }}
              >
                {isLive ? (
                  <>
                    <span className="live-dot" />
                    <span>LIVE NOW</span>
                  </>
                ) : (
                  <>
                    <Radio size={12} />
                    <span>FEATURED BROADCAST</span>
                  </>
                )}
              </div>

              <span style={{ fontSize: "0.78rem", color: "var(--label-secondary)", fontWeight: 600 }}>
                {publicStatus?.streamCategory || "BGMI Competitive"}
              </span>
            </div>

            <h1
              style={{
                fontSize: "2.4rem",
                fontWeight: 800,
                letterSpacing: "-0.03em",
                lineHeight: 1.15,
                color: "var(--label)",
                margin: 0,
              }}
            >
              {publicStatus?.streamTitle || "SpawniX High-Performance Streaming Platform"}
            </h1>

            <p style={{ fontSize: "0.95rem", color: "var(--label-secondary)", lineHeight: 1.6, margin: 0, maxWidth: "560px" }}>
              Experience adaptive bitrate live streaming with real-time synchronized chat,
              virtual point predictions, creator XP leveling, and synchronized watch parties.
            </p>

            {/* CTAs */}
            <div style={{ display: "flex", alignItems: "center", gap: "0.85rem", marginTop: "0.5rem" }}>
              <Link
                href={publicStatus?.creator?.username ? `/${publicStatus.creator.username}` : "/browse"}
                className="btn btn-primary"
                style={{
                  padding: "0.65rem 1.4rem",
                  fontSize: "0.9rem",
                  fontWeight: 700,
                  borderRadius: "var(--radius-sm)",
                  gap: "0.5rem",
                }}
              >
                <Play size={16} fill="#fff" />
                <span>Watch Stream</span>
              </Link>

              <Link
                href="/studio"
                className="btn btn-secondary"
                style={{
                  padding: "0.65rem 1.4rem",
                  fontSize: "0.9rem",
                  fontWeight: 600,
                  borderRadius: "var(--radius-sm)",
                  gap: "0.5rem",
                }}
              >
                <Video size={16} />
                <span>Creator Studio</span>
              </Link>
            </div>
          </div>

          {/* Hero Right: Live Broadcast Preview Card */}
          <div
            style={{
              position: "relative",
              width: "100%",
              aspectRatio: "16 / 9",
              background: "var(--bg-secondary)",
              borderRadius: "var(--radius-sm)",
              overflow: "hidden",
              border: "1px solid rgba(var(--fg-rgb), 0.08)",
              boxShadow: "none",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                position: "absolute",
                top: "10px",
                left: "10px",
                background: "var(--tint)",
                padding: "3px 8px",
                borderRadius: "var(--radius-xs)",
                fontSize: "0.7rem",
                fontWeight: 800,
                color: "#fff",
                letterSpacing: "0.04em",
                zIndex: 10,
              }}
            >
              LIVE
            </div>

            <div className="lg-glass-clear"
              style={{
                position: "absolute",
                bottom: "10px",
                left: "10px",
                padding: "3px 8px",
                borderRadius: "var(--radius-xs)",
                fontSize: "0.72rem",
                fontWeight: 600,
                color: "var(--label)",
                display: "flex",
                alignItems: "center",
                gap: "4px",
                zIndex: 10,
              }}
            >
              <Users size={12} color="var(--accent-purple-bright)" />
              <span>{(publicStatus?.viewerCount || 0).toLocaleString()} viewers</span>
            </div>

            <div style={{ textAlign: "center", color: "var(--label-quaternary)" }}>
              <Radio size={48} color="#3f3f46" style={{ marginBottom: "8px" }} />
              <div style={{ fontSize: "0.8rem", color: "var(--label-tertiary)" }}>
                {isLive ? "Broadcasting Live via MediaMTX & FFmpeg ABR" : "Stream currently offline"}
              </div>
            </div>
          </div>
        </section>

        <FollowingRow token={token} />

        {/* ── SECTION: Top Channels & Categories ── */}
        <section style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <Flame size={20} color="var(--accent-purple-bright)" />
              <h2 style={{ fontSize: "1.25rem", fontWeight: 800, margin: 0, letterSpacing: "-0.02em" }}>
                Trending Live Channels
              </h2>
            </div>
            <Link
              href="/browse"
              style={{
                fontSize: "0.82rem",
                fontWeight: 600,
                color: "var(--accent-purple-bright)",
                textDecoration: "none",
                display: "flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              <span>View All</span>
              <ArrowRight size={14} />
            </Link>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
              gap: "1.25rem",
            }}
          >
            {[
              {
                id: streamId,
                title: publicStatus?.streamTitle || "Ranked Battlegrounds Championship",
                creator: publicStatus?.creator?.displayName || "AlphaSquad",
                category: "BGMI",
                viewers: publicStatus?.viewerCount || 3420,
              },
              {
                id: "valorant-ranked",
                title: "Immortal to Radiant Grind w/ Friends",
                creator: "Phoenix_Pro",
                category: "VALORANT",
                viewers: 2150,
              },
              {
                id: "minecraft-smp",
                title: "Building Giant Cyberpunk City SMP",
                creator: "CraftLegend",
                category: "MINECRAFT",
                viewers: 1480,
              },
              {
                id: "just-chatting",
                title: "Tech Talk, Setup Reviews & Lo-Fi Beats",
                creator: "Zack_Dev",
                category: "JUST_CHATTING",
                viewers: 890,
              },
            ].map((stream) => (
              <Link
                key={stream.id}
                href={`/stream/${stream.id}`}
                style={{
                  textDecoration: "none",
                  color: "inherit",
                  background: "var(--surface)",
                  border: "1px solid rgba(var(--fg-rgb), 0.08)",
                  borderRadius: "var(--radius-md)",
                  overflow: "hidden",
                  transition: "all 0.2s ease",
                  display: "flex",
                  flexDirection: "column",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = "color-mix(in srgb, var(--system-red) 40%, transparent)";
                  e.currentTarget.style.transform = "translateY(-2px)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = "rgba(var(--fg-rgb), 0.08)";
                  e.currentTarget.style.transform = "translateY(0)";
                }}
              >
                <div
                  style={{
                    position: "relative",
                    width: "100%",
                    aspectRatio: "16 / 9",
                    background: "linear-gradient(135deg, #18181c 0%, #0d0d10 100%)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <div
                    style={{
                      position: "absolute",
                      top: "8px",
                      left: "8px",
                      background: "color-mix(in srgb, var(--system-red) 85%, transparent)",
                      padding: "2px 6px",
                      borderRadius: "var(--radius-xs)",
                      fontSize: "0.68rem",
                      fontWeight: 800,
                      color: "var(--label)",
                    }}
                  >
                    LIVE
                  </div>
                  <div className="lg-glass-clear"
                    style={{
                      position: "absolute",
                      bottom: "8px",
                      left: "8px",
                      padding: "2px 6px",
                      borderRadius: "var(--radius-xs)",
                      fontSize: "0.68rem",
                      fontWeight: 600,
                      display: "flex",
                      alignItems: "center",
                      gap: "4px",
                    }}
                  >
                    <Users size={12} color="var(--accent-purple-bright)" />
                    <span>{stream.viewers.toLocaleString()}</span>
                  </div>
                  <Flame size={32} color="#3f3f46" />
                </div>

                <div style={{ padding: "0.85rem", display: "flex", gap: "0.75rem" }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: "50%",
                      background: "var(--tint)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontWeight: 700,
                      fontSize: "0.85rem",
                      flexShrink: 0,
                    }}
                  >
                    {stream.creator.charAt(0)}
                  </div>
                  <div style={{ overflow: "hidden" }}>
                    <div
                      style={{
                        fontSize: "0.85rem",
                        fontWeight: 700,
                        color: "var(--label)",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {stream.title}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "var(--label-secondary)", marginTop: "2px" }}>
                      {stream.creator}
                    </div>
                    <div style={{ fontSize: "0.7rem", color: "var(--label-tertiary)", marginTop: "2px" }}>
                      {stream.category}
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* Tab 5: Network Logs */}
        {activeTab === "console" && (
          <ConsoleLogger
            token={token}
          />
        )}
        </div>
        )}
      </main>

      <footer
        style={{
          borderTop: "1px solid var(--border-subtle)",
          padding: "1rem 1.5rem",
          textAlign: "center",
          color: "var(--text-muted)",
          fontSize: "0.8rem",
          background: "var(--bg-card)",
        }}
      >
        SpawniX Monorepo • Next.js 14 Web • Express v1 Backend • WebSocket Gateway (ws)
      </footer>
    </div>
  );
}
