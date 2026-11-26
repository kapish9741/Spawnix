"use client";

import React, { useState } from "react";
import { Copy, Check, Eye, EyeOff, X, HelpCircle, Terminal } from "lucide-react";
import type { StreamConfigStatus } from "../../lib/streamKey";

interface OBSSetupProps {
  /** Real values from /stream/config; null while loading or on error. Never placeholders. */
  serverUrl: string | null;
  streamKey: string | null;
  status: StreamConfigStatus;
  onRetry?: () => void;
  onClose: () => void;
}

export function OBSSetup({ serverUrl, streamKey, status, onRetry, onClose }: OBSSetupProps) {
  const pending = status === "loading" ? "Loading…" : "Unavailable";
  const [showKey, setShowKey] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  const copyUrl = () => {
    if (!serverUrl) return;
    navigator.clipboard.writeText(serverUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const copyKey = () => {
    if (!streamKey) return;
    navigator.clipboard.writeText(streamKey);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  return (
    <div
      style={{
        WebkitBackdropFilter: "blur(8px)",
        position: "fixed",
        inset: 0,
        zIndex: 200,
        background: "rgba(0, 0, 0, 0.45)",
        backdropFilter: "blur(8px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1rem",
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: "520px",
          background: "var(--bg-secondary)",
          border: "1px solid rgba(var(--fg-rgb), 0.12)",
          borderRadius: "var(--radius-md)",
          boxShadow: "0 24px 48px rgba(0,0,0,0.8)",
          padding: "1.5rem",
          display: "flex",
          flexDirection: "column",
          gap: "1.2rem",
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <Terminal size={18} color="var(--tint)" />
            <h3 style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--label)", margin: 0 }}>
              OBS Studio Configuration
            </h3>
          </div>
          <button onClick={onClose} className="btn-icon" style={{ width: 28, height: 28 }}>
            <X size={15} />
          </button>
        </div>

        {/* RTMP Server URL */}
        <div>
          <label style={{ fontSize: "0.72rem", color: "var(--label-secondary)", fontWeight: 600, display: "block", marginBottom: "4px" }}>
            RTMP SERVER URL
          </label>
          <div style={{ display: "flex", gap: "6px" }}>
            <input
              type="text"
              readOnly
              value={serverUrl ?? pending}
              className="input"
              style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem" }}
            />
            <button onClick={copyUrl} disabled={!serverUrl} aria-label="Copy server URL" className="btn btn-secondary btn-sm" style={{ padding: "0 0.75rem" }}>
              {copiedUrl ? <Check size={14} color="var(--system-green)" /> : <Copy size={14} />}
            </button>
          </div>
        </div>

        {/* Stream Key */}
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
            <label style={{ fontSize: "0.72rem", color: "var(--label-secondary)", fontWeight: 600 }}>
              STREAM KEY
            </label>
            <span style={{ fontSize: "0.68rem", color: "var(--system-red)" }}>Never share publicly</span>
          </div>
          <div style={{ display: "flex", gap: "6px" }}>
            <input
              type={showKey || !streamKey ? "text" : "password"}
              readOnly
              value={streamKey ?? pending}
              className="input"
              style={{ fontFamily: "var(--font-mono)", fontSize: "0.75rem" }}
            />
            <button
              onClick={() => setShowKey((v) => !v)}
              disabled={!streamKey}
              className="btn btn-secondary btn-sm"
              title={showKey ? "Hide key" : "Reveal key"}
              style={{ padding: "0 0.65rem" }}
            >
              {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
            </button>
            <button onClick={copyKey} disabled={!streamKey} aria-label="Copy stream key" className="btn btn-secondary btn-sm" style={{ padding: "0 0.75rem" }}>
              {copiedKey ? <Check size={14} color="var(--system-green)" /> : <Copy size={14} />}
            </button>
          </div>
        </div>

        {status === "error" && (
          <div role="alert" style={{ fontSize: "0.75rem", color: "#fbbf24", display: "flex", gap: 8, alignItems: "center" }}>
            Couldn't load your stream key.
            {onRetry && (
              <button onClick={onRetry} className="btn btn-secondary btn-sm">
                Retry
              </button>
            )}
          </div>
        )}

        {/* Concise OBS Quick Guide */}
        <div
          style={{
            background: "rgba(var(--fg-rgb), 0.03)",
            border: "1px solid rgba(var(--fg-rgb), 0.06)",
            borderRadius: "var(--radius-sm)",
            padding: "0.85rem",
            fontSize: "0.76rem",
            color: "var(--label-secondary)",
            display: "flex",
            flexDirection: "column",
            gap: "0.4rem",
            lineHeight: 1.5,
          }}
        >
          <div style={{ fontWeight: 700, color: "var(--label)", display: "flex", alignItems: "center", gap: "5px" }}>
            <HelpCircle size={14} color="var(--accent-purple-bright)" />
            <span>How to setup OBS in 3 steps:</span>
          </div>
          <div>1. Open OBS Studio $\rightarrow$ <strong>Settings</strong> $\rightarrow$ <strong>Stream</strong>.</div>
          <div>2. Select Service: <strong>Custom...</strong></div>
          <div>3. Paste Server and Stream Key above, then click <strong>Apply</strong> and <strong>Start Streaming</strong>.</div>
        </div>

        <button onClick={onClose} className="btn btn-primary" style={{ width: "100%", height: "36px" }}>
          Done
        </button>
      </div>
    </div>
  );
}
