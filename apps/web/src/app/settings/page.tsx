"use client";

import React, { useState, useEffect } from "react";
import { Navbar } from "../../components/Navbar";
import { StreamKeyManager } from "../../components/StreamKeyManager";
import { AuthTester } from "../../components/AuthTester";
import { Settings, Shield, Key, Sliders, Bell } from "lucide-react";
import { api, LOCAL_STORAGE_TOKEN, LOCAL_STORAGE_USER } from "../../lib/api";

export default function SettingsPage() {
  const [user, setUser] = useState<any | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<"stream-key" | "profile" | "preferences">("stream-key");

  useEffect(() => {
    try {
      const savedToken = localStorage.getItem(LOCAL_STORAGE_TOKEN);
      const savedUser = localStorage.getItem(LOCAL_STORAGE_USER);
      if (savedToken) setToken(savedToken);
      if (savedUser) setUser(JSON.parse(savedUser));
    } catch {}
  }, []);

  return (
    <div style={{ minHeight: "100vh", background: "transparent", color: "var(--label)", display: "flex", flexDirection: "column" }}>
      <Navbar user={user} />

      <main style={{ position: "relative", zIndex: 10, maxWidth: "1200px", margin: "0 auto", padding: "2rem 1.25rem", width: "100%" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "1.5rem" }}>
          <Settings size={22} color="var(--tint)" />
          <h1 style={{ fontSize: "1.5rem", fontWeight: 800, margin: 0, letterSpacing: "-0.02em" }}>
            Account & Stream Settings
          </h1>
        </div>

        {/* Tab Navigation */}
        <div style={{ display: "flex", gap: "8px", borderBottom: "1px solid color-mix(in srgb, var(--tint) 15%, transparent)", paddingBottom: "12px", marginBottom: "1.5rem" }}>
          <button
            onClick={() => setActiveSection("stream-key")}
            className="btn"
            style={{
              background: activeSection === "stream-key" ? "color-mix(in srgb, var(--tint) 18%, transparent)" : "transparent",
              color: activeSection === "stream-key" ? "var(--tint-text)" : "var(--label-secondary)",
              borderColor: activeSection === "stream-key" ? "color-mix(in srgb, var(--tint) 45%, transparent)" : "transparent",
              fontSize: "0.82rem",
            }}
          >
            <Key size={14} />
            <span>Stream Key & Ingest</span>
          </button>

          <button
            onClick={() => setActiveSection("profile")}
            className="btn"
            style={{
              background: activeSection === "profile" ? "color-mix(in srgb, var(--tint) 18%, transparent)" : "transparent",
              color: activeSection === "profile" ? "var(--tint-text)" : "var(--label-secondary)",
              borderColor: activeSection === "profile" ? "color-mix(in srgb, var(--tint) 45%, transparent)" : "transparent",
              fontSize: "0.82rem",
            }}
          >
            <Shield size={14} />
            <span>Profile & Security</span>
          </button>
        </div>

        {/* Section Contents */}
        {activeSection === "stream-key" && (
          <div style={{ maxWidth: "800px" }}>
            <StreamKeyManager token={token} user={user} />
          </div>
        )}

        {activeSection === "profile" && (
          <AuthTester
            user={user}
            token={token}
            onLoginSuccess={(u, t) => {
              setUser(u);
              setToken(t);
            }}
            onLogout={() => {
              setUser(null);
              setToken(null);
            }}
          />
        )}
      </main>
    </div>
  );
}
