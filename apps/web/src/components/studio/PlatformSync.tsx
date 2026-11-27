"use client";

import React, { useEffect, useState } from "react";
import { ExternalLink, RefreshCw, Share2 } from "lucide-react";
import {
  DESTINATION_PLATFORM_INFO,
  type DestinationPlatform,
  type DestinationState,
  type DestinationStatusPayload,
  type StreamDestinationDto,
} from "@repo/common";
import { api } from "../../lib/api";
import type { ServerEventEnvelope } from "../../lib/useWebSocket";

const STATE_LABEL: Record<DestinationState, string> = {
  NOT_CONFIGURED: "Not connected",
  DISABLED: "Off",
  READY: "Ready",
  CONNECTING: "Connecting",
  LIVE: "Live",
  RECONNECTING: "Reconnecting",
  FAILED: "Failed",
  STOPPED: "Stopped",
};

const STATE_TONE: Record<DestinationState, string> = {
  NOT_CONFIGURED: "muted",
  DISABLED: "muted",
  READY: "ok",
  CONNECTING: "low",
  LIVE: "live",
  RECONNECTING: "warn",
  FAILED: "error",
  STOPPED: "muted",
};

const MONOGRAM: Record<DestinationPlatform, string> = { YOUTUBE: "YT", TWITCH: "TW", KICK: "K" };

interface PlatformSyncProps {
  token: string | null;
  isLive: boolean;
  initial: StreamDestinationDto[] | null;
  subscribe: (handler: (event: ServerEventEnvelope) => void) => () => void;
}

function formatBytes(n?: number | null): string | null {
  if (!n) return null;
  return n > 1e9 ? `${(n / 1e9).toFixed(2)} GB` : `${(n / 1e6).toFixed(1)} MB`;
}

