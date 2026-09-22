import React from "react";
import { APP_NAME } from "@repo/common";

interface HeaderProps {
  title?: string;
  subtitle?: string;
}

export function SharedHeader({ title = APP_NAME, subtitle }: HeaderProps) {
  return (
    <header style={{
      padding: "1.5rem 2rem",
      background: "linear-gradient(135deg, #1e1e2f 0%, #0f0c20 100%)",
      color: "#ffffff",
      borderRadius: "12px",
      boxShadow: "0 8px 32px rgba(0,0,0,0.3)",
      border: "1px solid rgba(255, 255, 255, 0.1)",
      marginBottom: "1.5rem",
      fontFamily: "system-ui, -apple-system, sans-serif"
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
        <div style={{
          width: "12px",
          height: "12px",
          borderRadius: "50%",
          backgroundColor: "#6366f1",
          boxShadow: "0 0 12px #6366f1"
        }} />
        <h1 style={{ margin: 0, fontSize: "1.5rem", fontWeight: 700, letterSpacing: "-0.025em" }}>
          {title}
        </h1>
      </div>
      {subtitle && (
        <p style={{ margin: "0.5rem 0 0 1.5rem", color: "#94a3b8", fontSize: "0.875rem" }}>
          {subtitle}
        </p>
      )}
    </header>
  );
}
