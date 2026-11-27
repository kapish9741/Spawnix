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

