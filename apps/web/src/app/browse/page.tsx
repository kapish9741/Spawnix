"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { Navbar } from "../../components/Navbar";
import { Compass, Users, Radio, Play, Flame } from "lucide-react";
import { api, LOCAL_STORAGE_TOKEN, LOCAL_STORAGE_USER } from "../../lib/api";

const CATEGORIES = [
  { id: "ALL", name: "All Channels", viewers: "48.2K" },
  { id: "BGMI", name: "BGMI", viewers: "22.4K" },
  { id: "VALORANT", name: "Valorant", viewers: "14.1K" },
  { id: "JUST_CHATTING", name: "Just Chatting", viewers: "6.8K" },
  { id: "MINECRAFT", name: "Minecraft", viewers: "3.2K" },
  { id: "ESPORTS", name: "Esports Tournaments", viewers: "18.5K" },
];

export default function BrowsePage() {
  const [user, setUser] = useState<any | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState("ALL");
  const [publicStatus, setPublicStatus] = useState<any | null>(null);

  useEffect(() => {
    try {
      const savedToken = localStorage.getItem(LOCAL_STORAGE_TOKEN);
      const savedUser = localStorage.getItem(LOCAL_STORAGE_USER);
      if (savedToken) setToken(savedToken);
      if (savedUser) setUser(JSON.parse(savedUser));
    } catch {}

    api.stream.getPublicStatus().then((res) => {
      if (res.success && res.data) {
        setPublicStatus(res.data);
      }
    });
  }, []);

  return (
    <div style={{ minHeight: "100vh", background: "transparent", color: "var(--label)", display: "flex", flexDirection: "column" }}>
      <Navbar user={user} />

      <main style={{ position: "relative", zIndex: 10, maxWidth: "1600px", margin: "0 auto", padding: "1.5rem 1.25rem", width: "100%" }}>
        {/* Title */}
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "1.2rem" }}>
          <Compass size={22} color="var(--tint)" />
          <h1 style={{ fontSize: "1.5rem", fontWeight: 800, margin: 0, letterSpacing: "-0.02em" }}>
            Browse Live Streams
          </h1>
        </div>

        {/* Category Pills */}
        <div style={{ display: "flex", gap: "8px", overflowX: "auto", paddingBottom: "8px", marginBottom: "1.5rem" }}>
          {CATEGORIES.map((cat) => {
            const isActive = activeCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                style={{
                  background: isActive ? "color-mix(in srgb, var(--tint) 18%, transparent)" : "rgba(var(--fg-rgb), 0.04)",
                  border: `1px solid ${isActive ? "color-mix(in srgb, var(--tint) 45%, transparent)" : "rgba(var(--fg-rgb), 0.08)"}`,
                  color: isActive ? "var(--tint-text)" : "var(--label-secondary)",
                  padding: "0.45rem 1rem",
                  borderRadius: "20px",
                  fontSize: "0.8rem",
                  fontWeight: isActive ? 700 : 500,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                  transition: "all 0.15s ease",
                }}
              >
                <span>{cat.name}</span>
                <span style={{ fontSize: "0.7rem", color: "var(--label-tertiary)", marginLeft: "6px" }}>{cat.viewers}</span>
              </button>
            );
          })}
        </div>

        {/* Live Broadcast Streams Grid */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))",
            gap: "1.25rem",
          }}
        >
          {/* Active Broadcast Card */}
          {publicStatus && (
            <Link
              href={publicStatus.creator?.username ? `/${publicStatus.creator.username}` : "/studio"}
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
              {/* Thumbnail Container */}
              <div
                style={{
                  position: "relative",
                  width: "100%",
                  aspectRatio: "16 / 9",
                  background: "var(--bg-secondary)",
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
                    background: "var(--tint)",
                    padding: "2px 7px",
                    borderRadius: "var(--radius-xs)",
                    fontSize: "0.68rem",
                    fontWeight: 800,
                    color: "#fff",
                    letterSpacing: "0.04em",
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
                  <span>{(publicStatus.viewerCount || 0).toLocaleString()}</span>
                </div>
                <Radio size={36} color="var(--label-tertiary)" />
              </div>

              {/* Channel Meta */}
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
                  {(publicStatus.creator?.displayName || publicStatus.creator?.username || "C").charAt(0)}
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
                    {publicStatus.streamTitle || "Live Gameplay Broadcast"}
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--label-secondary)", marginTop: "2px" }}>
                    {publicStatus.creator?.displayName || publicStatus.creator?.username || "Creator"}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "var(--label-tertiary)", marginTop: "2px" }}>
                    {publicStatus.streamCategory || "BGMI"}
                  </div>
                </div>
              </div>
            </Link>
          )}

          {/* Sample Community Channels */}
          {[
            { id: "comm-1", title: "Conqueror Lobby Solo vs Squad", creator: "ViperGaming", cat: "BGMI", viewers: 4210 },
            { id: "comm-2", title: "Radiant Ranked Clutch Highlights", creator: "AmanPlays", cat: "VALORANT", viewers: 2840 },
            { id: "comm-3", title: "Hardcore Survival 100 Days Ep. 4", creator: "MinecraftMaster", cat: "MINECRAFT", viewers: 1650 },
            { id: "comm-4", title: "Late Night Chill Q&A + Community Games", creator: "Neha_Live", cat: "JUST_CHATTING", viewers: 980 },
          ].map((ch) => (
            <Link
              key={ch.id}
              href={`/stream/${ch.id}`}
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
                  background: "linear-gradient(135deg, #151518 0%, #0d0d10 100%)",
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
                    padding: "2px 7px",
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
                  <span>{ch.viewers.toLocaleString()}</span>
                </div>
                <Flame size={32} color="#3f3f46" />
              </div>

              <div style={{ padding: "0.85rem", display: "flex", gap: "0.75rem" }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: "50%",
                    background: "#27272a",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontWeight: 700,
                    fontSize: "0.85rem",
                    flexShrink: 0,
                  }}
                >
                  {ch.creator.charAt(0)}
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
                    {ch.title}
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--label-secondary)", marginTop: "2px" }}>
                    {ch.creator}
                  </div>
                  <div style={{ fontSize: "0.7rem", color: "var(--label-tertiary)", marginTop: "2px" }}>
                    {ch.cat}
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </main>
    </div>
  );
}
