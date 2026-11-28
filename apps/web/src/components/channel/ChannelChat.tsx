"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MoreHorizontal, Send, Users } from "lucide-react";
import type { ChatMessageItem, WsStatus } from "../../lib/useWebSocket";

interface ChannelChatProps {
  messages: ChatMessageItem[];
  viewerCount: number;
  status: WsStatus;
  isGuest: boolean;
  lastError: string | null;
  onSend: (message: string) => boolean;
  /** Present when the viewer can moderate this chat. */
  moderation?: {
    selfId: string;
    onDelete: (messageId: string) => void;
    onTimeout: (userId: string, seconds: number) => void;
    onBan: (userId: string) => void;
  };
}

const TIMEOUT_SECONDS = 600;

const MAX_MESSAGE_LENGTH = 500;

export function ChannelChat({ messages, viewerCount, status, isGuest, lastError, onSend, moderation }: ChannelChatProps) {
  const [draft, setDraft] = useState("");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [confirmBan, setConfirmBan] = useState(false);

  const openMenu = (id: string | null) => {
    setMenuFor(id);
    setConfirmBan(false);
  };
  const listRef = useRef<HTMLDivElement | null>(null);
  const stickToBottomRef = useRef(true);

  // Only auto-scroll when the reader is already at the bottom, so scrolling back isn't hijacked.
  useEffect(() => {
    const el = listRef.current;
    if (el && stickToBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    stickToBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    if (onSend(text)) setDraft("");
  };

  const chatMessages = messages.filter((m) => !(m.isSystem && m.message.startsWith("Joined room")));

  return (
    <section
      className="card"
      aria-label="Stream chat"
      style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 420, padding: 0, overflow: "hidden" }}
    >
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0.75rem 1rem",
          borderBottom: "1px solid var(--border-subtle)",
        }}
      >
        <h2 style={{ fontSize: "0.9rem", fontWeight: 600 }}>Stream chat</h2>
        <span
          aria-label={`${viewerCount} watching`}
          style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: "0.8rem", color: "var(--text-muted)" }}
        >
          <Users size={14} aria-hidden /> {viewerCount.toLocaleString()}
        </span>
      </header>

      <div
        ref={listRef}
        onScroll={handleScroll}
        role="log"
        aria-live="polite"
        style={{ flex: 1, overflowY: "auto", padding: "0.75rem 1rem", display: "flex", flexDirection: "column", gap: 6 }}
      >
        {status === "CONNECTING" && chatMessages.length === 0 && (
          <p style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>Connecting to chat…</p>
        )}
        {status === "CONNECTED" && chatMessages.length === 0 && (
          <p style={{ color: "var(--text-muted)", fontSize: "0.85rem" }}>Welcome to the chat. Say hi!</p>
        )}
        {(status === "DISCONNECTED" || status === "ERROR") && (
          <p role="status" style={{ color: "var(--status-warning)", fontSize: "0.85rem" }}>
            Chat disconnected. Reconnecting…
          </p>
        )}
        {chatMessages.map((m) => {
          const name = m.displayName || m.username;
          const canAct = moderation && !m.isSystem && m.userId !== moderation.selfId && m.userId !== "system";
          return (
            <div key={m.id} className="chat-line" style={{ position: "relative", display: "flex", gap: 6, alignItems: "flex-start" }}>
              <p style={{ flex: 1, fontSize: "0.875rem", lineHeight: 1.45, wordBreak: "break-word" }}>
                {m.isSystem ? (
                  <span style={{ color: "var(--text-muted)", fontStyle: "italic" }}>{m.message}</span>
                ) : (
                  <>
                    <span style={{ fontWeight: 600, color: "var(--text-secondary)" }}>{name}</span>
                    <span style={{ color: "var(--text-muted)" }}>: </span>
                    <span>{m.message}</span>
                  </>
                )}
              </p>
              {canAct && (
                <button
                  type="button"
                  className="chat-mod-trigger"
                  aria-label={`Moderate ${name}'s message`}
                  aria-haspopup="menu"
                  aria-expanded={menuFor === m.id}
                  onClick={() => openMenu(menuFor === m.id ? null : m.id)}
                >
                  <MoreHorizontal size={14} aria-hidden />
                </button>
              )}
              {canAct && menuFor === m.id && (
                <div role="menu" className="lg-glass chat-mod-menu" onKeyDown={(e) => e.key === "Escape" && openMenu(null)}>
                  <button role="menuitem" type="button" onClick={() => { moderation.onDelete(m.id); openMenu(null); }}>
                    Delete message
                  </button>
                  <button role="menuitem" type="button" onClick={() => { moderation.onTimeout(m.userId, TIMEOUT_SECONDS); openMenu(null); }}>
                    Timeout {name} for 10 min
                  </button>
                  {confirmBan ? (
                    <button role="menuitem" type="button" data-tone="danger" onClick={() => { moderation.onBan(m.userId); openMenu(null); }}>
                      Confirm ban {name}
                    </button>
                  ) : (
                    <button role="menuitem" type="button" data-tone="danger" onClick={() => setConfirmBan(true)}>
                      Ban {name}…
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <footer style={{ padding: "0.75rem 1rem", borderTop: "1px solid var(--border-subtle)" }}>
        {isGuest ? (
          <p style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>
            <Link href="/settings" style={{ color: "var(--text-primary)", textDecoration: "underline" }}>
              Sign in
            </Link>{" "}
            to chat.
          </p>
        ) : (
          <form onSubmit={submit} style={{ display: "flex", gap: 8 }}>
            <label htmlFor="chat-input" className="sr-only" style={{ position: "absolute", left: -9999 }}>
              Send a message
            </label>
            <input
              id="chat-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={MAX_MESSAGE_LENGTH}
              placeholder="Send a message"
              autoComplete="off"
              disabled={status !== "CONNECTED"}
              style={{
                flex: 1,
                background: "var(--bg-input)",
                border: "1px solid var(--border-medium)",
                borderRadius: "var(--radius-sm)",
                color: "var(--text-primary)",
                padding: "0.55rem 0.75rem",
                fontSize: "0.875rem",
              }}
            />
            <button
              type="submit"
              className="btn btn-primary"
              aria-label="Send message"
              disabled={status !== "CONNECTED" || !draft.trim()}
            >
              <Send size={16} aria-hidden />
            </button>
          </form>
        )}
        {lastError && !isGuest && (
          <p role="alert" style={{ marginTop: 6, fontSize: "0.8rem", color: "var(--status-warning)" }}>
            {lastError}
          </p>
        )}
      </footer>
    </section>
  );
}
