"use client";

import React from "react";
import { Cpu, Activity, Layers, CheckCircle2, AlertTriangle, XCircle } from "lucide-react";

interface VariantStatus {
  rendition: string;
  status: "ACTIVE" | "UNAVAILABLE" | "ERROR";
}

interface VideoProcessingProps {
  isLive?: boolean;
  resolution?: string;
  bitrate?: string;
  fps?: number;
  transcodingStatus?: string;
  availableQualities?: string[];
}

export function VideoProcessing({
  isLive = false,
  resolution = "1080p",
  bitrate = "6.2 Mbps",
  fps = 60,
  transcodingStatus = "READY",
  availableQualities = ["1080p", "720p", "480p", "360p"],
}: VideoProcessingProps) {
  const isTranscodingActive =
    isLive && (transcodingStatus === "READY" || transcodingStatus === "RUNNING" || transcodingStatus === "ONLINE");

  const standardRenditions = ["1080p", "720p", "480p", "360p"];

  const variants: VariantStatus[] = standardRenditions.map((q) => {
    if (!isLive) {
      return { rendition: q, status: "UNAVAILABLE" };
    }
    if (transcodingStatus === "ERROR" || transcodingStatus === "FAILED") {
      return { rendition: q, status: "ERROR" };
    }
    const isAvail = availableQualities.length === 0 || availableQualities.includes(q);
    return {
      rendition: q,
      status: isAvail ? "ACTIVE" : "UNAVAILABLE",
    };
  });

  const getStatusBadge = (status: VariantStatus["status"]) => {
    switch (status) {
      case "ACTIVE":
        return (
          <span style={{ color: "#4ade80", display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "0.68rem", fontWeight: 700 }}>
            <span style={{ width: 5, height: 5, borderRadius: "50%", background: "var(--system-green)" }} />
            Active
          </span>
        );
      case "UNAVAILABLE":
        return (
          <span style={{ color: "var(--label-tertiary)", display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "0.68rem" }}>
            <span style={{ width: 5, height: 5, borderRadius: "50%", background: "var(--label-quaternary)" }} />
            Unavailable
          </span>
        );
      case "ERROR":
        return (
          <span style={{ color: "var(--system-red)", display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "0.68rem", fontWeight: 700 }}>
            <span style={{ width: 5, height: 5, borderRadius: "50%", background: "var(--system-red)" }} />
            Error
          </span>
        );
    }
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
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <Cpu size={14} color="var(--accent-purple-bright, var(--tint-text))" />
          <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--label)", letterSpacing: "0.04em" }}>
            VIDEO PROCESSING & ABR
          </span>
        </div>
        <span
          style={{
            fontSize: "0.68rem",
            fontWeight: 700,
            color: isLive ? "#4ade80" : "var(--label-tertiary)",
            display: "flex",
            alignItems: "center",
            gap: "4px",
          }}
        >
          <span
            style={{
              width: 5,
              height: 5,
              borderRadius: "50%",
              background: isLive ? "var(--system-green)" : "#52525b",
            }}
          />
          {isLive ? "LIVE" : "STANDBY"}
        </span>
      </div>

      {/* Real-time Video Stream Telemetry */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, 1fr)",
          gap: "6px",
          fontSize: "0.72rem",
        }}
      >
        <div style={{ background: "rgba(var(--fg-rgb), 0.02)", border: "1px solid rgba(var(--fg-rgb), 0.05)", padding: "0.35rem 0.5rem", borderRadius: "var(--radius-xs)" }}>
          <div style={{ color: "var(--label-tertiary)", fontSize: "0.65rem" }}>Input Source</div>
          <div style={{ fontWeight: 700, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
            {resolution}{fps ? `@${fps}` : ""}
          </div>
        </div>

        <div style={{ background: "rgba(var(--fg-rgb), 0.02)", border: "1px solid rgba(var(--fg-rgb), 0.05)", padding: "0.35rem 0.5rem", borderRadius: "var(--radius-xs)" }}>
          <div style={{ color: "var(--label-tertiary)", fontSize: "0.65rem" }}>Ingest Bitrate</div>
          <div style={{ fontWeight: 700, color: "var(--label)", fontFamily: "var(--font-mono)" }}>
            {bitrate}
          </div>
        </div>

        <div style={{ background: "rgba(var(--fg-rgb), 0.02)", border: "1px solid rgba(var(--fg-rgb), 0.05)", padding: "0.35rem 0.5rem", borderRadius: "var(--radius-xs)" }}>
          <div style={{ color: "var(--label-tertiary)", fontSize: "0.65rem" }}>ABR Ladder</div>
          <div style={{ fontWeight: 700, color: isLive ? "#4ade80" : "var(--label-tertiary)", display: "flex", alignItems: "center", gap: "3px" }}>
            <span>● {isLive ? "Active" : "Standby"}</span>
          </div>
        </div>

        <div style={{ background: "rgba(var(--fg-rgb), 0.02)", border: "1px solid rgba(var(--fg-rgb), 0.05)", padding: "0.35rem 0.5rem", borderRadius: "var(--radius-xs)" }}>
          <div style={{ color: "var(--label-tertiary)", fontSize: "0.65rem" }}>Transcoding Engine</div>
          <div style={{ fontWeight: 700, color: isTranscodingActive ? "#4ade80" : "var(--label-tertiary)", display: "flex", alignItems: "center", gap: "3px" }}>
            <span>● {isTranscodingActive ? "Active" : "Ready"}</span>
          </div>
        </div>
      </div>

      {/* Variants Status Monitor */}
      <div style={{ marginTop: "2px" }}>
        <div style={{ fontSize: "0.66rem", color: "var(--label-tertiary)", marginBottom: "4px", fontWeight: 600 }}>
          Live ABR Variants
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "4px" }}>
          {variants.map((v) => (
            <div
              key={v.rendition}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "0.3rem 0.55rem",
                borderRadius: "var(--radius-xs)",
                background: "rgba(var(--fg-rgb), 0.02)",
                border: "1px solid rgba(var(--fg-rgb), 0.05)",
              }}
            >
              <span style={{ fontSize: "0.72rem", fontFamily: "var(--font-mono)", fontWeight: 700, color: "var(--label)" }}>
                {v.rendition}
              </span>
              {getStatusBadge(v.status)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
