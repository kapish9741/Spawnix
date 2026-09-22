"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Navbar } from "../components/Navbar";
import { AuthTester } from "../components/AuthTester";
import { LiveChatTester } from "../components/LiveChatTester";
import { UsersDirectory } from "../components/UsersDirectory";
import { ConsoleLogger } from "../components/ConsoleLogger";
import { CreatorDashboard } from "../components/dashboard/CreatorDashboard";
import { WatchHistory } from "../components/WatchHistory";
import {
  api,
  API_BASE_URL,
  WS_BASE_URL,
  LOCAL_STORAGE_TOKEN,
  LOCAL_STORAGE_USER,
  setStoredSession,
  clearStoredSession,
  getStoredAccessToken,
} from "../lib/api";
import { WsStatus, useSpawniXWebSocket } from "../lib/useWebSocket";

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<string>("dashboard");
  const [user, setUser] = useState<any | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLive, setIsLive] = useState(false);

  const [apiStatus, setApiStatus] = useState<"CHECKING" | "HEALTHY" | "OFFLINE">("CHECKING");
  const [healthData, setHealthData] = useState<any | null>(null);
  const [liveData, setLiveData] = useState<any | null>(null);
  const [readyData, setReadyData] = useState<any | null>(null);
  const [wsServerOnline, setWsServerOnline] = useState<boolean>(false);

  const [activeRoom, setActiveRoom] = useState("room:main");
  const ws = useSpawniXWebSocket(token, activeRoom);

  // Load and validate saved session
  useEffect(() => {
    try {
      const savedToken = localStorage.getItem(LOCAL_STORAGE_TOKEN);
      const savedUser = localStorage.getItem(LOCAL_STORAGE_USER);
      if (savedToken) setToken(savedToken);
      if (savedUser) setUser(JSON.parse(savedUser));

      if (savedToken) {
        // Silently probe /me; if expired, api.ts will auto-refresh it
        api.auth.me(savedToken).then((res) => {
          if (res.success && res.data) {
            setUser(res.data);
            try {
              localStorage.setItem(LOCAL_STORAGE_USER, JSON.stringify(res.data));
            } catch {}
          }
        });
      }
    } catch {
      // localStorage not accessible
    }

    const handleTokenRefreshed = (e: any) => {
      const newToken = e.detail?.accessToken;
      if (newToken) {
        setToken(newToken);
      }
    };

    const handleSessionExpired = () => {
      setToken(null);
      setUser(null);
    };

    window.addEventListener("spawnix:token-refreshed", handleTokenRefreshed);
    window.addEventListener("spawnix:session-expired", handleSessionExpired);

    return () => {
      window.removeEventListener("spawnix:token-refreshed", handleTokenRefreshed);
      window.removeEventListener("spawnix:session-expired", handleSessionExpired);
    };
  }, []);

  const checkHealth = useCallback(async () => {
    setApiStatus("CHECKING");
    try {
      const [resHealth, resLive, resReady, resWs] = await Promise.all([
        api.health.checkHealth(),
        api.health.checkLiveness(),
        api.health.checkReadiness(),
        api.health.checkWsHealth(),
      ]);

      if (resHealth.success) {
        setApiStatus("HEALTHY");
        setHealthData(resHealth.data);
      } else {
        setApiStatus("OFFLINE");
        setHealthData(null);
      }

      if (resLive.success) setLiveData(resLive.data);
      if (resReady.success) {
        setReadyData(resReady.data);
      } else {
        setReadyData(resReady.data || { status: "not_ready (PostgreSQL offline)" });
      }
      setWsServerOnline(Boolean(resWs.success));
    } catch {
      setApiStatus("OFFLINE");
      setWsServerOnline(false);
    }
  }, []);

  useEffect(() => {
    checkHealth();
    const interval = setInterval(checkHealth, 30000); // Poll health every 30s
    return () => clearInterval(interval);
  }, [checkHealth]);

  const handleLoginSuccess = (newUser: any, newToken: string, newRefreshToken?: string) => {
    setUser(newUser);
    setToken(newToken);
    setStoredSession(newToken, newRefreshToken, newUser);
  };

  const handleLogout = async () => {
    await api.auth.logout();
    setUser(null);
    setToken(null);
    clearStoredSession();
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <Navbar
        apiStatus={apiStatus}
        wsStatus={ws.status}
        wsServerOnline={wsServerOnline}
        user={user}
        activeTab={activeTab}
        isLive={isLive}
        onSelectTab={setActiveTab}
        onRefreshHealth={checkHealth}
      />

      <main style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        {/* Tab 0: Creator Dashboard — full width, no container padding */}
        {activeTab === "dashboard" && (
          <CreatorDashboard
            user={user}
            token={token}
            onViewAsAudience={() => setActiveTab("live")}
            onLiveChange={setIsLive}
          />
        )}

        {/* All other tabs inside container */}
        {activeTab !== "dashboard" && (
        <div className="container" style={{ flex: 1 }}>
        {/* Tab 1: Overview & Health */}
        {activeTab === "overview" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
            {/* Hero / Welcome Banner */}
            <div
              className="card"
              style={{
                background: "linear-gradient(135deg, #13131a 0%, #0d0d12 100%)",
                border: "1px solid var(--border-subtle)",
                position: "relative",
                overflow: "hidden",
                padding: "2rem",
              }}
            >
              <div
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