export function PlatformSync({ token, isLive, initial, subscribe }: PlatformSyncProps) {
  const [dests, setDests] = useState<StreamDestinationDto[] | null>(initial);
  const [editing, setEditing] = useState<DestinationPlatform | null>(null);
  const [busy, setBusy] = useState<DestinationPlatform | null>(null);
  const [errors, setErrors] = useState<Partial<Record<DestinationPlatform, string>>>({});

  useEffect(() => {
    if (initial) setDests(initial);
  }, [initial]);

  // Re-read persisted state when a broadcast starts/ends.
  useEffect(() => {
    if (!token) return;
    void api.studio.getState(token).then((res) => {
      if (res.success && res.data) setDests(res.data.destinations);
    });
  }, [token, isLive]);

  useEffect(() => {
    return subscribe((ev) => {
      if (ev.type !== "studio.destination_status") return;
      const status = ev.payload as DestinationStatusPayload;
      setDests((prev) => prev?.map((d) => (d.id === status.destinationId ? { ...d, status } : d)) ?? prev);
    });
  }, [subscribe]);

  const replace = (dto: StreamDestinationDto) =>
    setDests((prev) => prev?.map((d) => (d.platform === dto.platform ? dto : d)) ?? prev);

  const run = async (platform: DestinationPlatform, fn: () => ReturnType<typeof api.studio.saveDestination>) => {
    setBusy(platform);
    setErrors((e) => ({ ...e, [platform]: undefined }));
    const res = await fn();
    setBusy(null);
    if (res.success && res.data) {
      replace(res.data);
      return true;
    }
    setErrors((e) => ({ ...e, [platform]: res.error || "Request failed" }));
    return false;
  };

  const list = dests ?? [];
  const receiving = (dests ?? []).filter((d) => d.configured && d.enabled).map((d) => DESTINATION_PLATFORM_INFO[d.platform].label);

  return (
    <section aria-label="Platform sync" className="studio-card" style={{ display: "flex", flexDirection: "column", gap: "0.6rem" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h3 className="studio-card-title">
          <Share2 size={14} aria-hidden /> PLATFORM SYNC
        </h3>
      </header>

      <p style={{ fontSize: "0.7rem", color: "var(--label-secondary)", margin: 0 }}>
        {isLive ? "Sending to SpawniX" : "When you go live from OBS, SpawniX also sends to"}
        {receiving.length ? `${isLive ? " and " : ": "}${receiving.join(", ")}.` : isLive ? " only." : ": no other platforms."}
        {" "}One OBS upload, relayed without re-encoding.
      </p>

      {!dests && <p style={{ fontSize: "0.75rem", color: "var(--label-secondary)" }}>Loading destinations…</p>}

      {dests &&
        list.map((d) => {
          const info = DESTINATION_PLATFORM_INFO[d.platform];
          const state = d.status?.state ?? "NOT_CONFIGURED";
          const isEditing = editing === d.platform;
          return (
            <div key={d.platform} className="dest-row">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className="dest-monogram" aria-hidden>
                  {MONOGRAM[d.platform]}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--label)" }}>{info.label}</div>
                  <div className="studio-status" data-tone={STATE_TONE[state]}>
                    <span className="studio-status-dot" aria-hidden />
                    {STATE_LABEL[state]}
                    {state === "LIVE" && d.status.bitrateKbps ? ` · ${(d.status.bitrateKbps / 1000).toFixed(1)} Mbps` : ""}
                    {state === "LIVE" && formatBytes(d.status.bytesSent) ? ` · ${formatBytes(d.status.bytesSent)} sent` : ""}
                    {state === "RECONNECTING" && d.status.attempts ? ` · attempt ${d.status.attempts}` : ""}
                  </div>
                </div>
                {d.configured && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={d.enabled}
                    aria-label={`Send stream to ${info.label}`}
                    className="studio-switch"
                    disabled={busy === d.platform}
                    onClick={() => void run(d.platform, () => api.studio.saveDestination(token, d.platform, { enabled: !d.enabled }))}
                  >
                    <span />
                  </button>
                )}
              </div>

              {d.configured && !isEditing && (
                <div style={{ fontSize: "0.66rem", color: "var(--label-secondary)", display: "flex", flexWrap: "wrap", gap: "2px 10px" }}>
                  <span>Stream key ••••{d.keyLast4}</span>
                  {d.platform === "TWITCH" && <span>Chat: {d.chatChannel ? `#${d.chatChannel}` : "not linked"}</span>}
                  <span>Account sign-in: not available yet (stream key)</span>
                </div>
              )}

              {(state === "FAILED" || state === "RECONNECTING") && d.status.error && (
                <p role="alert" style={{ fontSize: "0.66rem", color: "#fbbf24", margin: 0, wordBreak: "break-word" }}>
                  {d.status.error}
                </p>
              )}
              {errors[d.platform] && (
                <p role="alert" style={{ fontSize: "0.66rem", color: "#fbbf24", margin: 0 }}>
                  {errors[d.platform]}
                </p>
              )}

              {isEditing ? (
                <DestinationForm
                  dest={d}
                  busy={busy === d.platform}
                  onCancel={() => setEditing(null)}
                  onSave={async (data) => {
                    if (await run(d.platform, () => api.studio.saveDestination(token, d.platform, data))) setEditing(null);
                  }}
                  onRemove={
                    d.configured
                      ? async () => {
                          if (await run(d.platform, () => api.studio.deleteDestination(token, d.platform))) setEditing(null);
                        }
                      : undefined
                  }
                />
              ) : (
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" className="studio-mini-btn" onClick={() => setEditing(d.platform)}>
                    {d.configured ? "Edit" : "Set up"}
                  </button>
                  {state === "FAILED" && isLive && (
                    <button
                      type="button"
                      className="studio-mini-btn"
                      disabled={busy === d.platform}
                      onClick={() => void run(d.platform, () => api.studio.retryDestination(token, d.platform))}
                    >
                      <RefreshCw size={11} aria-hidden /> Retry
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
    </section>
  );
}

function DestinationForm({
  dest,
  busy,
  onSave,
  onCancel,
  onRemove,
}: {
  dest: StreamDestinationDto;
  busy: boolean;
  onSave: (data: { ingestUrl?: string; streamKey?: string; chatChannel?: string; enabled?: boolean }) => void;
  onCancel: () => void;
  onRemove?: () => void;
}) {
  const info = DESTINATION_PLATFORM_INFO[dest.platform];
  const [ingestUrl, setIngestUrl] = useState(dest.ingestUrl ?? info.defaultIngestUrl);
  const [streamKey, setStreamKey] = useState("");
  const [chatChannel, setChatChannel] = useState(dest.chatChannel ?? "");
  const id = (f: string) => `dest-${dest.platform}-${f}`;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave({
          ingestUrl: ingestUrl.trim(),
          ...(streamKey.trim() ? { streamKey: streamKey.trim() } : {}),
          ...(dest.platform === "TWITCH" ? { chatChannel: chatChannel.trim() } : {}),
          ...(!dest.configured ? { enabled: true } : {}),
        });
      }}
      style={{ display: "flex", flexDirection: "column", gap: 6 }}
    >
      <label className="studio-field-label" htmlFor={id("url")}>Server URL</label>
      <input id={id("url")} className="studio-input" value={ingestUrl} onChange={(e) => setIngestUrl(e.target.value)} />
      <label className="studio-field-label" htmlFor={id("key")}>
        Stream key {dest.configured && <span style={{ fontWeight: 400 }}>(leave blank to keep ••••{dest.keyLast4})</span>}
      </label>
      <input
        id={id("key")}
        className="studio-input"
        type="password"
        autoComplete="off"
        value={streamKey}
        onChange={(e) => setStreamKey(e.target.value)}
        required={!dest.configured}
      />
      <a href={info.keyHelpUrl} target="_blank" rel="noreferrer" style={{ fontSize: "0.66rem", color: "#c4b5fd", display: "inline-flex", gap: 4, alignItems: "center" }}>
        Find your {info.label} stream key <ExternalLink size={10} aria-hidden />
      </a>
      {dest.platform === "TWITCH" && (
        <>
          <label className="studio-field-label" htmlFor={id("chat")}>Twitch channel name (for unified chat, optional)</label>
          <input
            id={id("chat")}
            className="studio-input"
            value={chatChannel}
            onChange={(e) => setChatChannel(e.target.value)}
            placeholder="yourchannel"
          />
        </>
      )}
      <p style={{ fontSize: "0.64rem", color: "var(--label-secondary)", margin: 0 }}>
        Keys are encrypted on the server and never shown again in full.
      </p>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        <button type="submit" className="studio-mini-btn studio-mini-btn-primary" disabled={busy}>
          {busy ? "Saving…" : "Save"}
        </button>
        <button type="button" className="studio-mini-btn" onClick={onCancel}>
          Cancel
        </button>
        {onRemove && (
          <button type="button" className="studio-mini-btn studio-mini-btn-danger" onClick={onRemove} disabled={busy}>
            Remove
          </button>
        )}
      </div>
    </form>
  );
}
