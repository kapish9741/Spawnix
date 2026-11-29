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
                  position: "absolute",
                  right: "-20px",
                  top: "-20px",
                  width: "250px",
                  height: "250px",
                  background: "radial-gradient(circle, rgba(224, 122, 95, 0.12) 0%, transparent 70%)",
                  pointerEvents: "none",
                }}
              />

              <div style={{ position: "relative", zIndex: 1, maxWidth: "720px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.75rem" }}>
                  <span className="badge badge-peach">Live Testbed</span>
                  <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                    Connecting to backend at <code style={{ color: "var(--text-primary)" }}>{API_BASE_URL}</code>
                  </span>
                </div>

                <h1 style={{ fontSize: "2rem", fontWeight: 800, letterSpacing: "-0.03em", marginBottom: "0.75rem" }}>
                  SpawniX Platform Hub
                </h1>
                <p style={{ color: "var(--text-secondary)", fontSize: "0.95rem", lineHeight: "1.6", marginBottom: "1.5rem" }}>
                  Interactive development frontend to test authentication (JWT & HTTP cookies), user profile management,
                  real-time WebSocket chat rooms, and backend health status.
                </p>

                <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
                  <button onClick={() => setActiveTab("auth")} className="btn btn-primary">
                    {user ? "👤 View Your Profile" : "⚡ Sign In / Test Account"}
                  </button>
                  <button onClick={() => setActiveTab("live")} className="btn btn-secondary">
                    📺 Open Live Stream & Chat
                  </button>
                  <button onClick={() => setActiveTab("users")} className="btn btn-secondary">
                    👥 Browse Users Directory
                  </button>
                  <button onClick={() => setActiveTab("console")} className="btn btn-secondary">
                    📡 View Network Logs
                  </button>
                </div>
              </div>
            </div>

            {/* Architecture Services Status Grid */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "1rem" }}>
              {/* Express HTTP API */}
              <div className="card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
                  <h3 style={{ fontSize: "1rem", fontWeight: 700 }}>Express API</h3>
                  <span className={`badge ${apiStatus === "HEALTHY" ? "badge-online" : "badge-live"}`}>
                    {apiStatus}
                  </span>
                </div>
                <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.75rem" }}>
                  Port: 5002 • CORS Enabled • Modular v1 routing
                </p>
                <div style={{ background: "var(--bg-input)", padding: "0.75rem", borderRadius: "var(--radius-sm)", fontSize: "0.75rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                    <span style={{ color: "var(--text-muted)" }}>/health (Live):</span>
                    <span style={{ color: liveData ? "#4ade80" : "#f87171" }}>{liveData?.status || "unreachable"}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--text-muted)" }}>/ready (DB Status):</span>
                    <span
                      style={{
                        color:
                          readyData?.status === "ready"
                            ? "#4ade80"
                            : readyData
                            ? "#f59e0b"
                            : "#f87171",
                      }}
                    >
                      {readyData?.status || "unreachable"}
                    </span>
                  </div>
                </div>
              </div>

              {/* WebSocket Gateway */}
              <div className="card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
                  <h3 style={{ fontSize: "1rem", fontWeight: 700 }}>WebSocket Gateway</h3>
                  <span className={`badge ${wsServerOnline ? "badge-online" : "badge-live"}`}>
                    {wsServerOnline ? "ONLINE" : "OFFLINE"}
                  </span>
                </div>
                <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.75rem" }}>
                  Real-time room pub/sub • Token auth • Rate limiting
                </p>
                <div style={{ background: "var(--bg-input)", padding: "0.75rem", borderRadius: "var(--radius-sm)", fontSize: "0.75rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                    <span style={{ color: "var(--text-muted)" }}>Server:</span>
                    <span style={{ color: wsServerOnline ? "#4ade80" : "#f87171" }}>
                      {wsServerOnline ? "Port 8080 (Listening)" : "Unreachable"}
                    </span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                    <span style={{ color: "var(--text-muted)" }}>Tunnel Status:</span>
                    <strong style={{ color: ws.status === "CONNECTED" ? "#4ade80" : "var(--accent-peach)" }}>
                      {token ? ws.status : "Waiting for sign-in"}
                    </strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--text-muted)" }}>Active Room:</span>
                    <code style={{ color: "var(--text-primary)" }}>{activeRoom}</code>
                  </div>
                </div>
              </div>

              {/* PostgreSQL & Prisma */}
              <div className="card">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
                  <h3 style={{ fontSize: "1rem", fontWeight: 700 }}>PostgreSQL + Prisma</h3>
                  <span className="badge badge-peach">Storage</span>
                </div>
                <p style={{ fontSize: "0.8rem", color: "var(--text-muted)", marginBottom: "0.75rem" }}>
                  Port 5432 • Users, Streams, Chats, Moderation
                </p>
                <div style={{ background: "var(--bg-input)", padding: "0.75rem", borderRadius: "var(--radius-sm)", fontSize: "0.75rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                    <span style={{ color: "var(--text-muted)" }}>ORM:</span>
                    <span>@repo/db (Prisma Client)</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <span style={{ color: "var(--text-muted)" }}>Status:</span>
                    <span style={{ color: "#4ade80" }}>Configured via .env</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Testing Instructions */}
            <div className="card">
              <h3 style={{ fontSize: "1.1rem", fontWeight: 700, marginBottom: "0.75rem", color: "#fff" }}>
                How to test your application
              </h3>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "1rem" }}>
                <div style={{ background: "var(--bg-subtle)", padding: "1rem", borderRadius: "var(--radius-md)" }}>
                  <div style={{ fontWeight: 700, color: "var(--accent-peach)", marginBottom: "0.35rem" }}>1. Register or Log In</div>
                  <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", lineHeight: "1.5" }}>
                    Go to <strong>Auth & Profile</strong>. Click <em>&ldquo;⚡ Quick Test User&rdquo;</em> to auto-fill a test creator, or sign in with your credentials.
                  </p>
                </div>

                <div style={{ background: "var(--bg-subtle)", padding: "1rem", borderRadius: "var(--radius-md)" }}>
                  <div style={{ fontWeight: 700, color: "var(--accent-peach)", marginBottom: "0.35rem" }}>2. Test WebSocket Chat</div>
                  <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", lineHeight: "1.5" }}>
                    Go to <strong>Live & Chat</strong>. Connect with your session token, join a channel, and exchange real-time broadcast chat messages.
                  </p>
                </div>

                <div style={{ background: "var(--bg-subtle)", padding: "1rem", borderRadius: "var(--radius-md)" }}>
                  <div style={{ fontWeight: 700, color: "var(--accent-peach)", marginBottom: "0.35rem" }}>3. Browse Directory</div>
                  <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", lineHeight: "1.5" }}>
                    Check <strong>Users Directory</strong> to inspect created accounts and profile metadata returned by Express.
                  </p>
                </div>

                <div style={{ background: "var(--bg-subtle)", padding: "1rem", borderRadius: "var(--radius-md)" }}>
                  <div style={{ fontWeight: 700, color: "var(--accent-peach)", marginBottom: "0.35rem" }}>4. Audit Network Traces</div>
                  <p style={{ fontSize: "0.8rem", color: "var(--text-secondary)", lineHeight: "1.5" }}>
                    Open <strong>Network Logs</strong> to inspect payloads, HTTP status codes, latency timings, and headers.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Auth & Profile */}
        {activeTab === "auth" && (
          <AuthTester
            user={user}
            token={token}
            onLoginSuccess={handleLoginSuccess}
            onLogout={handleLogout}
          />
        )}

        {/* Tab 3: Live & Chat */}
        {activeTab === "live" && (
          <LiveChatTester
            token={token}
            user={user}
            roomId={activeRoom}
            setRoomId={setActiveRoom}
            ws={ws}
          />
        )}

        {/* Tab: User Watch History */}
        {activeTab === "history" && (
          <WatchHistory
            user={user}
            token={token}
            onWatchStream={() => setActiveTab("live")}
            onSignInPrompt={() => setActiveTab("auth")}
          />
        )}

        {/* Tab 4: Users Directory */}
        {activeTab === "users" && (
          <UsersDirectory />
        )}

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
