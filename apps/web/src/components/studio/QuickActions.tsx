"use client";

import React, { useState } from "react";
import { maskStreamKey, type StreamConfigStatus } from "../../lib/streamKey";
import {
  Scissors,
  Disc,
  Key,
  Settings,
  Copy,
  Check,
  Eye,
  EyeOff,
} from "lucide-react";

interface QuickActionsProps {
  onOpenObsSetup: () => void;
  onOpenStreamPage?: () => void;
  /** Real key from /stream/config; null while loading or if it failed. Never a placeholder. */
  streamKey: string | null;
  keyStatus: StreamConfigStatus;
}

export function QuickActions({
  onOpenObsSetup,
  onOpenStreamPage,
  streamKey,
  keyStatus,
}: QuickActionsProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [clipSaved, setClipSaved] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [revealed, setRevealed] = useState(false);

  const maskedKey = streamKey
    ? revealed
      ? streamKey
      : maskStreamKey(streamKey)
    : keyStatus === "loading"
      ? "Loading your stream key…"
      : "Stream key unavailable. Open OBS Setup to retry.";

  const handleCreateClip = () => {
    setClipSaved(true);
    setTimeout(() => setClipSaved(false), 2000);
  };

  const handleCopyKey = () => {
    if (!streamKey) return;
    navigator.clipboard.writeText(streamKey);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 2000);
  };

  return (
    <div
      style={{
        background: "var(--surface)",
        border: "0.5px solid var(--separator-soft)",
        borderRadius: "var(--radius-sm)",
        padding: "0.85rem",
        display: "flex",
        flexDirection: "column",
        gap: "0.65rem",
        height: "100%",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--label)", letterSpacing: "0.04em" }}>
          QUICK ACTIONS
        </span>
      </div>

      {/* Grid of Broadcast Action Buttons */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
        {/* Toggle Recording */}
        <button
          onClick={() => setIsRecording((v) => !v)}
          className="btn btn-secondary btn-sm"
          style={{
            justifyContent: "flex-start",
            padding: "0.45rem 0.6rem",
            fontSize: "0.72rem",
            background: isRecording ? "color-mix(in srgb, var(--tint) 20%, transparent)" : undefined,
            borderColor: isRecording ? "var(--tint)" : undefined,
            color: isRecording ? "var(--tint-text)" : undefined,
          }}
        >
          <Disc size={13} color={isRecording ? "var(--tint)" : "var(--label-secondary)"} />
          <span>{isRecording ? "Recording..." : "Record"}</span>
        </button>

        {/* Create 30s Clip */}
        <button
          onClick={handleCreateClip}
          className="btn btn-secondary btn-sm"
          style={{
            justifyContent: "flex-start",
            padding: "0.45rem 0.6rem",
            fontSize: "0.72rem",
          }}
        >
          <Scissors size={13} color="var(--label-secondary)" />
          <span>{clipSaved ? "Clipped!" : "Clip 30s"}</span>
        </button>

        {/* OBS Setup Modal */}
        <button
          onClick={onOpenObsSetup}
          className="btn btn-secondary btn-sm"
          style={{
            justifyContent: "flex-start",
            padding: "0.45rem 0.6rem",
            fontSize: "0.72rem",
          }}
        >
          <Settings size={13} color="var(--label-secondary)" />
          <span>OBS Setup</span>
        </button>

        {/* Watch Stream */}
        {onOpenStreamPage && (
          <button
            onClick={onOpenStreamPage}
            className="btn btn-secondary btn-sm"
            style={{
              justifyContent: "flex-start",
              padding: "0.45rem 0.6rem",
              fontSize: "0.72rem",
            }}
          >
            <Eye size={13} color="var(--label-secondary)" />
            <span>Open Stream</span>
          </button>
        )}
      </div>

      {/* Masked Stream Key Row with Reveal and Copy */}
      <div
        style={{
          marginTop: "auto",
          background: "rgba(var(--fg-rgb), 0.02)",
          border: "1px solid rgba(var(--fg-rgb), 0.05)",
          borderRadius: "var(--radius-xs)",
          padding: "0.45rem 0.6rem",
          display: "flex",
          flexDirection: "column",
          gap: "4px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: "0.66rem", color: "var(--label-tertiary)", display: "flex", alignItems: "center", gap: "4px" }}>
            <Key size={11} /> Stream Key
          </span>
          <div style={{ display: "flex", gap: "4px" }}>
            <button
              onClick={() => setRevealed(!revealed)}
              disabled={!streamKey}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--label-secondary)",
                cursor: "pointer",
                padding: "2px",
                display: "flex",
                alignItems: "center",
              }}
              title={revealed ? "Hide Key" : "Reveal Key"}
            >
              {revealed ? <EyeOff size={12} /> : <Eye size={12} />}
            </button>
            <button
              onClick={handleCopyKey}
              disabled={!streamKey}
              style={{
                background: "transparent",
                border: "none",
                color: copiedKey ? "var(--system-green)" : "var(--label-secondary)",
                cursor: "pointer",
                padding: "2px",
                display: "flex",
                alignItems: "center",
              }}
              title="Copy Stream Key"
            >
              {copiedKey ? <Check size={12} /> : <Copy size={12} />}
            </button>
          </div>
        </div>

        <div
          style={{
            fontSize: "0.68rem",
            fontFamily: "var(--font-mono)",
            color: revealed ? "var(--label)" : "var(--label-tertiary)",
            wordBreak: "break-all",
          }}
        >
          {maskedKey}
        </div>
      </div>
    </div>
  );
}
