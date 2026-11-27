"use client";

import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, MessageSquare, Send } from "lucide-react";
import {
  DESTINATION_PLATFORM_INFO,
  type ChatPlatform,
  type ChatSourceStatusPayload,
  type StreamDestinationDto,
  type UnifiedChatDeletionPayload,
  type UnifiedChatMessage,
} from "@repo/common";
import type { ServerEventEnvelope, WsStatus } from "../../lib/useWebSocket";
import { formatSuperChatAmount } from "@repo/common";

const MAX_MESSAGES = 500;
const FLUSH_MS = 100;

const PLATFORM_LABEL: Record<ChatPlatform, string> = { spawnix: "SpawniX", youtube: "YouTube", twitch: "Twitch", kick: "Kick" };
const PLATFORM_SHORT: Record<ChatPlatform, string> = { spawnix: "SPX", youtube: "YT", twitch: "TW", kick: "K" };
const FILTERS: Array<ChatPlatform | "all"> = ["all", "spawnix", "youtube", "twitch", "kick"];

interface UnifiedChatProps {
  channelRoomId: string;
  subscribe: (handler: (event: ServerEventEnvelope) => void) => () => void;
  spawnixStatus: WsStatus;
  onSendSpawnix: (text: string) => boolean;
  viewerCount: number;
  initialSources: ChatSourceStatusPayload[];
  destinations: StreamDestinationDto[] | null;
}

function fromSpawnix(payload: any, superChat: boolean): UnifiedChatMessage | null {
  if (!payload?.id || typeof payload.message !== "string") return null;
  const ts = payload.createdAt ? new Date(payload.createdAt) : new Date();
  return {
    id: `spawnix:${payload.id}`,
    platform: "spawnix",
    platformMessageId: String(payload.id),
    streamId: "",
    channel: "",
    username: payload.username || "unknown",
    displayName: payload.displayName || payload.username || "unknown",
    text: payload.message,
    timestamp: (Number.isNaN(ts.getTime()) ? new Date() : ts).toISOString(),
    badges: superChat ? [{ id: "superchat", label: `Super Chat ${formatSuperChatAmount(Number(payload.amount ?? 0), payload.currency)}` }] : [],
    emotes: [],
    isSystem: Boolean(payload.isSystem),
  };
}

function renderText(msg: UnifiedChatMessage): React.ReactNode {
  if (!msg.emotes.length) return msg.text;
  const chars = Array.from(msg.text);
  const spans = msg.emotes
    .flatMap((e) => e.ranges.map(([a, b]) => ({ a, b, e })))
    .sort((x, y) => x.a - y.a);
  const out: React.ReactNode[] = [];
  let cursor = 0;
  spans.forEach(({ a, b, e }, i) => {
    if (a < cursor) return;
    if (a > cursor) out.push(chars.slice(cursor, a).join(""));
    out.push(<img key={i} src={e.url} alt={e.name} title={e.name} width={20} height={20} style={{ verticalAlign: "middle" }} loading="lazy" />);
    cursor = b + 1;
  });
  if (cursor < chars.length) out.push(chars.slice(cursor).join(""));
  return out;
}

