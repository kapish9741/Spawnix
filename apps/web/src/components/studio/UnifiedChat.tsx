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

