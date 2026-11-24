"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  Video,
  User,
  Compass,
  Trophy,
  Users,
  Settings,
  LogOut,
  Radio,
  ExternalLink,
  ChevronDown,
} from "lucide-react";
import { WsStatus } from "../lib/useWebSocket";
import { api } from "../lib/api";
import { NotificationsMenu } from "./NotificationsMenu";
import { ThemeToggle } from "./ThemeToggle";

interface NavbarProps {
  apiStatus?: "CHECKING" | "HEALTHY" | "OFFLINE";
  wsStatus?: WsStatus;
  wsServerOnline?: boolean;
  user: any | null;
  isLive?: boolean;
  activeContext?: string;
  onRefreshHealth?: () => void;
  onSignOut?: () => void;
  onOpenAuth?: () => void;
}

export function Navbar({
  apiStatus = "HEALTHY",
  wsStatus = "CONNECTED",
  wsServerOnline = true,
  user,
  isLive = false,
  activeContext,
  onRefreshHealth,
  onSignOut,
  onOpenAuth,
}: NavbarProps) {
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  // Close menus on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/browse?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  return (
    <header className="lg-glass"
      style={{
        position: "sticky",
        top: "10px",
        zIndex: 100,
        height: "56px",
        margin: "10px 12px 0",
        borderRadius: "var(--radius-xl)",
        display: "flex",
        alignItems: "center",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "1800px",
          margin: "0 auto",
          padding: "0 1.25rem",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1.5rem",
        }}
      >
        {/* ── LEFT: SpawniX Logo ── */}
        <div style={{ display: "flex", alignItems: "center", gap: "1rem", flexShrink: 0 }}>
          <Link
            href="/"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.65rem",
              textDecoration: "none",
              color: "inherit",
            }}
          >
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 7,
                background: "var(--tint)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                boxShadow: "none",
              }}
            >
              <Radio size={17} color="#ffffff" strokeWidth={2.5} />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
              <span
                style={{
                  fontWeight: 800,
                  fontSize: "1.15rem",
                  letterSpacing: "-0.03em",
                  color: "var(--label)",
                }}
              >
                SPAWNIX
              </span>
              {activeContext && (
                <span
                  style={{
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    color: "var(--accent-purple-bright)",
                    background: "color-mix(in srgb, var(--tint) 16%, transparent)",
                    padding: "0.15rem 0.45rem",
                    borderRadius: "var(--radius-xs)",
                    border: "1px solid color-mix(in srgb, var(--tint) 30%, transparent)",
                    textTransform: "none",
                    letterSpacing: "0.04em",
                  }}
                >
                  {activeContext}
                </span>
              )}
            </div>
          </Link>
        </div>

        {/* ── CENTER: Global Search Bar ── */}
        <div style={{ flex: 1, maxWidth: "560px", minWidth: "220px" }}>
          <form onSubmit={handleSearchSubmit} style={{ position: "relative", width: "100%" }}>
            <Search
              size={16}
              style={{
                position: "absolute",
                left: "12px",
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--label-tertiary)",
                pointerEvents: "none",
              }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search streams, creators, games, categories..."
              style={{
                width: "100%",
                height: "36px",
                background: "rgba(22, 22, 24, 0.75)",
                border: "1px solid rgba(var(--fg-rgb), 0.08)",
                borderRadius: "20px",
                padding: "0 40px 0 36px",
                fontSize: "0.82rem",
                color: "var(--label)",
                outline: "none",
                transition: "all 0.2s ease",
              }}
              onFocus={(e) => {
                e.target.style.borderColor = "rgba(var(--fg-rgb), 0.25)";
                e.target.style.boxShadow = "none";
                e.target.style.background = "#141416";
              }}
              onBlur={(e) => {
                e.target.style.borderColor = "rgba(var(--fg-rgb), 0.08)";
                e.target.style.boxShadow = "none";
                e.target.style.background = "rgba(22, 22, 24, 0.75)";
              }}
            />
            <div
              style={{
                position: "absolute",
                right: "12px",
                top: "50%",
                transform: "translateY(-50%)",
                background: "rgba(var(--fg-rgb), 0.08)",
                borderRadius: "var(--radius-xs)",
                padding: "1px 5px",
                fontSize: "0.68rem",
                color: "var(--label-tertiary)",
                pointerEvents: "none",
                fontWeight: 600,
              }}
            >
              /
            </div>
          </form>
        </div>

        {/* ── RIGHT: Actions, Notifications, Profile ── */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexShrink: 0 }}>
          {/* Creator Studio CTA */}
          <Link
            href="/studio"
            className="btn btn-primary"
            style={{
              padding: "0.4rem 0.85rem",
              fontSize: "0.78rem",
              fontWeight: 700,
              gap: "0.4rem",
              borderRadius: "var(--radius-sm)",
              letterSpacing: "0.02em",
            }}
          >
            <Video size={14} />
            <span>Studio</span>
            {isLive && <span className="live-dot" style={{ width: 6, height: 6 }} />}
          </Link>

          <ThemeToggle />
          {user && <NotificationsMenu />}

          {/* User Profile Menu */}
          <div style={{ position: "relative" }} ref={profileMenuRef}>
            {user ? (
              <button
                onClick={() => setProfileMenuOpen((v) => !v)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  background: "rgba(var(--fg-rgb), 0.05)",
                  border: "1px solid rgba(var(--fg-rgb), 0.08)",
                  borderRadius: "20px",
                  padding: "3px 8px 3px 4px",
                  cursor: "pointer",
                  color: "var(--label)",
                  transition: "all 0.15s ease",
                }}
              >
                <div
                  style={{
                    width: 28,
                    height: 28,
                    borderRadius: "50%",
                    background: "var(--bg-tertiary)",
                    border: "1px solid rgba(var(--fg-rgb), 0.12)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    color: "var(--label)",
                    boxShadow: "none",
                  }}
                >
                  {(user.displayName || user.username || "U").charAt(0).toUpperCase()}
                </div>
                <div style={{ display: "flex", flexDirection: "column", textAlign: "left" }}>
                  <span style={{ fontSize: "0.78rem", fontWeight: 600, lineHeight: 1.1 }}>
                    {user.displayName || user.username}
                  </span>
                  <span style={{ fontSize: "0.68rem", color: "#fb923c", fontWeight: 700 }}>
                    Lv.{user.level ?? 1}
                  </span>
                </div>
                <ChevronDown size={14} color="var(--label-tertiary)" />
              </button>
            ) : (
              <button
                onClick={() => {
                  if (onOpenAuth) onOpenAuth();
                  else router.push("/profile/me");
                }}
                className="btn btn-secondary btn-sm"
                style={{
                  borderRadius: "20px",
                  padding: "0.35rem 0.9rem",
                  fontSize: "0.78rem",
                  fontWeight: 600,
                }}
              >
                <User size={14} />
                <span>Sign In</span>
              </button>
            )}

            {/* Profile Dropdown */}
            {profileMenuOpen && user && (
              <div className="lg-glass"
                style={{
                  position: "absolute",
                  top: "calc(100% + 10px)",
                  right: 0,
                  width: "230px",
                  borderRadius: "var(--radius-md)",
                  padding: "0.4rem",
                  zIndex: 150,
                  display: "flex",
                  flexDirection: "column",
                  gap: "2px",
                }}
              >
                <div
                  style={{
                    padding: "0.6rem 0.8rem",
                    borderBottom: "1px solid rgba(var(--fg-rgb), 0.06)",
                    marginBottom: "4px",
                  }}
                >
                  <div style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--label)" }}>
                    {user.displayName || user.username}
                  </div>
                  <div style={{ fontSize: "0.72rem", color: "var(--label-secondary)" }}>@{user.username}</div>
                  <div
                    style={{
                      marginTop: "6px",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      background: "rgba(251, 146, 60, 0.12)",
                      border: "1px solid rgba(251, 146, 60, 0.3)",
                      borderRadius: "var(--radius-md)",
                      padding: "2px 8px",
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      color: "#fb923c",
                    }}
                  >
                    ⚡ {user.xp ?? 0} XP • Level {user.level ?? 1}
                  </div>
                </div>

                <Link
                  href={`/profile/${user.username}`}
                  onClick={() => setProfileMenuOpen(false)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "0.45rem 0.8rem",
                    fontSize: "0.8rem",
                    color: "var(--label)",
                    textDecoration: "none",
                    borderRadius: "var(--radius-sm)",
                    transition: "background 0.15s ease",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(var(--fg-rgb), 0.06)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  <User size={15} color="var(--label-secondary)" />
                  <span>My Profile</span>
                </Link>

                <Link
                  href="/studio"
                  onClick={() => setProfileMenuOpen(false)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "0.45rem 0.8rem",
                    fontSize: "0.8rem",
                    color: "var(--accent-purple-bright)",
                    fontWeight: 600,
                    textDecoration: "none",
                    borderRadius: "var(--radius-sm)",
                    transition: "background 0.15s ease",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "color-mix(in srgb, var(--tint) 14%, transparent)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  <Video size={15} color="var(--accent-purple-bright)" />
                  <span>Creator Studio</span>
                </Link>

                <Link
                  href="/browse"
                  onClick={() => setProfileMenuOpen(false)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "0.45rem 0.8rem",
                    fontSize: "0.8rem",
                    color: "var(--label)",
                    textDecoration: "none",
                    borderRadius: "var(--radius-sm)",
                    transition: "background 0.15s ease",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(var(--fg-rgb), 0.06)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  <Compass size={15} color="var(--label-secondary)" />
                  <span>Browse Streams</span>
                </Link>

                <Link
                  href="/leaderboard"
                  onClick={() => setProfileMenuOpen(false)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "0.45rem 0.8rem",
                    fontSize: "0.8rem",
                    color: "var(--label)",
                    textDecoration: "none",
                    borderRadius: "var(--radius-sm)",
                    transition: "background 0.15s ease",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(var(--fg-rgb), 0.06)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  <Trophy size={15} color="var(--label-secondary)" />
                  <span>Leaderboard</span>
                </Link>

                <Link
                  href="/settings"
                  onClick={() => setProfileMenuOpen(false)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "0.45rem 0.8rem",
                    fontSize: "0.8rem",
                    color: "var(--label)",
                    textDecoration: "none",
                    borderRadius: "var(--radius-sm)",
                    transition: "background 0.15s ease",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(var(--fg-rgb), 0.06)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  <Settings size={15} color="var(--label-secondary)" />
                  <span>Settings</span>
                </Link>

                <div style={{ height: "1px", background: "rgba(var(--fg-rgb), 0.06)", margin: "4px 0" }} />

                <button
                  onClick={async () => {
                    setProfileMenuOpen(false);
                    // Always end the real session; pages may additionally reset their own state.
                    await api.auth.logout();
                    if (onSignOut) onSignOut();
                    // Pages without a handler hold the user in state; reload so they re-read the (now empty) session.
                    else window.location.reload();
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    padding: "0.45rem 0.8rem",
                    fontSize: "0.8rem",
                    color: "#f87171",
                    background: "transparent",
                    border: "none",
                    textAlign: "left",
                    cursor: "pointer",
                    borderRadius: "var(--radius-sm)",
                    width: "100%",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "color-mix(in srgb, var(--system-red) 10%, transparent)")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                >
                  <LogOut size={15} color="#f87171" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
