"use client";

import React from "react";
import { Bell, Heart, Star, Zap, DollarSign, Award, Users, Radio } from "lucide-react";

export interface StudioAlert {
  id: string;
  type: "follow" | "sub" | "superchat" | "cheer" | "prediction" | "party" | "system";
  title: string;
  subtitle?: string;
  timeAgo: string;
  amount?: string;
}

interface AlertPanelProps {
  alerts: StudioAlert[];
}

export function AlertPanel({ alerts }: AlertPanelProps) {
  const getAlertIcon = (type: StudioAlert["type"]) => {
    switch (type) {
      case "follow":
        return <Heart size={13} color="var(--tint)" />;
      case "sub":
        return <Star size={13} color="#eab308" />;
      case "superchat":
        return <DollarSign size={13} color="var(--accent-purple-bright)" />;
      case "cheer":
        return <Zap size={13} color="#f97316" />;
      case "prediction":
        return <Award size={13} color="var(--tint)" />;
      case "party":
        return <Users size={13} color="var(--tint-text)" />;
      default:
        return <Radio size={13} color="var(--tint)" />;
    }
  };

  return (
    <div
      style={{
        background: "var(--surface)",
        border: "0.5px solid var(--separator-soft)",
        borderRadius: "var(--radius-sm)",
        padding: "0.75rem",
        display: "flex",
        flexDirection: "column",
        gap: "0.6rem",
        height: "100%",
        minHeight: "180px",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          <Bell size={13} color="var(--accent-purple-bright)" />
          <span style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--label)", letterSpacing: "0.04em" }}>
            STREAM ACTIVITY ALERTS
          </span>
        </div>
        <span style={{ fontSize: "0.68rem", color: "var(--label-tertiary)" }}>Real-time</span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "4px", overflowY: "auto", flex: 1 }}>
        {alerts.length === 0 ? (
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "0.72rem",
              color: "var(--label-tertiary)",
            }}
          >
            No new activity yet
          </div>
        ) : (
          alerts.slice(0, 15).map((alert) => (
            <div
              key={alert.id}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "0.35rem 0.55rem",
                borderRadius: "var(--radius-xs)",
                background: "color-mix(in srgb, var(--tint) 5%, transparent)",
                border: "1px solid var(--border-subtle)",
                fontSize: "0.74rem",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <div
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: "var(--radius-xs)",
                    background: "rgba(var(--fg-rgb), 0.05)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {getAlertIcon(alert.type)}
                </div>
                <div>
                  <span style={{ fontWeight: 600, color: "var(--label)" }}>{alert.title}</span>
                  {alert.subtitle && (
                    <span style={{ color: "var(--label-tertiary)", marginLeft: "4px" }}>{alert.subtitle}</span>
                  )}
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                {alert.amount && (
                  <span
                    style={{
                      fontWeight: 700,
                      color: "var(--tint-text)",
                      fontSize: "0.7rem",
                      background: "color-mix(in srgb, var(--tint) 16%, transparent)",
                      border: "1px solid color-mix(in srgb, var(--tint) 30%, transparent)",
                      padding: "1px 5px",
                      borderRadius: "var(--radius-xs)",
                    }}
                  >
                    {alert.amount}
                  </span>
                )}
                <span style={{ color: "var(--label-quaternary)", fontSize: "0.68rem" }}>{alert.timeAgo}</span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
