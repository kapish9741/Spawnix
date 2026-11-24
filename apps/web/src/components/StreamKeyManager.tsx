"use client";

import React, { useState, useEffect } from "react";
import { maskStreamKey } from "../lib/streamKey";
import { api } from "../lib/api";

export interface StreamConfigData {
  serverUrl: string;
  streamKey: string;
  keyLast4: string;
  hlsUrl?: string;
  embedUrl?: string;
  webrtcUrl?: string;
  createdAt?: string;
}

interface StreamKeyManagerProps {
  token: string | null;
  user: any | null;
  onConfigChange?: (config: StreamConfigData | null) => void;
}

export function StreamKeyManager({ token, user, onConfigChange }: StreamKeyManagerProps) {
  const [config, setConfig] = useState<StreamConfigData | null>(null);
  const [loading, setLoading] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [copiedField, setCopiedField] = useState<"url" | "key" | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [confirmRegen, setConfirmRegen] = useState(false);

  useEffect(() => {
    if (!token) {
      setConfig(null);
      onConfigChange?.(null);
      return;
    }

    const fetchConfig = async () => {
      setLoading(true);
      setErrorMsg(null);
      const res = await api.stream.getConfig(token);
      setLoading(false);
      if (res.success && res.data) {
        setConfig(res.data);
        onConfigChange?.(res.data);
      } else {
        setErrorMsg(res.error || "Failed to load stream credentials");
      }
    };

    fetchConfig();
  }, [token, onConfigChange]);

  const handleCopy = (text: string, field: "url" | "key") => {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleRegenerate = async () => {
    if (!token) return;
    setRegenerating(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setConfirmRegen(false);

    const res = await api.stream.regenerateKey(token);
    setRegenerating(false);

    if (res.success && res.data) {
      setConfig(res.data);
      onConfigChange?.(res.data);
      setSuccessMsg("Stream key regenerated successfully! Previous key is now revoked.");
      setShowKey(true);
    } else {
      setErrorMsg(res.error || "Failed to regenerate stream key");
    }
  };

  if (!token) {
    return (
      <div className="card" style={{ background: "var(--bg-card)" }}>
        <h3 style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--label)", marginBottom: "0.5rem" }}>
          OBS RTMP Broadcast Ingest
        </h3>
        <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>
          Please sign in or use <strong>⚡ Quick Test User</strong> on the Auth tab to retrieve your private RTMP server URL
          and stream key.
        </p>
      </div>
    );
  }

  const maskedKey = config?.streamKey ? maskStreamKey(config.streamKey) : loading ? "Loading…" : "Unavailable";

  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "1rem" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.25rem" }}>
            <h3 style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--label)" }}>
              OBS RTMP Ingest Credentials
            </h3>
            <span className="badge badge-peach">Live Ingest</span>
          </div>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.85rem" }}>
            Enter these credentials into OBS Studio to broadcast directly into SpawniX.
          </p>
        </div>

        <button
          onClick={() => setConfirmRegen(true)}
          disabled={loading || regenerating}
          className="btn btn-secondary btn-sm"
          style={{ borderColor: "rgba(224, 122, 95, 0.4)", color: "var(--accent-peach)" }}
        >
          {regenerating ? "Regenerating..." : "🔄 Regenerate Stream Key"}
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
          }}
        >
          {successMsg}
        </div>
      )}

      {/* Confirmation Modal for Key Regeneration */}
      {confirmRegen && (
        <div
          style={{
            background: "color-mix(in srgb, var(--system-orange) 8%, transparent)",
            border: "1px solid color-mix(in srgb, var(--system-orange) 30%, transparent)",
            borderRadius: "var(--radius-md)",
            padding: "1rem",
            display: "flex",
            flexDirection: "column",
            gap: "0.75rem",
          }}
        >
          <div style={{ color: "#fbbf24", fontWeight: 600, fontSize: "0.9rem" }}>
            ⚠️ Are you sure you want to regenerate your stream key?
          </div>
          <p style={{ color: "var(--text-secondary)", fontSize: "0.8rem", lineHeight: "1.4" }}>
            This will <strong>immediately revoke your current key</strong>. Any active OBS broadcast using the old key will
            be terminated immediately, and you must paste the new key into OBS.
          </p>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button onClick={handleRegenerate} className="btn btn-primary btn-sm">
              Yes, Revoke Old Key & Regenerate
            </button>
            <button onClick={() => setConfirmRegen(false)} className="btn btn-secondary btn-sm">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Credentials Inputs Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1rem" }}>
        {/* RTMP Server URL */}
        <div>
          <label style={{ display: "block", fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "none", fontWeight: 700, marginBottom: "0.35rem" }}>
            RTMP Server URL
          </label>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <input
              readOnly
              className="input-field"
              value={config?.serverUrl || (loading ? "Loading…" : "Unavailable")}
              style={{ fontFamily: "var(--font-mono)", fontSize: "0.85rem" }}
            />
            <button
              onClick={() => config?.serverUrl && handleCopy(config.serverUrl, "url")}
              className="btn btn-secondary btn-sm"
              style={{ minWidth: "80px" }}
            >
              {copiedField === "url" ? "✓ Copied" : "Copy"}
            </button>
          </div>
          <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "0.25rem", display: "block" }}>
            Paste into OBS → Settings → Stream → Server
          </span>
        </div>

        {/* Stream Key */}
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.35rem" }}>
            <label style={{ fontSize: "0.75rem", color: "var(--text-muted)", textTransform: "none", fontWeight: 700 }}>
              Stream Key {config?.keyLast4 && `(...${config.keyLast4})`}
            </label>
            <button
              onClick={() => setShowKey(!showKey)}
              style={{
                background: "none",
                border: "none",
                color: "var(--accent-peach)",
                cursor: "pointer",
                fontSize: "0.75rem",
                fontWeight: 600,
              }}
            >
              {showKey ? "Hide Key" : "Show Key"}
            </button>
          </div>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <input
              readOnly
              className="input-field"
              value={showKey && config?.streamKey ? config.streamKey : maskedKey}
              style={{ fontFamily: "var(--font-mono)", fontSize: "0.85rem" }}
            />
            <button
              onClick={() => config?.streamKey && handleCopy(config.streamKey, "key")}
              className="btn btn-primary btn-sm"
              style={{ minWidth: "80px" }}
            >
              {copiedField === "key" ? "✓ Copied" : "Copy"}
            </button>
          </div>
          <span style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "0.25rem", display: "block" }}>
            Paste into OBS → Settings → Stream → Stream Key
          </span>
        </div>
      </div>

      {/* Quick Setup Instructions Callout */}
      <div
        style={{
          background: "var(--bg-subtle)",
          border: "1px solid var(--border-subtle)",
          borderRadius: "var(--radius-md)",
          padding: "1rem",
        }}
      >
        <h4 style={{ fontSize: "0.85rem", fontWeight: 700, color: "var(--label)", marginBottom: "0.5rem" }}>
          📺 Quick OBS Setup Steps:
        </h4>
        <ol style={{ fontSize: "0.8rem", color: "var(--text-secondary)", paddingLeft: "1.25rem", lineHeight: "1.6" }}>
          <li>Open <strong>OBS Studio</strong> → click <strong>Settings</strong> → select <strong>Stream</strong>.</li>
          <li>Set <strong>Service</strong> to <code>Custom...</code></li>
          <li>Copy and paste the <strong>RTMP Server URL</strong> above into <strong>Server</strong>.</li>
          <li>Copy and paste your private <strong>Stream Key</strong> above into <strong>Stream Key</strong>.</li>
          <li>Click <strong>Apply</strong>, then press <strong>Start Streaming</strong> in OBS!</li>
        </ol>
      </div>
    </div>
  );
}