const ChatRow = memo(function ChatRow({ msg }: { msg: UnifiedChatMessage }) {
  const time = new Date(msg.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return (
    <div className="uchat-row" data-system={msg.isSystem || undefined}>
      <span className="uchat-platform" data-platform={msg.platform} title={PLATFORM_LABEL[msg.platform]}>
        {PLATFORM_SHORT[msg.platform]}
      </span>
      <span className="uchat-body">
        <time className="uchat-time" dateTime={msg.timestamp}>{time}</time>{" "}
        {msg.badges.slice(0, 3).map((b) => (
          <span key={b.id} className="uchat-badge">{b.label}</span>
        ))}
        {!msg.isSystem && <span className="uchat-name">{msg.displayName}</span>}
        {!msg.isSystem && <span className="uchat-colon">: </span>}
        <span className={msg.isSystem ? "uchat-system" : undefined}>{renderText(msg)}</span>
      </span>
    </div>
  );
});

export function UnifiedChat({
  channelRoomId,
  subscribe,
  spawnixStatus,
  onSendSpawnix,
  viewerCount,
  initialSources,
  destinations,
}: UnifiedChatProps) {
  const [messages, setMessages] = useState<UnifiedChatMessage[]>([]);
  const [filter, setFilter] = useState<ChatPlatform | "all">("all");
  const [sources, setSources] = useState<Partial<Record<ChatPlatform, ChatSourceStatusPayload>>>({});
  const [draft, setDraft] = useState("");
  const [paused, setPaused] = useState(false);
  const [unseen, setUnseen] = useState(0);

  const buffer = useRef<UnifiedChatMessage[]>([]);
  const deletions = useRef<UnifiedChatDeletionPayload[]>([]);
  const seen = useRef(new Set<string>());
  const listRef = useRef<HTMLDivElement | null>(null);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  useEffect(() => {
    setSources((prev) => {
      const next = { ...prev };
      for (const s of initialSources) next[s.platform] = s;
      return next;
    });
  }, [initialSources]);

  useEffect(() => {
    return subscribe((ev) => {
      let msg: UnifiedChatMessage | null = null;
      if ((ev.type === "chat.message" || ev.type === "chat.broadcast") && ev.payload?.roomId === channelRoomId) {
        msg = fromSpawnix(ev.payload, false);
      } else if (ev.type === "superchat.message" && ev.payload?.roomId === channelRoomId) {
        msg = fromSpawnix(ev.payload, true);
      } else if (ev.type === "studio.chat_message") {
        msg = ev.payload as UnifiedChatMessage;
      } else if (ev.type === "chat.message_deleted" && ev.payload?.messageId) {
        deletions.current.push({ platform: "spawnix", ids: [`spawnix:${ev.payload.messageId}`] });
      } else if (ev.type === "studio.chat_deleted") {
        deletions.current.push(ev.payload as UnifiedChatDeletionPayload);
      } else if (ev.type === "studio.chat_source_status") {
        const s = ev.payload as ChatSourceStatusPayload;
        setSources((prev) => ({ ...prev, [s.platform]: s }));
      }
      if (msg && !seen.current.has(msg.id)) {
        seen.current.add(msg.id);
        buffer.current.push(msg);
      }
    });
  }, [subscribe, channelRoomId]);

  // Batch incoming messages so busy chats render ~10x/s, not once per message.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!buffer.current.length && !deletions.current.length) return;
      const incoming = buffer.current;
      const dels = deletions.current;
      buffer.current = [];
      deletions.current = [];
      setMessages((prev) => {
        let next = incoming.length ? [...prev, ...incoming] : prev;
        for (const d of dels) {
          const ids = new Set(d.ids ?? []);
          next = next.filter(
            (m) => !(ids.has(m.id) || (d.username && m.platform === d.platform && m.username === d.username))
          );
        }
        if (next.length > MAX_MESSAGES) {
          for (const m of next.slice(0, next.length - MAX_MESSAGES)) seen.current.delete(m.id);
          next = next.slice(-MAX_MESSAGES);
        }
        return next;
      });
      if (pausedRef.current && incoming.length) setUnseen((n) => n + incoming.length);
    }, FLUSH_MS);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const el = listRef.current;
    if (el && !paused) el.scrollTop = el.scrollHeight;
  }, [messages, paused, filter]);

  const onScroll = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
    setPaused(!atBottom);
    if (atBottom) setUnseen(0);
  }, []);

  const visible = filter === "all" ? messages : messages.filter((m) => m.platform === filter);

  const sourceState = (p: ChatPlatform): { label: string; tone: string; title?: string } => {
    if (p === "spawnix") {
      return spawnixStatus === "CONNECTED"
        ? { label: "Connected", tone: "ok" }
        : spawnixStatus === "CONNECTING"
          ? { label: "Connecting", tone: "low" }
          : { label: "Reconnecting", tone: "warn" };
    }
    const s = sources[p];
    if (s) {
      const map: Record<string, string> = { CONNECTED: "ok", CONNECTING: "low", RECONNECTING: "warn", FAILED: "error", DISCONNECTED: "muted", UNSUPPORTED: "muted" };
      const label = s.state === "UNSUPPORTED" ? "Unavailable" : s.state.charAt(0) + s.state.slice(1).toLowerCase();
      return { label, tone: map[s.state] ?? "muted", title: s.message };
    }
    const info = DESTINATION_PLATFORM_INFO[p.toUpperCase() as "YOUTUBE" | "TWITCH" | "KICK"];
    if (!info.chat.supported) return { label: "Unavailable", tone: "muted", title: `Needs ${info.chat.requires}` };
    const dest = destinations?.find((d) => d.platform === p.toUpperCase());
    if (!dest?.chatChannel) return { label: "Not linked", tone: "muted", title: "Add your Twitch channel name in Platform Sync" };
    return { label: "Starts when live", tone: "muted" };
  };

  return (
    <section aria-label="Unified chat" className="studio-card" style={{ display: "flex", flexDirection: "column", height: "100%", padding: 0, overflow: "hidden" }}>
      <header style={{ padding: "0.6rem 0.75rem", borderBottom: "1px solid rgba(var(--fg-rgb), 0.06)", display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h3 className="studio-card-title">
            <MessageSquare size={14} aria-hidden /> UNIFIED CHAT
          </h3>
          <span style={{ fontSize: "0.68rem", color: "var(--label-secondary)" }}>{viewerCount.toLocaleString()} on SpawniX</span>
        </div>
        <div role="tablist" aria-label="Filter chat by platform" style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {FILTERS.map((f) => {
            const st = f === "all" ? null : sourceState(f);
            return (
              <button
                key={f}
                type="button"
                role="tab"
                aria-selected={filter === f}
                className="uchat-filter"
                onClick={() => setFilter(f)}
                title={st?.title}
              >
                {f === "all" ? "All" : PLATFORM_LABEL[f]}
                {st && (
                  <span className="studio-status" data-tone={st.tone} style={{ marginLeft: 4 }}>
                    <span className="studio-status-dot" aria-hidden />
                    <span className="sr-only-inline">{st.label}</span>
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {filter !== "all" && filter !== "spawnix" && (
          <p className="studio-status" data-tone={sourceState(filter).tone} style={{ margin: 0 }}>
            {PLATFORM_LABEL[filter]}: {sourceState(filter).label}
            {sourceState(filter).title ? ` · ${sourceState(filter).title}` : ""}
          </p>
        )}
      </header>

      <div ref={listRef} onScroll={onScroll} role="log" aria-live="off" className="uchat-list">
        {visible.length === 0 && (
          <p style={{ fontSize: "0.75rem", color: "var(--label-tertiary)", padding: "0.5rem 0" }}>
            {filter === "all" ? "Chat from every connected platform appears here." : `No ${PLATFORM_LABEL[filter]} messages yet.`}
          </p>
        )}
        {visible.map((m) => (
          <ChatRow key={m.id} msg={m} />
        ))}
      </div>

      {paused && (
        <button
          type="button"
          className="uchat-jump"
          onClick={() => {
            setPaused(false);
            setUnseen(0);
          }}
        >
          <ArrowDown size={12} aria-hidden /> {unseen > 0 ? `${unseen} new` : "Latest"}
        </button>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const text = draft.trim();
          if (text && onSendSpawnix(text)) setDraft("");
        }}
        style={{ display: "flex", gap: 6, padding: "0.6rem 0.75rem", borderTop: "1px solid rgba(var(--fg-rgb), 0.06)" }}
      >
        <label htmlFor="uchat-input" className="sr-only-inline">Message SpawniX chat</label>
        <input
          id="uchat-input"
          className="studio-input"
          style={{ flex: 1 }}
          value={draft}
          maxLength={500}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Message SpawniX chat (other platforms are read-only)"
          disabled={spawnixStatus !== "CONNECTED"}
          autoComplete="off"
        />
        <button type="submit" className="studio-mini-btn studio-mini-btn-primary" aria-label="Send" disabled={spawnixStatus !== "CONNECTED" || !draft.trim()}>
          <Send size={13} aria-hidden />
        </button>
      </form>
    </section>
  );
}
