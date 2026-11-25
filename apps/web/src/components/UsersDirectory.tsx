"use client";

import React, { useState, useEffect } from "react";
import { api } from "../lib/api";

export function UsersDirectory() {
  const [users, setUsers] = useState<any[]>([]);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [viewMode, setViewMode] = useState<"all" | "leaderboard">("all");
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedUser, setSelectedUser] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchUsers = async () => {
    setLoading(true);
    setError(null);
    const res = await api.users.list(50);
    setLoading(false);
    if (!res.success) {
      setError(res.error || "Failed to load users");
    } else if (res.data) {
      const list = Array.isArray(res.data) ? res.data : res.data.items || [];
      setUsers(list);
    }
  };

  const fetchLeaderboard = async () => {
    setLoading(true);
    setError(null);
    const res = await api.xp.getLeaderboard(50);
    setLoading(false);
    if (!res.success) {
      setError(res.error || "Failed to load leaderboard");
    } else if (res.data) {
      setLeaderboard(res.data);
    }
  };

  useEffect(() => {
    if (viewMode === "all") {
      fetchUsers();
    } else {
      fetchLeaderboard();
    }
  }, [viewMode]);

  const handleInspectUser = async (username: string) => {
    setDetailLoading(true);
    setSelectedUser(null);
    const res = await api.users.getByUsername(username);
    setDetailLoading(false);
    if (res.success && res.data) {
      setSelectedUser(res.data);
    }
  };

  const filteredUsers = users.filter((u: any) => {
    const term = search.toLowerCase();
    return (
      u.username?.toLowerCase().includes(term) ||
      u.displayName?.toLowerCase().includes(term) ||
      u.email?.toLowerCase().includes(term)
    );
  });

  const listToRender = viewMode === "all" ? filteredUsers : leaderboard.filter((u: any) => {
    const term = search.toLowerCase();
    return (
      u.username?.toLowerCase().includes(term) ||
      u.displayName?.toLowerCase().includes(term)
    );
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* Header & Controls */}
      <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "1rem" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", marginBottom: "0.35rem" }}>
            <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--label)" }}>
              {viewMode === "all" ? "Users Directory" : "🏆 Platform XP Leaderboard"}
            </h2>
            <div style={{ display: "flex", background: "var(--bg-input)", borderRadius: "var(--radius-sm)", padding: "0.15rem", border: "1px solid var(--border-subtle)" }}>
              <button
                onClick={() => setViewMode("all")}
                style={{
                  background: viewMode === "all" ? "var(--bg-card-hover)" : "transparent",
                  color: viewMode === "all" ? "#fff" : "var(--text-secondary)",
                  border: "none",
                  borderRadius: "var(--radius-xs)",
                  fontSize: "0.75rem",
                  fontWeight: viewMode === "all" ? 700 : 500,
                  padding: "0.25rem 0.6rem",
                  cursor: "pointer",
                }}
              >
                👥 All Users
              </button>
              <button
                onClick={() => setViewMode("leaderboard")}
                style={{
                  background: viewMode === "leaderboard" ? "linear-gradient(135deg, color-mix(in srgb, var(--system-red) 40%, transparent) 0%, color-mix(in srgb, var(--system-orange) 40%, transparent) 100%)" : "transparent",
                  color: viewMode === "leaderboard" ? "#fb923c" : "var(--text-secondary)",
                  border: "none",
                  borderRadius: "var(--radius-xs)",
                  fontSize: "0.75rem",
                  fontWeight: viewMode === "leaderboard" ? 700 : 500,
                  padding: "0.25rem 0.6rem",
                  cursor: "pointer",
                }}
              >
                🏆 XP Leaderboard
              </button>
            </div>
          </div>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>
            {viewMode === "all"
              ? "Live records fetched from PostgreSQL via GET /api/v1/users"
              : "Top ranked users by earned XP from watch time and chat interactions"}
          </p>
        </div>

        <div style={{ display: "flex", gap: "0.75rem", alignItems: "center" }}>
          <input
            className="input-field"
            placeholder="Search by username or name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: "240px", fontSize: "0.85rem" }}
          />
          <button
            onClick={() => (viewMode === "all" ? fetchUsers() : fetchLeaderboard())}
            disabled={loading}
            className="btn btn-secondary btn-sm"
          >
            {loading ? "Refreshing..." : "🔄 Refresh"}
          </button>
        </div>
      </div>

      {error && (
        <div
          style={{
            padding: "0.75rem 1rem",
            background: "color-mix(in srgb, var(--system-red) 10%, transparent)",
            border: "1px solid color-mix(in srgb, var(--system-red) 30%, transparent)",
            borderRadius: "var(--radius-md)",
            color: "#f87171",
            fontSize: "0.85rem",
          }}
        >
          {error}
        </div>
      )}

      {/* Grid of Users / Leaderboard */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
          gap: "1rem",
        }}
      >
        {listToRender.map((u: any, idx: number) => {
          const rank = u.rank || idx + 1;
          const isTop3 = viewMode === "leaderboard" && rank <= 3;
          const rankBadge =
            rank === 1 ? "🥇 1st" : rank === 2 ? "🥈 2nd" : rank === 3 ? "🥉 3rd" : `#${rank}`;

          return (
            <div
              key={u.id || u.userId || idx}
              className="card"
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.75rem",
                padding: "1.25rem",
                cursor: "pointer",
                border: isTop3 ? "1px solid color-mix(in srgb, var(--system-orange) 50%, transparent)" : "1px solid var(--border-subtle)",
                background: isTop3 ? "linear-gradient(135deg, color-mix(in srgb, var(--system-red) 6%, transparent) 0%, color-mix(in srgb, var(--system-orange) 4%, transparent) 100%)" : "var(--bg-card)",
              }}
              onClick={() => handleInspectUser(u.username)}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                {viewMode === "leaderboard" && (
                  <div
                    style={{
                      fontSize: "0.8rem",
                      fontWeight: 900,
                      color: rank === 1 ? "#fbbf24" : rank === 2 ? "#e2e8f0" : rank === 3 ? "#fb923c" : "var(--text-muted)",
                      minWidth: "32px",
                      textAlign: "center",
                    }}
                  >
                    {rankBadge}
                  </div>
                )}

                <div
                  style={{
                    width: "42px",
                    height: "42px",
                    borderRadius: "50%",
                    background: "linear-gradient(135deg, #e07a5f 0%, #4338ca 100%)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "1.1rem",
                    fontWeight: 700,
                    color: "#fff",
                    flexShrink: 0,
                  }}
                >
                  {u.username?.charAt(0).toUpperCase()}
                </div>
                <div style={{ overflow: "hidden", flex: 1 }}>
                  <h4 style={{ fontSize: "0.95rem", fontWeight: 700, whiteSpace: "nowrap", textOverflow: "ellipsis" }}>
                    {u.displayName || u.username}
                  </h4>
                  <p style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>@{u.username}</p>
                </div>

                {u.role && (
                  <span className="badge badge-peach" style={{ marginLeft: "auto", fontSize: "0.65rem" }}>
                    {u.role}
                  </span>
                )}
              </div>

              {/* Level & XP row */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "rgba(0,0,0,0.2)", padding: "0.35rem 0.6rem", borderRadius: "var(--radius-sm)" }}>
                <span
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: 800,
                    padding: "0.1rem 0.45rem",
                    borderRadius: "var(--radius-pill)",
                    background: "color-mix(in srgb, var(--system-orange) 20%, transparent)",
                    border: "1px solid color-mix(in srgb, var(--system-orange) 40%, transparent)",
                    color: "#fb923c",
                  }}
                >
                  Level {u.level ?? 1}
                </span>
                <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--label)" }}>
                  {(u.xp ?? 0).toLocaleString()} <span style={{ fontSize: "0.65rem", color: "var(--text-muted)" }}>XP</span>
                </span>
              </div>

              {u.bio && (
                <p
                  style={{
                    fontSize: "0.8rem",
                    color: "var(--text-muted)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    display: "-webkit-box",
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: "vertical",
                  }}
                >
                  {u.bio}
                </p>
              )}

              <div
                style={{
                  marginTop: "auto",
                  paddingTop: "0.5rem",
                  borderTop: "1px solid var(--border-subtle)",
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "0.7rem",
                  color: "var(--text-muted)",
                }}
              >
                <span>{u.title ? `Title: ${u.title}` : `ID: ${(u.id || u.userId)?.substring(0, 8)}...`}</span>
                <span style={{ color: "var(--accent-peach)", fontWeight: 600 }}>Inspect Profile →</span>
              </div>
            </div>
          );
        })}
      </div>

      {listToRender.length === 0 && !loading && (
        <div
          className="card"
          style={{ textAlign: "center", padding: "3rem 1rem", color: "var(--text-muted)" }}
        >
          <p>No users found matching your search or database has no users yet.</p>
          <p style={{ fontSize: "0.8rem", marginTop: "0.5rem" }}>
            Create one in the <strong>Auth & Profile</strong> tab!
          </p>
        </div>
      )}

      {/* User Detail Modal */}
      {selectedUser && (
        <div
          style={{
            WebkitBackdropFilter: "blur(8px)",
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.45)",
            backdropFilter: "blur(8px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 100,
            padding: "1rem",
          }}
          onClick={() => setSelectedUser(null)}
        >
          <div
            className="card"
            style={{
              width: "100%",
              maxWidth: "520px",
              background: "var(--bg-card)",
              border: "1px solid var(--border-hover)",
              boxShadow: "0 20px 40px rgba(0,0,0,0.5)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "1rem" }}>
              <h3 style={{ fontSize: "1.1rem", fontWeight: 700 }}>User Profile Details</h3>
              <button
                onClick={() => setSelectedUser(null)}
                className="btn btn-secondary btn-sm"
                style={{ padding: "0.2rem 0.5rem" }}
              >
                ✕
              </button>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "1rem", background: "var(--bg-subtle)", padding: "0.85rem", borderRadius: "var(--radius-sm)", marginBottom: "1rem", border: "1px solid var(--border-subtle)" }}>
              <div style={{
                width: 44, height: 44, borderRadius: "50%",
                background: "linear-gradient(135deg, #e50914 0%, #ea580c 100%)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontWeight: 800, fontSize: "1.2rem", color: "#fff"
              }}>
                {selectedUser.username?.charAt(0).toUpperCase()}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                  <span style={{ fontWeight: 800, fontSize: "1rem", color: "var(--label)" }}>{selectedUser.displayName || selectedUser.username}</span>
                  <span style={{
                    fontSize: "0.68rem", fontWeight: 800, padding: "0.1rem 0.45rem",
                    borderRadius: "var(--radius-pill)", background: "color-mix(in srgb, var(--system-orange) 25%, transparent)",
                    border: "1px solid color-mix(in srgb, var(--system-orange) 50%, transparent)", color: "#fb923c"
                  }}>
                    Level {selectedUser.level ?? 1}
                  </span>
                </div>
                <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)", marginTop: "0.2rem" }}>
                  @{selectedUser.username} • {(selectedUser.xp ?? 0).toLocaleString()} XP
                </div>
              </div>
            </div>

            <pre
              style={{
                background: "var(--bg-input)",
                padding: "1rem",
                borderRadius: "var(--radius-md)",
                fontSize: "0.8rem",
                color: "#4ade80",
                maxHeight: "360px",
                overflowY: "auto",
              }}
            >
              {JSON.stringify(selectedUser, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
