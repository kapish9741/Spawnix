"use client";

import React, { useState, useEffect, useCallback } from "react";
import { api } from "../lib/api";

interface AuthTesterProps {
  user: any | null;
  token: string | null;
  onLoginSuccess: (user: any, token: string, refreshToken?: string) => void;
  onLogout: () => void;
}

export function AuthTester({
  user,
  token,
  onLoginSuccess,
  onLogout,
}: AuthTesterProps) {
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Register state
  const [regEmail, setRegEmail] = useState("");
  const [regUsername, setRegUsername] = useState("");
  const [regPassword, setRegPassword] = useState("Password123!");
  const [regDisplayName, setRegDisplayName] = useState("");

  // Login state
  const [loginIdentifier, setLoginIdentifier] = useState("");
  const [loginPassword, setLoginPassword] = useState("Password123!");

  // Profile Edit state
  const [editDisplayName, setEditDisplayName] = useState(user?.displayName || "");
  const [editBio, setEditBio] = useState(user?.bio || "");
  const [editAvatarUrl, setEditAvatarUrl] = useState(user?.avatarUrl || "");
  const [editBannerUrl, setEditBannerUrl] = useState(user?.bannerUrl || "");
  const [profileSaving, setProfileSaving] = useState(false);

  // Level & XP state
  const [xpInfo, setXpInfo] = useState<any | null>(null);
  const [xpLoading, setXpLoading] = useState(false);

  const fetchXpInfo = React.useCallback(async () => {
    if (!token) return;
    setXpLoading(true);
    const res = await api.xp.getMyLevelInfo(token);
    setXpLoading(false);
    if (res.success && res.data) {
      setXpInfo(res.data);
    }
  }, [token]);

  useEffect(() => {
    if (user && token) {
      fetchXpInfo();
    } else {
      setXpInfo(null);
    }
  }, [user, token, fetchXpInfo]);

  useEffect(() => {
    if (user) {
      setEditDisplayName(user.displayName || user.username || "");
      setEditBio(user.bio || "");
      setEditAvatarUrl(user.avatarUrl || "");
      setEditBannerUrl(user.bannerUrl || "");
    }
  }, [user]);

  const fillRandomTestUser = () => {
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const uname = `creator_${randomSuffix}`;
    setRegUsername(uname);
    setRegEmail(`${uname}@spawnix.dev`);
    setRegDisplayName(`Creator #${randomSuffix}`);
    setRegPassword("Password123!");
    setAuthMode("register");
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const res = await api.auth.register({
      email: regEmail,
      username: regUsername,
      password: regPassword,
      displayName: regDisplayName || undefined,
    });

    setLoading(false);
    if (!res.success) {
      setErrorMsg(res.error || "Registration failed");
    } else if (res.data) {
      setSuccessMsg("Registration successful! Session started.");
      onLoginSuccess(res.data.user, res.data.accessToken, res.data.refreshToken);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const res = await api.auth.login({
      login: loginIdentifier,
      password: loginPassword,
    });

    setLoading(false);
    if (!res.success) {
      setErrorMsg(res.error || "Login failed");
    } else if (res.data) {
      setSuccessMsg("Logged in successfully!");
      onLoginSuccess(res.data.user, res.data.accessToken, res.data.refreshToken);
    }
  };

  const handleRefreshToken = async () => {
    setLoading(true);
    setErrorMsg(null);
    const res = await api.auth.refresh();
    setLoading(false);
    if (!res.success) {
      setErrorMsg(res.error || "Failed to refresh token");
    } else if (res.data) {
      setSuccessMsg("Access token refreshed successfully!");
      if (user) {
        onLoginSuccess(user, res.data.accessToken, res.data.refreshToken);
      }
    }
  };

  const handleFetchMe = async () => {
    if (!token) return;
    setLoading(true);
    setErrorMsg(null);
    const res = await api.auth.me(token);
    setLoading(false);
    if (!res.success) {
      setErrorMsg(res.error || "Failed to fetch /api/v1/auth/me");
    } else if (res.data) {
      setSuccessMsg("User identity verified from backend!");
      onLoginSuccess(res.data, token);
    }
  };

  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setProfileSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const res = await api.users.updateProfile(token, {
      displayName: editDisplayName || undefined,
      bio: editBio || undefined,
      avatarUrl: editAvatarUrl || undefined,
      bannerUrl: editBannerUrl || undefined,
    });

    setProfileSaving(false);
    if (!res.success) {
      setErrorMsg(res.error || "Failed to update profile");
    } else if (res.data) {
      setSuccessMsg("Profile updated successfully!");
      onLoginSuccess(res.data, token);
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: "1.5rem" }}>
      {/* Auth Card (Register / Login) */}
      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button
              onClick={() => setAuthMode("login")}
              className={`btn btn-sm ${authMode === "login" ? "btn-primary" : "btn-secondary"}`}
            >
              Sign In
            </button>
            <button
              onClick={() => setAuthMode("register")}
              className={`btn btn-sm ${authMode === "register" ? "btn-primary" : "btn-secondary"}`}
            >
              Register
            </button>
          </div>

          <button
            type="button"
            onClick={fillRandomTestUser}
            className="btn btn-secondary btn-sm"
            title="Generate a random streamer username/email"
          >
            ⚡ Quick Test User
          </button>
        </div>

        {errorMsg && (
          <div
            style={{
              padding: "0.75rem 1rem",
              background: "color-mix(in srgb, var(--system-red) 12%, transparent)",
              border: "1px solid color-mix(in srgb, var(--system-red) 30%, transparent)",
              borderRadius: "var(--radius-md)",
              color: "#f87171",
              fontSize: "0.85rem",
              marginBottom: "1rem",
            }}
          >
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div
            style={{
              padding: "0.75rem 1rem",
              background: "color-mix(in srgb, var(--system-green) 12%, transparent)",
              border: "1px solid color-mix(in srgb, var(--system-green) 30%, transparent)",
              borderRadius: "var(--radius-md)",
              color: "#4ade80",
              fontSize: "0.85rem",
              marginBottom: "1rem",
            }}
          >
            {successMsg}
          </div>
        )}

        {authMode === "login" ? (
          <form onSubmit={handleLogin} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-secondary)", marginBottom: "0.35rem" }}>
                Username or Email
              </label>
              <input
                className="input-field"
                type="text"
                placeholder="e.g. streamer_1 or creator@spawnix.dev"
                value={loginIdentifier}
                onChange={(e) => setLoginIdentifier(e.target.value)}
                required
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-secondary)", marginBottom: "0.35rem" }}>
                Password
              </label>
              <input
                className="input-field"
                type="password"
                placeholder="Min 8 characters"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                required
              />
            </div>
            <button type="submit" disabled={loading} className="btn btn-primary" style={{ marginTop: "0.5rem" }}>
              {loading ? "Authenticating..." : "Log In to SpawniX"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div>
              <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-secondary)", marginBottom: "0.35rem" }}>
                Email Address
              </label>
              <input
                className="input-field"
                type="email"
                placeholder="creator@spawnix.dev"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                required
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-secondary)", marginBottom: "0.35rem" }}>
                Username (letters, numbers, underscores)
              </label>
              <input
                className="input-field"
                type="text"
                placeholder="e.g. spawni_pro"
                value={regUsername}
                onChange={(e) => setRegUsername(e.target.value)}
                required
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-secondary)", marginBottom: "0.35rem" }}>
                Display Name (Optional)
              </label>
              <input
                className="input-field"
                type="text"
                placeholder="e.g. Neon Ninja"
                value={regDisplayName}
                onChange={(e) => setRegDisplayName(e.target.value)}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: "0.8rem", color: "var(--text-secondary)", marginBottom: "0.35rem" }}>
                Password (min 8 chars)
              </label>
              <input
                className="input-field"
                type="password"
                placeholder="At least 8 characters"
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                required
              />
            </div>
            <button type="submit" disabled={loading} className="btn btn-primary" style={{ marginTop: "0.5rem" }}>
              {loading ? "Creating Account..." : "Create SpawniX Account"}
            </button>
          </form>
        )}
      </div>

      {/* Active Session & Profile Inspector */}
      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1.25rem" }}>
          <h3 style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--label)" }}>
            Active Session & Tokens
          </h3>
          {user && (
            <button
              onClick={async () => {
                // Ends the server session and clears the stored tokens, not just this page's state.
                await api.auth.logout();
                onLogout();
              }}
              className="btn btn-danger btn-sm"
            >
              Log Out
            </button>
          )}
        </div>

        {user ? (
          <div>
            {/* ── Enhanced Profile Card ── */}
            <div style={{
              borderRadius: "var(--radius-md)",
              overflow: "hidden",
              marginBottom: "1.25rem",
              border: "1px solid var(--border-subtle)",
            }}>
              {/* Banner */}
              <div style={{
                height: "80px",
                background: user.bannerUrl
                  ? `url(${user.bannerUrl}) center/cover`
                  : "linear-gradient(135deg, #1a1a2e 0%, #16213e 50%, #0f3460 100%)",
                position: "relative",
              }}>
                <div style={{
                  position: "absolute", inset: 0,
                  background: "linear-gradient(to top, rgba(20,20,28,0.8) 0%, transparent 60%)",
                }} />
              </div>

              {/* Profile Info */}
              <div style={{
                padding: "0 1rem 1rem",
                background: "var(--bg-subtle)",
                position: "relative",
              }}>
                {/* Avatar */}
                <div style={{
                  width: "56px", height: "56px",
                  borderRadius: "50%",
                  background: user.avatarUrl
                    ? `url(${user.avatarUrl}) center/cover`
                    : "linear-gradient(135deg, var(--accent-red) 0%, #8B0000 100%)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: "1.4rem", fontWeight: 800, color: "var(--label)",
                  border: "3px solid var(--bg-subtle)",
                  marginTop: "-28px",
                  boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
                  backgroundSize: "cover",
                }}>
                  {!user.avatarUrl && user.username?.charAt(0).toUpperCase()}
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginTop: "0.5rem" }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <h4 style={{ fontSize: "1.1rem", fontWeight: 800 }}>{user.displayName || user.username}</h4>
                      <span className="badge badge-peach" style={{ fontSize: "0.65rem" }}>{user.role || "USER"}</span>
                    </div>
                    <p style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>@{user.username} • {user.email}</p>
                    {user.bio && (
                      <p style={{
                        fontSize: "0.82rem", color: "var(--text-secondary)",
                        marginTop: "0.35rem", lineHeight: "1.5",
                        maxWidth: "400px",
                      }}>
                        {user.bio}
                      </p>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: "0.3rem", alignItems: "center", marginTop: "0.25rem" }}>
                    <span style={{
                      fontSize: "0.68rem", fontWeight: 800, padding: "0.15rem 0.5rem",
                      borderRadius: "var(--radius-pill)",
                      background: "linear-gradient(135deg, color-mix(in srgb, var(--system-red) 25%, transparent) 0%, color-mix(in srgb, var(--system-orange) 25%, transparent) 100%)",
                      border: "1px solid color-mix(in srgb, var(--system-orange) 50%, transparent)",
                      color: "#fb923c",
                    }}>⚡ Lv.{user.level ?? 1}</span>
                    <span style={{
                      fontSize: "0.68rem", fontWeight: 800, padding: "0.15rem 0.5rem",
                      borderRadius: "var(--radius-pill)",
                      background: "color-mix(in srgb, var(--system-orange) 15%, transparent)",
                      border: "1px solid color-mix(in srgb, var(--system-orange) 40%, transparent)",
                      color: "#fde047",
                    }}>💰 {(user.virtualPoints ?? 5000).toLocaleString()}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Level & XP Progression Card */}
            <div
              style={{
                background: "linear-gradient(135deg, color-mix(in srgb, var(--system-red) 8%, transparent) 0%, color-mix(in srgb, var(--system-orange) 5%, transparent) 100%)",
                border: "1px solid color-mix(in srgb, var(--system-orange) 25%, transparent)",
                borderRadius: "var(--radius-md)",
                padding: "1.25rem",
                marginBottom: "1.25rem",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: "0.85rem", flexWrap: "wrap", gap: "0.5rem" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <span
                      style={{
                        background: "var(--accent-purple)",
                        color: "#fff",
                        fontWeight: 900,
                        fontSize: "0.85rem",
                        padding: "0.2rem 0.65rem",
                        borderRadius: "var(--radius-pill)",
                        boxShadow: "none",
                      }}
                    >
                      LEVEL {xpInfo?.progress?.currentLevel ?? user.level ?? 1}
                    </span>
                    <span style={{ fontWeight: 700, fontSize: "1rem", color: "var(--label)" }}>
                      {xpInfo?.progress?.title ?? "Novice Explorer"}
                    </span>
                  </div>
                  <p style={{ fontSize: "0.78rem", color: "var(--text-secondary)", marginTop: "0.25rem" }}>
                    Earn XP by <strong>watching live streams</strong> (+10 XP / 30s) and <strong>chatting</strong> (+5 XP / message).
                  </p>
                </div>

                <button
                  onClick={fetchXpInfo}
                  disabled={xpLoading}
                  className="btn btn-secondary btn-sm"
                  style={{ fontSize: "0.72rem", padding: "0.2rem 0.5rem" }}
                  title="Refresh Level & XP Progress"
                >
                  {xpLoading ? "Updating..." : "🔄 Refresh XP"}
                </button>
              </div>

              {/* XP Progress Bar */}
              <div style={{ marginBottom: "1rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.75rem", marginBottom: "0.35rem" }}>
                  <span style={{ color: "var(--text-muted)" }}>
                    Progress to <strong>Level {(xpInfo?.progress?.currentLevel ?? user.level ?? 1) + 1}</strong>
                  </span>
                  <span style={{ fontWeight: 700, color: "var(--accent-purple-bright)" }}>
                    {xpInfo?.progress?.xpInCurrentLevel ?? 0} / {xpInfo?.progress?.xpNeededForNextLevel ?? 100} XP ({xpInfo?.progress?.progressPercentage ?? 0}%)
                  </span>
                </div>
                <div
                  style={{
                    height: "8px",
                    background: "rgba(var(--fg-rgb), 0.08)",
                    borderRadius: "var(--radius-pill)",
                    overflow: "hidden",
                    border: "1px solid rgba(var(--fg-rgb), 0.1)",
                  }}
                >
                  <div
                    style={{
                      height: "100%",
                      width: `${xpInfo?.progress?.progressPercentage ?? 0}%`,
                      background: "linear-gradient(90deg, var(--tint), var(--tint))",
                      borderRadius: "var(--radius-pill)",
                      transition: "width 0.4s ease",
                      boxShadow: "none",
                    }}
                  />
                </div>
              </div>

              {/* XP Stats Breakdown */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                  gap: "0.75rem",
                  marginBottom: "1rem",
                }}
              >
                <div style={{ background: "rgba(0,0,0,0.25)", padding: "0.6rem 0.8rem", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-subtle)" }}>
                  <div style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>Total Earned</div>
                  <div style={{ fontSize: "1.1rem", fontWeight: 800, color: "var(--label)" }}>
                    {(xpInfo?.stats?.totalXp ?? user.xp ?? 0).toLocaleString()} <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>XP</span>
                  </div>
                </div>

                <div style={{ background: "rgba(0,0,0,0.25)", padding: "0.6rem 0.8rem", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-subtle)" }}>
                  <div style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>⏱ Watch Time</div>
                  <div style={{ fontSize: "1.1rem", fontWeight: 800, color: "#60a5fa" }}>
                    {(xpInfo?.stats?.watchXp ?? 0).toLocaleString()} <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>XP</span>
                  </div>
                </div>

                <div style={{ background: "rgba(0,0,0,0.25)", padding: "0.6rem 0.8rem", borderRadius: "var(--radius-sm)", border: "1px solid var(--border-subtle)" }}>
                  <div style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>💬 Chat Messages</div>
                  <div style={{ fontSize: "1.1rem", fontWeight: 800, color: "#4ade80" }}>
                    {(xpInfo?.stats?.chatXp ?? 0).toLocaleString()} <span style={{ fontSize: "0.7rem", color: "var(--text-muted)" }}>XP</span>
                  </div>
                </div>
              </div>

              {/* Recent XP Activity Log (Collapsible) */}
              <details style={{ fontSize: "0.78rem" }}>
                <summary style={{ cursor: "pointer", fontWeight: 600, color: "var(--text-secondary)" }}>
                  📜 View Recent XP Activity Log ({xpInfo?.recentLogs?.length ?? 0} events)
                </summary>
                <div style={{ marginTop: "0.6rem", maxHeight: "180px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "0.35rem" }}>
                  {(!xpInfo?.recentLogs || xpInfo.recentLogs.length === 0) ? (
                    <div style={{ color: "var(--text-muted)", fontStyle: "italic", padding: "0.4rem 0" }}>
                      No XP activity yet. Watch a live stream or send chat messages to earn XP!
                    </div>
                  ) : (
                    xpInfo.recentLogs.map((log: any) => (
                      <div
                        key={log.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "0.35rem 0.6rem",
                          background: "rgba(0,0,0,0.3)",
                          borderRadius: "var(--radius-xs)",
                          border: "1px solid rgba(var(--fg-rgb), 0.05)",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                          <span
                            style={{
                              fontSize: "0.65rem",
                              fontWeight: 700,
                              padding: "0.1rem 0.35rem",
                              borderRadius: "var(--radius-xs)",
                              background:
                                log.action === "WATCH_TIME"
                                  ? "rgba(59, 130, 246, 0.2)"
                                  : "color-mix(in srgb, var(--system-green) 20%, transparent)",
                              color:
                                log.action === "WATCH_TIME"
                                  ? "#93c5fd"
                                  : "#86efac",
                            }}
                          >
                            {log.action === "WATCH_TIME" ? "⏱ WATCH TIME" : "💬 CHAT"}
                          </span>
                          <span style={{ color: "var(--text-secondary)" }}>
                            {log.action === "WATCH_TIME"
                              ? `Watched stream session`
                              : `Sent message in stream`}
                          </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                          <span style={{ fontWeight: 800, color: "#fb923c" }}>
                            +{log.amount} XP
                          </span>
                          <span style={{ color: "var(--text-muted)", fontSize: "0.7rem" }}>
                            {new Date(log.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </details>
            </div>

            {/* Quick Session Actions */}
            <div style={{ display: "flex", gap: "0.5rem", marginBottom: "1.25rem", flexWrap: "wrap" }}>
              <button onClick={handleFetchMe} disabled={loading} className="btn btn-secondary btn-sm">
                🔍 Verify /me
              </button>
              <button onClick={handleRefreshToken} disabled={loading} className="btn btn-secondary btn-sm">
                🔄 Refresh Token
              </button>
            </div>

            {/* Token details */}
            <div style={{ marginBottom: "1.25rem" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                <label style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "none", fontWeight: 700 }}>
                  JWT Bearer Token
                </label>
                <button
                  onClick={() => {
                    if (token) navigator.clipboard.writeText(token);
                  }}
                  className="btn btn-sm"
                  style={{ padding: "0.1rem 0.4rem", fontSize: "0.7rem", color: "var(--accent-peach)" }}
                >
                  Copy Token
                </button>
              </div>
              <textarea
                readOnly
                rows={3}
                value={token || ""}
                className="input-field"
                style={{ fontSize: "0.75rem", fontFamily: "var(--font-mono)", resize: "none" }}
              />
            </div>

            {/* Profile Updater */}
            <details open style={{ marginTop: "1rem", borderTop: "1px solid var(--border-subtle)", paddingTop: "1rem" }}>
              <summary style={{ cursor: "pointer", fontSize: "0.875rem", fontWeight: 700, color: "var(--accent-peach)", display: "flex", alignItems: "center", gap: "0.4rem" }}>
                ✏️ Edit Profile
              </summary>
              <form onSubmit={handleUpdateProfile} style={{ display: "flex", flexDirection: "column", gap: "0.85rem", marginTop: "0.85rem" }}>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                    <label style={{ fontSize: "0.75rem", color: "var(--text-secondary)", fontWeight: 600 }}>Display Name</label>
                    <span style={{ fontSize: "0.68rem", color: editDisplayName.length > 24 ? "#f87171" : editDisplayName.length < 3 && editDisplayName.length > 0 ? "#fbbf24" : "var(--text-muted)" }}>
                      {editDisplayName.length}/24
                    </span>
                  </div>
                  <input
                    className="input-field"
                    value={editDisplayName}
                    onChange={(e) => setEditDisplayName(e.target.value)}
                    placeholder="3-24 characters"
                    maxLength={24}
                    minLength={3}
                  />
                </div>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.25rem" }}>
                    <label style={{ fontSize: "0.75rem", color: "var(--text-secondary)", fontWeight: 600 }}>Bio</label>
                    <span style={{ fontSize: "0.68rem", color: editBio.length > 280 ? "#fbbf24" : "var(--text-muted)" }}>
                      {editBio.length}/300
                    </span>
                  </div>
                  <textarea
                    rows={2}
                    className="input-field"
                    value={editBio}
                    onChange={(e) => setEditBio(e.target.value)}
                    placeholder="Tell viewers about yourself..."
                    maxLength={300}
                    style={{ resize: "vertical" }}
                  />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
                  <div>
                    <label style={{ fontSize: "0.75rem", color: "var(--text-secondary)", fontWeight: 600, display: "block", marginBottom: "0.25rem" }}>Avatar URL</label>
                    <input
                      className="input-field"
                      value={editAvatarUrl}
                      onChange={(e) => setEditAvatarUrl(e.target.value)}
                      placeholder="https://..."
                      style={{ fontSize: "0.8rem" }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "0.75rem", color: "var(--text-secondary)", fontWeight: 600, display: "block", marginBottom: "0.25rem" }}>Banner URL</label>
                    <input
                      className="input-field"
                      value={editBannerUrl}
                      onChange={(e) => setEditBannerUrl(e.target.value)}
                      placeholder="https://..."
                      style={{ fontSize: "0.8rem" }}
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={profileSaving || (editDisplayName.length > 0 && editDisplayName.length < 3)}
                  className="btn btn-primary btn-sm"
                  style={{
                    alignSelf: "flex-start",
                    background: "linear-gradient(135deg, var(--accent-red) 0%, #ea580c 100%)",
                    border: "none",
                    fontWeight: 700,
                    padding: "0.4rem 1.2rem",
                  }}
                >
                  {profileSaving ? "Saving..." : "💾 Save Profile"}
                </button>
              </form>
            </details>
          </div>
        ) : (
          <div
            style={{
              padding: "2rem",
              textAlign: "center",
              background: "var(--bg-subtle)",
              borderRadius: "var(--radius-md)",
              color: "var(--text-muted)",
              fontSize: "0.9rem",
            }}
          >
            <p>No active user session.</p>
            <p style={{ fontSize: "0.8rem", marginTop: "0.5rem" }}>
              Please sign in or use the <strong>Quick Test User</strong> button to register a test creator.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
