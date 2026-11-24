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

        {/* ── Tab Navigation ── */}
        <nav style={{
          display: "flex",
          alignItems: "center",
          gap: "0.2rem",
          background: "var(--bg-input)",
          padding: "0.25rem",
          borderRadius: "var(--radius-md)",
          border: "1px solid var(--border-subtle)",
          overflow: "auto",
        }}>
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const isDashboard = tab.id === "dashboard";
            return (
              <button
                key={tab.id}
                id={`nav-tab-${tab.id}`}
                onClick={() => onSelectTab(tab.id)}
                style={{
                  padding: "0.42rem 0.85rem",
                  fontSize: "0.8rem",
                  fontWeight: isActive ? 700 : 500,
                  color: isActive ? "#ffffff" : "var(--text-secondary)",
                  background: isActive
                    ? isDashboard
                      ? "linear-gradient(135deg, var(--accent-red) 0%, #8B0000 100%)"
                      : "var(--bg-card-hover)"
                    : "transparent",
                  border: "none",
                  borderRadius: "var(--radius-sm)",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                  whiteSpace: "nowrap",
                  fontFamily: "var(--font-sans)",
                  boxShadow: isActive && isDashboard ? "0 2px 10px rgba(192,57,43,0.35)" : "none",
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* ── Status Indicators + User ── */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexShrink: 0 }}>
          {/* API Status */}
          <div
            onClick={onRefreshHealth}
            title="Click to refresh"
            style={{
              display: "flex", alignItems: "center", gap: "0.35rem",
              background: "var(--bg-subtle)", border: "1px solid var(--border-subtle)",
              padding: "0.3rem 0.7rem", borderRadius: "9999px",
              fontSize: "0.72rem", cursor: "pointer",
            }}
          >
            <span className={`status-dot ${apiStatus === "HEALTHY" ? "online" : apiStatus === "OFFLINE" ? "offline" : "loading"}`} />
            <span style={{
              color: apiStatus === "HEALTHY" ? "var(--status-online)"
                   : apiStatus === "OFFLINE"  ? "var(--status-live)"
                   : "var(--status-warning)",
              fontWeight: 700,
            }}>
              {apiStatus === "HEALTHY" ? "API OK" : apiStatus === "OFFLINE" ? "API DOWN" : "..."}
            </span>
          </div>

          {/* WS Status */}
          <div style={{
            display: "flex", alignItems: "center", gap: "0.35rem",
            background: "var(--bg-subtle)", border: "1px solid var(--border-subtle)",
            padding: "0.3rem 0.7rem", borderRadius: "9999px",
            fontSize: "0.72rem",
          }}>
            <span className={`status-dot ${wsBadge.dot}`} />
            <span style={{ color: wsBadge.color, fontWeight: 700 }}>{wsBadge.label}</span>
          </div>

          {/* User avatar */}
          <div
            onClick={() => onSelectTab(user ? "dashboard" : "auth")}
            style={{
              display: "flex", alignItems: "center", gap: "0.5rem",
              background: "var(--bg-subtle)", border: "1px solid var(--border-subtle)",
              padding: "0.3rem 0.7rem 0.3rem 0.45rem",
              borderRadius: "var(--radius-md)", cursor: "pointer",
              transition: "border-color 0.15s ease",
            }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLDivElement).style.borderColor = "var(--accent-red-border)"; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLDivElement).style.borderColor = "var(--border-subtle)"; }}
          >
            <div style={{
              width: 22, height: 22, borderRadius: "50%",
              background: user
                ? "linear-gradient(135deg, var(--accent-red) 0%, #8B0000 100%)"
                : "#374151",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: "0.72rem", fontWeight: 700, color: "#fff",
              flexShrink: 0,
              boxShadow: user ? "0 0 6px rgba(192,57,43,0.4)" : "none",
            }}>
              {user ? (user.username?.charAt(0) || "?").toUpperCase() : "?"}
            </div>
            <span style={{ fontSize: "0.8rem", fontWeight: 600 }}>
              {user ? (user.displayName || user.username) : "Sign In"}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
