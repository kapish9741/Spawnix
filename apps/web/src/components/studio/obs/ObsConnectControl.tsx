"use client";

import React, { useState } from "react";
import { Link2, Link2Off } from "lucide-react";
import { useObsBridge } from "./ObsBridgeProvider";

const STATE_LABEL: Record<string, string> = {
  DISCONNECTED: "OBS not linked",
  CONNECTING: "Linking OBS…",
  CONNECTED: "OBS linked",
  AUTH_FAILED: "OBS password rejected",
  ERROR: "OBS unreachable",
};

/** Compact control to link the local OBS (Tools → WebSocket Server Settings). */
export function ObsConnectControl({ purpose }: { purpose: string }) {
  const { state, error, url, connect, disconnect } = useObsBridge();
  const [open, setOpen] = useState(false);
  const [draftUrl, setDraftUrl] = useState(url);
  const [password, setPassword] = useState("");

  const connected = state === "CONNECTED";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span role="status" style={{ fontSize: "0.7rem", color: connected ? "#4ade80" : "var(--label-secondary)" }}>
          {STATE_LABEL[state]}
        </span>
        {connected ? (
          <button type="button" className="studio-mini-btn" onClick={disconnect}>
            <Link2Off size={12} aria-hidden /> Unlink
          </button>
        ) : (
          <button
            type="button"
            className="studio-mini-btn"
            aria-expanded={open}
            onClick={() => {
              setDraftUrl(url);
              setOpen((o) => !o);
            }}
          >
            <Link2 size={12} aria-hidden /> Link OBS
          </button>
        )}
      </div>

      {open && !connected && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            connect(draftUrl.trim(), password);
            setPassword("");
          }}
          style={{ display: "flex", flexDirection: "column", gap: 6 }}
        >
          <p style={{ fontSize: "0.68rem", color: "var(--label-secondary)", margin: 0 }}>
            {purpose} In OBS open Tools → WebSocket Server Settings, enable the server, then enter its address and password.
            The password stays in this tab.
          </p>
          <label className="studio-field-label" htmlFor="obs-url">OBS WebSocket address</label>
          <input id="obs-url" className="studio-input" value={draftUrl} onChange={(e) => setDraftUrl(e.target.value)} />
          <label className="studio-field-label" htmlFor="obs-password">Password</label>
          <input
            id="obs-password"
            className="studio-input"
            type="password"
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button type="submit" className="studio-mini-btn" disabled={state === "CONNECTING"}>
            {state === "CONNECTING" ? "Linking…" : "Link"}
          </button>
        </form>
      )}
      {error && !connected && (
        <p role="alert" style={{ fontSize: "0.68rem", color: "#fbbf24", margin: 0 }}>
          {error}
        </p>
      )}
    </div>
  );
}
