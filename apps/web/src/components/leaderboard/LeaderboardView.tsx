"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { api } from "../../lib/api";
import type { LeaderboardEntryDto } from "@repo/common";

interface LeaderboardViewProps {
  realtimeTop3?: LeaderboardEntryDto[];
}

export function LeaderboardView({ realtimeTop3 }: LeaderboardViewProps) {
  const [top3, setTop3] = useState<LeaderboardEntryDto[]>([]);
  const [users, setUsers] = useState<LeaderboardEntryDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [totalUsers, setTotalUsers] = useState<number>(0);
  const [lastUpdated, setLastUpdated] = useState<string>("");

  const observerTarget = useRef<HTMLDivElement>(null);

  // Sync real-time top3 from WebSocket
  useEffect(() => {
    if (realtimeTop3 && realtimeTop3.length > 0) {
      setTop3(realtimeTop3);
      setLastUpdated(new Date().toLocaleTimeString());
    }
  }, [realtimeTop3]);

  // Initial load
  const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.leaderboard.getPaginated(undefined, 20);
      if (res.success && res.data) {
        setUsers(res.data.users || []);
        if (!realtimeTop3 || realtimeTop3.length === 0) {
          setTop3(res.data.top3 || []);
        }
        setNextCursor(res.data.nextCursor || null);
        setHasMore(Boolean(res.data.hasMore));
        setTotalUsers(res.data.totalUsers || res.data.users?.length || 0);
        setLastUpdated(new Date().toLocaleTimeString());
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [realtimeTop3]);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  // Load more with cursor
  const loadMore = useCallback(async () => {
    if (!nextCursor || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const res = await api.leaderboard.getPaginated(nextCursor, 20);
      if (res.success && res.data) {
        setUsers((prev) => {
          const existingIds = new Set(prev.map((u) => u.userId));
          const newItems = (res.data.users || []).filter((u: any) => !existingIds.has(u.userId));
          return [...prev, ...newItems];
        });
        setNextCursor(res.data.nextCursor || null);
        setHasMore(Boolean(res.data.hasMore));
      }
    } catch {
      // ignore
    } finally {
      setLoadingMore(false);
    }
  }, [nextCursor, loadingMore, hasMore]);

  // Infinite scroll intersection observer
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasMore && !loadingMore && !loading) {
          loadMore();
        }
      },
      { threshold: 0.1 }
    );

    const current = observerTarget.current;
    if (current) observer.observe(current);

    return () => {
      if (current) observer.unobserve(current);
    };
  }, [hasMore, loadingMore, loading, loadMore]);

  const first = top3[0];
  const second = top3[1];
  const third = top3[2];

  return (
    <div style={{ maxWidth: "1100px", margin: "0 auto", padding: "1.5rem 1rem", color: "#f8fafc" }}>
      {/* Title & Live indicator */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: "2rem", flexWrap: "wrap", gap: "1rem" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
            <span style={{ fontSize: "1.8rem" }}>🏆</span>
            <h1 style={{ fontSize: "1.8rem", fontWeight: 800, margin: 0, letterSpacing: "-0.02em", color: "var(--label)" }}>
              Global XP Leaderboard
            </h1>
          </div>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", margin: "0.35rem 0 0 0" }}>
            Top community creators and viewers ranked by total watch time & chat XP.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
          <div style={{
            display: "flex",
            alignItems: "center",
            gap: "0.4rem",
            background: "color-mix(in srgb, var(--system-green) 12%, transparent)",
            border: "1px solid color-mix(in srgb, var(--system-green) 30%, transparent)",
            padding: "0.35rem 0.8rem",
            borderRadius: "var(--radius-pill)",
            fontSize: "0.75rem",
            color: "#4ade80",
            fontWeight: 700,
          }}>
            <span style={{
              width: "7px",
              height: "7px",
              borderRadius: "50%",
              background: "var(--system-green)",
              boxShadow: "none",
              display: "inline-block",
            }} />
            LIVE WEBSOCKET SYNC
          </div>
          {lastUpdated && (
            <span style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
              Updated {lastUpdated}
            </span>
          )}
        </div>
      </div>

      {/* ── Top 3 Podium Section ── */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "1fr 1.15fr 1fr",
        gap: "1.2rem",
        alignItems: "flex-end",
        marginBottom: "3rem",
      }}>
        {/* 🥈 2nd Place Silver */}
        <div style={{
          background: "#121418",
          border: "1px solid rgba(148, 163, 184, 0.25)",
          borderRadius: "var(--radius-md)",
          padding: "1.5rem 1rem",
          textAlign: "center",
          boxShadow: "none",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          position: "relative",
        }}>
          <div style={{
            position: "absolute",
            top: "-12px",
            background: "#475569",
            color: "#f8fafc",
            fontWeight: 800,
            fontSize: "0.75rem",
            padding: "2px 12px",
            borderRadius: "var(--radius-md)",
            boxShadow: "none",
          }}>
            🥈 2ND PLACE
          </div>

          <div style={{
            width: "56px",
            height: "56px",
            borderRadius: "50%",
            background: "#334155",
            border: "1px solid rgba(148, 163, 184, 0.3)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "1.3rem",
            fontWeight: 800,
            color: "#fff",
            marginBottom: "0.75rem",
            marginTop: "0.5rem",
            boxShadow: "none",
          }}>
            {second ? (second.displayName || second.username)[0].toUpperCase() : "2"}
          </div>

          <div style={{ fontWeight: 800, fontSize: "1.1rem", color: "var(--label)" }}>
            {second ? (second.displayName || second.username) : "..."}
          </div>
          <div style={{ fontSize: "0.8rem", color: "var(--label-secondary)", marginBottom: "0.5rem" }}>
            @{second ? second.username : "loading"}
          </div>

          <div style={{
            background: "rgba(148, 163, 184, 0.15)",
            border: "1px solid rgba(148, 163, 184, 0.3)",
            color: "var(--label-secondary)",
            fontWeight: 800,
            fontSize: "0.78rem",
            padding: "3px 10px",
            borderRadius: "var(--radius-pill)",
            marginBottom: "0.6rem",
          }}>
            Lv.{second?.level ?? 1} • {second?.title || "Novice"}
          </div>

          <div style={{ fontWeight: 900, fontSize: "1.3rem", color: "var(--label)" }}>
            {second ? second.xp.toLocaleString() : 0} <span style={{ fontSize: "0.8rem", color: "var(--label-secondary)" }}>XP</span>
          </div>
        </div>

        {/* 🥇 1st Place Gold (Center & Taller) */}
        <div style={{
          background: "#181510",
          border: "1px solid color-mix(in srgb, var(--system-orange) 40%, transparent)",
          borderRadius: "var(--radius-lg)",
          padding: "2rem 1.2rem",
          textAlign: "center",
          boxShadow: "none",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          position: "relative",
          transform: "translateY(-8px)",
        }}>
          <div style={{
            position: "absolute",
            top: "-12px",
            background: "#ca8a04",
            color: "#000",
            fontWeight: 800,
            fontSize: "0.8rem",
            padding: "3px 14px",
            borderRadius: "var(--radius-md)",
            boxShadow: "none",
          }}>
            👑 CHAMPION
          </div>

          <div style={{
            width: "68px",
            height: "68px",
            borderRadius: "50%",
            background: "#854d0e",
            border: "2px solid var(--system-yellow)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "1.6rem",
            fontWeight: 800,
            color: "#fef08a",
            marginBottom: "0.85rem",
            marginTop: "0.5rem",
            boxShadow: "none",
          }}>
            {first ? (first.displayName || first.username)[0].toUpperCase() : "1"}
          </div>

          <div style={{ fontWeight: 900, fontSize: "1.3rem", color: "#fef08a" }}>
            {first ? (first.displayName || first.username) : "..."}
          </div>
          <div style={{ fontSize: "0.85rem", color: "#fde047", marginBottom: "0.6rem" }}>
            @{first ? first.username : "loading"}
          </div>

          <div style={{
            background: "color-mix(in srgb, var(--system-orange) 20%, transparent)",
            border: "1px solid color-mix(in srgb, var(--system-orange) 50%, transparent)",
            color: "#fde047",
            fontWeight: 800,
            fontSize: "0.82rem",
            padding: "4px 12px",
            borderRadius: "var(--radius-pill)",
            marginBottom: "0.8rem",
          }}>
            Lv.{first?.level ?? 1} • {first?.title || "Legend"}
          </div>

          <div style={{ fontWeight: 900, fontSize: "1.6rem", color: "var(--label)" }}>
            {first ? first.xp.toLocaleString() : 0} <span style={{ fontSize: "0.9rem", color: "#fde047" }}>XP</span>
          </div>
        </div>

        {/* 🥉 3rd Place Bronze */}
        <div style={{
          background: "#161210",
          border: "1px solid rgba(205, 127, 50, 0.25)",
          borderRadius: "var(--radius-md)",
          padding: "1.5rem 1rem",
          textAlign: "center",
          boxShadow: "none",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          position: "relative",
        }}>
          <div style={{
            position: "absolute",
            top: "-12px",
            background: "#78350f",
            color: "#fed7aa",
            fontWeight: 800,
            fontSize: "0.75rem",
            padding: "2px 12px",
            borderRadius: "var(--radius-md)",
            boxShadow: "none",
          }}>
            🥉 3RD PLACE
          </div>

          <div style={{
            width: "56px",
            height: "56px",
            borderRadius: "50%",
            background: "#451a03",
            border: "1px solid rgba(205, 127, 50, 0.3)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: "1.3rem",
            fontWeight: 800,
            color: "#fed7aa",
            marginBottom: "0.75rem",
            marginTop: "0.5rem",
            boxShadow: "none",
          }}>
            {third ? (third.displayName || third.username)[0].toUpperCase() : "3"}
          </div>

          <div style={{ fontWeight: 800, fontSize: "1.1rem", color: "var(--label)" }}>
            {third ? (third.displayName || third.username) : "..."}
          </div>
          <div style={{ fontSize: "0.8rem", color: "#d97706", marginBottom: "0.5rem" }}>
            @{third ? third.username : "loading"}
          </div>

          <div style={{
            background: "rgba(180, 83, 9, 0.15)",
            border: "1px solid rgba(180, 83, 9, 0.3)",
            color: "#fdba74",
            fontWeight: 800,
            fontSize: "0.78rem",
            padding: "3px 10px",
            borderRadius: "var(--radius-pill)",
            marginBottom: "0.6rem",
          }}>
            Lv.{third?.level ?? 1} • {third?.title || "Regular"}
          </div>

          <div style={{ fontWeight: 900, fontSize: "1.3rem", color: "var(--label)" }}>
            {third ? third.xp.toLocaleString() : 0} <span style={{ fontSize: "0.8rem", color: "#fdba74" }}>XP</span>
          </div>
        </div>
      </div>

      {/* ── Full Paginated Leaderboard List ── */}
      <div style={{
        background: "var(--surface)",
        border: "1px solid rgba(var(--fg-rgb), 0.08)",
        borderRadius: "var(--radius-lg)",
        overflow: "hidden",
        boxShadow: "0 10px 30px rgba(0, 0, 0, 0.4)",
      }}>
        <div style={{
          display: "grid",
          gridTemplateColumns: "70px 1fr 140px 120px",
          padding: "1rem 1.5rem",
          borderBottom: "1px solid rgba(var(--fg-rgb), 0.08)",
          fontWeight: 700,
          fontSize: "0.75rem",
          color: "var(--text-muted)",
          letterSpacing: "0.01em",
          textTransform: "none",
        }}>
          <div>Rank</div>
          <div>User</div>
          <div>Level & Title</div>
          <div style={{ textAlign: "right" }}>XP Points</div>
        </div>

        {loading && users.length === 0 ? (
          <div style={{ padding: "3rem", textAlign: "center", color: "var(--text-muted)" }}>
            Loading SpawniX leaderboard...
          </div>
        ) : users.length === 0 ? (
          <div style={{ padding: "3rem", textAlign: "center", color: "var(--text-muted)" }}>
            No users registered on the leaderboard yet.
          </div>
        ) : (
          <div>
            {users.map((entry, index) => {
              const isTop1 = entry.rank === 1;
              const isTop2 = entry.rank === 2;
              const isTop3 = entry.rank === 3;

              return (
                <div
                  key={entry.userId}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "70px 1fr 140px 120px",
                    alignItems: "center",
                    padding: "0.85rem 1.5rem",
                    borderBottom: index < users.length - 1 ? "1px solid rgba(var(--fg-rgb), 0.04)" : "none",
                    background: isTop1
                      ? "color-mix(in srgb, var(--system-orange) 4%, transparent)"
                      : isTop2
                      ? "rgba(148, 163, 184, 0.03)"
                      : isTop3
                      ? "rgba(205, 127, 50, 0.03)"
                      : index % 2 === 0
                      ? "rgba(var(--fg-rgb), 0.01)"
                      : "transparent",
                    transition: "background 0.15s ease",
                  }}
                  onMouseEnter={(e) => {
                    (e.currentTarget as HTMLDivElement).style.background = "rgba(var(--fg-rgb), 0.05)";
                  }}
                  onMouseLeave={(e) => {
                    (e.currentTarget as HTMLDivElement).style.background = isTop1
                      ? "color-mix(in srgb, var(--system-orange) 4%, transparent)"
                      : isTop2
                      ? "rgba(148, 163, 184, 0.03)"
                      : isTop3
                      ? "rgba(205, 127, 50, 0.03)"
                      : index % 2 === 0
                      ? "rgba(var(--fg-rgb), 0.01)"
                      : "transparent";
                  }}
                >
                  {/* Rank */}
                  <div style={{ display: "flex", alignItems: "center" }}>
                    {isTop1 ? (
                      <span style={{ fontSize: "1.2rem" }}>🥇</span>
                    ) : isTop2 ? (
                      <span style={{ fontSize: "1.2rem" }}>🥈</span>
                    ) : isTop3 ? (
                      <span style={{ fontSize: "1.2rem" }}>🥉</span>
                    ) : (
                      <span style={{ fontWeight: 800, fontSize: "0.95rem", color: "var(--text-secondary)" }}>
                        #{entry.rank}
                      </span>
                    )}
                  </div>

                  {/* User Profile */}
                  <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                    <div style={{
                      width: 36,
                      height: 36,
                      borderRadius: "50%",
                      background: isTop1
                        ? "linear-gradient(135deg, #d97706, #fbbf24)"
                        : isTop2
                        ? "linear-gradient(135deg, #64748b, #94a3b8)"
                        : isTop3
                        ? "linear-gradient(135deg, #78350f, #b45309)"
                        : "linear-gradient(135deg, var(--accent-red) 0%, #8B0000 100%)",
                      color: isTop1 ? "#000" : "#fff",
                      fontWeight: 800,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "0.85rem",
                    }}>
                      {(entry.displayName || entry.username)[0].toUpperCase()}
                    </div>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "#f8fafc" }}>
                        {entry.displayName || entry.username}
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>
                        @{entry.username}
                      </div>
                    </div>
                  </div>

                  {/* Level & Title */}
                  <div>
                    <div style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.3rem",
                      background: "color-mix(in srgb, var(--system-orange) 15%, transparent)",
                      border: "1px solid color-mix(in srgb, var(--system-orange) 35%, transparent)",
                      color: "#fb923c",
                      padding: "2px 8px",
                      borderRadius: "var(--radius-sm)",
                      fontSize: "0.75rem",
                      fontWeight: 800,
                    }}>
                      Lv.{entry.level}
                    </div>
                    <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: "2px" }}>
                      {entry.title}
                    </div>
                  </div>

                  {/* XP Points */}
                  <div style={{ textAlign: "right" }}>
                    <span style={{ fontWeight: 800, fontSize: "1rem", color: "var(--label)" }}>
                      {entry.xp.toLocaleString()}
                    </span>
                    <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginLeft: "4px" }}>
                      XP
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Infinite scroll target & Load More */}
        <div ref={observerTarget} style={{ padding: "1.5rem", textAlign: "center" }}>
          {loadingMore && (
            <div style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>
              Loading more players...
            </div>
          )}
          {!hasMore && users.length > 0 && (
            <div style={{ color: "var(--text-muted)", fontSize: "0.8rem" }}>
              ✓ You've reached the end of the leaderboard ({totalUsers} total players)
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
