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
  activeTab,
  isLive,
  onSelectTab,
  onRefreshHealth,
}: NavbarProps) {
  const tabs = [
    { id: "dashboard", label: "🎬 Stream Studio" },
    { id: "live",      label: "📺 Watch Stream"   },
    { id: "history",   label: "📜 Watch History"  },
    { id: "auth",      label: "👤 Profile"        },
    { id: "users",     label: "👥 Directory"      },
    { id: "overview",  label: "⚙️ Health"         },
    { id: "console",   label: "📡 Logs"           },
  ];

  const getWsBadgeInfo = () => {
    if (wsStatus === "CONNECTED")  return { dot: "online",  label: "WS", color: "var(--status-online)" };
    if (wsStatus === "CONNECTING") return { dot: "loading", label: "WS", color: "var(--status-warning)" };
    if (wsStatus === "ERROR")      return { dot: "offline", label: "WS", color: "var(--status-live)" };
    if (!user && wsServerOnline)   return { dot: "online",  label: "WS", color: "#38bdf8" };
    return { dot: "offline", label: "WS", color: "var(--text-muted)" };
  };

  const wsBadge = getWsBadgeInfo();

  return (
    <header style={{
      background: "rgba(8,8,9,0.92)",
      backdropFilter: "blur(16px)",
      borderBottom: "1px solid var(--border-subtle)",
      position: "sticky",
      top: 0,
      zIndex: 50,
      padding: "0.75rem 1.5rem",
    }}>
      <div style={{
        maxWidth: "1380px",
        margin: "0 auto",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "1rem",
      }}>
        {/* ── Brand ── */}
        <div
          onClick={() => onSelectTab("dashboard")}
          style={{ display: "flex", alignItems: "center", gap: "0.6rem", cursor: "pointer", flexShrink: 0 }}
        >
          <div style={{
            width: 30, height: 30, borderRadius: 8,
            background: "linear-gradient(135deg, var(--accent-red) 0%, #8B0000 100%)",
            display: "flex", alignItems: "center", justifyContent: "center",
            boxShadow: isLive ? "0 0 16px rgba(231,76,60,0.6)" : "0 0 10px rgba(192,57,43,0.3)",
            transition: "box-shadow 0.4s ease",
          }}>
            <span style={{ fontWeight: 900, fontSize: "14px", color: "#fff" }}>S</span>
          </div>
          <span style={{ fontWeight: 800, fontSize: "1.1rem", letterSpacing: "-0.03em", color: "#fff" }}>
            SPAWNIX
          </span>
          {isLive && (
            <span className="badge badge-live" style={{ fontSize: "0.65rem", padding: "0.12rem 0.5rem" }}>
              LIVE
            </span>
          )}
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
