"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Shield, UserPlus, X, Ban, Clock, RefreshCw } from "lucide-react";
import type { ModerationStateDto } from "@repo/common";
import { CreatorManagementShell } from "../../../components/studio/CreatorManagementShell";
import { api } from "../../../lib/api";

const ACTION_LABELS: Record<string, string> = {
  BAN: "banned",
  TIMEOUT: "timed out",
  UNBAN: "lifted the restriction on",
  DELETE_MESSAGE: "deleted a message from",
  ADD_MODERATOR: "made a moderator:",
  REMOVE_MODERATOR: "removed moderator",
};

function formatRemaining(expiresAt: string | null): string {
  if (!expiresAt) return "Permanent";
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (ms <= 0) return "Expiring";
  const mins = Math.ceil(ms / 60000);
  return mins >= 60 ? `${Math.ceil(mins / 60)}h left` : `${mins}m left`;
}

function Avatar({ name, url }: { name: string; url: string | null }) {
  return (
    <span
      aria-hidden
      style={{
        width: 30,
        height: 30,
        borderRadius: "50%",
        flexShrink: 0,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: "0.75rem",
        fontWeight: 700,
        background: url ? `center / cover no-repeat url(${JSON.stringify(url)})` : "var(--fill)",
      }}
    >
      {url ? null : name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function ModerationContent({ user, token }: { user: any; token: string | null }) {
  const [state, setState] = useState<ModerationStateDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [newMod, setNewMod] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!token || !user?.username) return;
    setLoading(true);
    const res = await api.moderation.getState(user.username, token);
    setLoading(false);
    if (res.success && res.data) {
      setState(res.data);
      setError(null);
    } else {
      setError(res.error || "Couldn't load moderation settings");
    }
  }, [token, user?.username]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<{ success: boolean; error?: string }>) => {
    setBusy(true);
    const res = await fn();
    setBusy(false);
    if (!res.success) setError(res.error || "Something went wrong");
    await load();
  };

  const addModerator = (e: React.FormEvent) => {
    e.preventDefault();
    const username = newMod.trim().replace(/^@/, "");
    if (!username) return;
    void run(async () => {
      const res = await api.moderation.addModerator(username, token);
      if (res.success) setNewMod("");
      return res;
    });
  };

  const section: React.CSSProperties = { padding: "1.25rem", display: "flex", flexDirection: "column", gap: "0.9rem" };
  const row: React.CSSProperties = { display: "flex", alignItems: "center", gap: "0.65rem", minHeight: 40 };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem", maxWidth: 960 }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem" }}>
        <div>
          <h1 style={{ fontSize: "1.5rem", fontWeight: 700, display: "flex", alignItems: "center", gap: 10 }}>
            <Shield size={22} aria-hidden /> Moderation
          </h1>
          <p style={{ color: "var(--label-secondary)", fontSize: "0.88rem", marginTop: 4 }}>
            Choose who can moderate your chat, and review bans, timeouts and deleted messages.
          </p>
        </div>
        <button className="btn btn-secondary btn-sm" onClick={() => void load()} disabled={loading} aria-label="Refresh">
          <RefreshCw size={14} aria-hidden /> Refresh
        </button>
      </header>

      {error && (
        <p role="alert" className="card" style={{ padding: "0.75rem 1rem", color: "#ff8a82" }}>
          {error}
        </p>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: "1rem" }}>
        <section className="card" style={section} aria-labelledby="mods-heading">
          <h2 id="mods-heading" style={{ fontSize: "1rem", fontWeight: 650 }}>Moderators</h2>
          {state?.isOwner !== false && (
            <form onSubmit={addModerator} style={{ display: "flex", gap: 8 }}>
              <label htmlFor="new-mod" className="sr-only-inline">Username</label>
              <input
                id="new-mod"
                className="input"
                placeholder="Username"
                value={newMod}
                onChange={(e) => setNewMod(e.target.value)}
                autoComplete="off"
              />
              <button className="btn btn-primary" type="submit" disabled={busy || !newMod.trim()}>
                <UserPlus size={15} aria-hidden /> Add
              </button>
            </form>
          )}
          {state && state.moderators.length === 0 && (
            <p style={{ color: "var(--label-tertiary)", fontSize: "0.85rem" }}>
              No moderators yet. You can always moderate your own chat.
            </p>
          )}
          <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 4 }}>
            {state?.moderators.map((m) => (
              <li key={m.id} style={row}>
                <Avatar name={m.displayName} url={m.avatarUrl} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ fontWeight: 600 }}>{m.displayName}</span>{" "}
                  <span style={{ color: "var(--label-tertiary)", fontSize: "0.8rem" }}>@{m.username}</span>
                </span>
                {state.isOwner && (
                  <button
                    className="btn-icon"
                    aria-label={`Remove ${m.displayName} as moderator`}
                    disabled={busy}
                    onClick={() => void run(() => api.moderation.removeModerator(m.id, token))}
                  >
                    <X size={15} aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="card" style={section} aria-labelledby="restrictions-heading">
          <h2 id="restrictions-heading" style={{ fontSize: "1rem", fontWeight: 650 }}>Banned & timed out</h2>
          {state && state.restrictions.length === 0 && (
            <p style={{ color: "var(--label-tertiary)", fontSize: "0.85rem" }}>Nobody is restricted right now.</p>
          )}
          <ul style={{ listStyle: "none", display: "flex", flexDirection: "column", gap: 4 }}>
            {state?.restrictions.map((r) => (
              <li key={r.user.id} style={row}>
                <Avatar name={r.user.displayName} url={r.user.avatarUrl} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ fontWeight: 600 }}>{r.user.displayName}</span>
                  <span style={{ display: "flex", alignItems: "center", gap: 5, color: "var(--label-secondary)", fontSize: "0.78rem" }}>
                    {r.type === "BAN" ? <Ban size={12} aria-hidden /> : <Clock size={12} aria-hidden />}
                    {r.type === "BAN" ? "Banned" : "Timed out"} · {formatRemaining(r.expiresAt)}
                  </span>
                </span>
                <button
                  className="btn btn-secondary btn-sm"
                  disabled={busy}
                  onClick={() => void run(() => api.moderation.liftRestriction(user.username, r.user.id, token))}
                >
                  {r.type === "BAN" ? "Unban" : "Lift"}
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card" style={section} aria-labelledby="log-heading">
        <h2 id="log-heading" style={{ fontSize: "1rem", fontWeight: 650 }}>Recent activity</h2>
        {loading && !state && <p style={{ color: "var(--label-tertiary)", fontSize: "0.85rem" }}>Loading…</p>}
        {state && state.log.length === 0 && (
          <p style={{ color: "var(--label-tertiary)", fontSize: "0.85rem" }}>No moderation actions yet.</p>
        )}
        <ol style={{ listStyle: "none", display: "flex", flexDirection: "column" }}>
          {state?.log.map((a) => (
            <li
              key={a.id}
              style={{ padding: "0.55rem 0", borderTop: "0.5px solid var(--separator-soft)", fontSize: "0.86rem", display: "flex", gap: 8, flexWrap: "wrap" }}
            >
              <span>
                <strong>{a.moderator.displayName}</strong> {ACTION_LABELS[a.action] ?? a.action.toLowerCase()}{" "}
                <strong>{a.target.displayName}</strong>
                {a.durationSeconds ? ` for ${Math.round(a.durationSeconds / 60)} min` : ""}
                {a.reason ? <span style={{ color: "var(--label-secondary)" }}> — {a.reason}</span> : null}
              </span>
              <time dateTime={a.createdAt} style={{ marginLeft: "auto", color: "var(--label-tertiary)", fontSize: "0.78rem" }}>
                {new Date(a.createdAt).toLocaleString()}
              </time>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

export default function ModerationPage() {
  return (
    <CreatorManagementShell>
      {({ user, token }) => <ModerationContent user={user} token={token} />}
    </CreatorManagementShell>
  );
}
