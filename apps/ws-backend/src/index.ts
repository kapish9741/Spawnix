import http from "node:http";
import crypto from "node:crypto";
import { WebSocketServer, WebSocket } from "ws";
import { Redis } from "ioredis";

import { config } from "./config.js";
import { logger } from "./logger.js";
import { authenticate, createGuest } from "./auth.js";
import { parseEvent } from "./protocol.js";
import { FixedWindowRateLimiter } from "./ratelimit.js";
import { RoomManager } from "./rooms.js";
import { PubSubBus } from "./pubsub.js";
import { PresenceTracker } from "./presence.js";
import {
  activeRestriction,
  applyModerationBusEvent,
  canModerateRoom,
  deleteMessage,
  liftRestriction,
  moderationTargetError,
  restrictUser,
  restrictionMessage,
} from "./moderation.js";
import type { ClientMeta, AuthUser } from "./types.js";
import { prisma, XpAction } from "@repo/db";
import { XpEngine } from "@repo/xp-engine";
import {
  calculateLevelFromXp,
  XP_PER_CHAT_MESSAGE,
  CHAT_XP_COOLDOWN_SECONDS,
  parseChannelRoomId,
  parseStudioRoomId,
} from "@repo/common";

const redis = new Redis(config.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  retryStrategy: (attempt: number) => Math.min(attempt * 200, 5000)
});
redis.on("error", (err: Error) => {
  logger.warn({ error: err.message }, "Redis connection error (rate limiter running in memory mode)");
});
void redis.connect().catch(() => {});

const limiter = new FixedWindowRateLimiter(redis, "spawnix:rl");
const xpEngine = new XpEngine({ redis, prisma });

// Display name/avatar for chat messages. Bounded, 60s TTL: profile edits show up within a minute.
const SENDER_CARD_TTL_MS = 60_000;
const senderCards = new Map<string, { at: number; displayName: string; avatarUrl: string | null }>();
async function senderCard(userId: string, username: string) {
  const hit = senderCards.get(userId);
  if (hit && Date.now() - hit.at < SENDER_CARD_TTL_MS) return hit;
  let displayName = username;
  let avatarUrl: string | null = null;
  try {
    const profile = await prisma.profile.findUnique({ where: { userId }, select: { displayName: true, avatarUrl: true } });
    displayName = profile?.displayName || username;
    avatarUrl = profile?.avatarUrl ?? null;
  } catch {}
  if (senderCards.size > 50_000) senderCards.clear();
  const card = { at: Date.now(), displayName, avatarUrl };
  senderCards.set(userId, card);
  return card;
}
const rooms = new RoomManager();
const bus = new PubSubBus(config.REDIS_URL);
const presence = new PresenceTracker(redis, (roomId) => rooms.roomSize(roomId));

// Viewer counts are broadcast at most once per interval per room, so join/leave
// storms in big channels cost one Redis count + one fan-out instead of thousands.
const VIEWER_BROADCAST_INTERVAL_MS = 2000;
const dirtyRooms = new Set<string>();
function markViewersDirty(roomId: string) {
  dirtyRooms.add(roomId);
}
const viewerBroadcast = setInterval(() => {
  const batch = Array.from(dirtyRooms);
  dirtyRooms.clear();
  for (const roomId of batch) {
    void presence.count(roomId).then((viewers) =>
      bus.publish({ roomId, event: { type: "presence.viewers", payload: { roomId, viewers } } })
    );
  }
}, VIEWER_BROADCAST_INTERVAL_MS);

// Channel rooms must belong to a real, non-banned user. Cached briefly to keep joins cheap.
const CHANNEL_CACHE_TTL_MS = 60_000;
const channelExistsCache = new Map<string, { ok: boolean; expiresAt: number }>();
async function channelExists(creatorUserId: string): Promise<boolean> {
  const cached = channelExistsCache.get(creatorUserId);
  if (cached && cached.expiresAt > Date.now()) return cached.ok;
  const user = await prisma.user.findUnique({ where: { id: creatorUserId }, select: { status: true } });
  const ok = Boolean(user && user.status !== "BANNED");
  if (channelExistsCache.size > 10_000) channelExistsCache.clear();
  channelExistsCache.set(creatorUserId, { ok, expiresAt: Date.now() + CHANNEL_CACHE_TTL_MS });
  return ok;
}

/** Validates a room.join target. Returns an error message, or null if allowed. */
async function authorizeRoomJoin(user: AuthUser, roomId: string): Promise<string | null> {
  const creatorUserId = parseChannelRoomId(roomId);
  if (creatorUserId) {
    return (await channelExists(creatorUserId)) ? null : "Channel not found";
  }
  // Studio control room: only the creator themself.
  const studioOwner = parseStudioRoomId(roomId);
  if (studioOwner) {
    return !user.isGuest && user.id === studioOwner ? null : "Not allowed";
  }
  // Watch-party rooms (legacy room.join path): same membership rule as party.join.
  if (roomId.startsWith("party:")) {
    if (user.isGuest) return "Not allowed";
    return (await isActivePartyMember(user.id, roomId.slice("party:".length))) ? null : "Not a member of this watch party";
  }
  return "Unknown room";
}

// partyId -> host + active flag. Host never changes; the TTL bounds how long an ended party
// keeps accepting sync events on this node.
const PARTY_CACHE_TTL_MS = 30_000;
const partyInfoCache = new Map<string, { hostId: string; active: boolean; expiresAt: number }>();
async function partyInfo(partyId: string): Promise<{ hostId: string; active: boolean } | null> {
  const cached = partyInfoCache.get(partyId);
  if (cached && cached.expiresAt > Date.now()) return cached;
  const party = await prisma.watchParty.findUnique({ where: { id: partyId }, select: { hostId: true, status: true } });
  if (!party) return null;
  const info = { hostId: party.hostId, active: party.status === "ACTIVE", expiresAt: Date.now() + PARTY_CACHE_TTL_MS };
  if (partyInfoCache.size > 10_000) partyInfoCache.clear();
  partyInfoCache.set(partyId, info);
  return info;
}

/** Membership is granted by the REST joinParty (which enforces invite codes); the socket only checks it. */
async function isActivePartyMember(userId: string, partyId: string): Promise<boolean> {
  const member = await prisma.watchPartyMember.findFirst({
    where: { partyId, userId, leftAt: null, party: { status: "ACTIVE" } },
    select: { id: true },
  });
  return member !== null;
}

// creatorUserId -> current live streamId (null = offline). Kept fresh by stream.started/ended
// bus events; the TTL bounds staleness if an event is ever missed.
const LIVE_STREAM_CACHE_TTL_MS = 30_000;
const liveStreamCache = new Map<string, { streamId: string | null; expiresAt: number }>();
async function liveStreamIdForRoom(roomId: string): Promise<string | null> {
  const creatorUserId = parseChannelRoomId(roomId);
  if (!creatorUserId) return null;
  const cached = liveStreamCache.get(creatorUserId);
  if (cached && cached.expiresAt > Date.now()) return cached.streamId;
  const stream = await prisma.stream.findFirst({
    where: { status: "LIVE", creatorProfile: { userId: creatorUserId } },
    orderBy: { startedAt: "desc" },
    select: { id: true },
  });
  const streamId = stream?.id ?? null;
  if (liveStreamCache.size > 10_000) liveStreamCache.clear();
  liveStreamCache.set(creatorUserId, { streamId, expiresAt: Date.now() + LIVE_STREAM_CACHE_TTL_MS });
  return streamId;
}

const GUEST_ALLOWED_EVENTS = new Set(["room.join", "room.leave", "presence.ping"]);

const ipConnections = new Map<string, number>();
const userConnections = new Map<string, number>();
const lastChatXp = new Map<string, number>();
// Keyed by `${userId}:${roomId}`.
const lastChatMessageByUser = new Map<string, { text: string; timestamp: number }>();
const DUPLICATE_WINDOW_MS = 5000;

// Drop entries that can no longer affect a decision so these maps stay bounded.
const chatStatePrune = setInterval(() => {
  const now = Date.now();
  for (const [k, t] of lastChatXp) if (now - t >= CHAT_XP_COOLDOWN_SECONDS * 1000) lastChatXp.delete(k);
  for (const [k, m] of lastChatMessageByUser) if (now - m.timestamp >= DUPLICATE_WINDOW_MS) lastChatMessageByUser.delete(k);
}, 60_000);

interface CachedTopUser {
  userId: string;
  rank: number;
  username: string;
  level: number;
}
let cachedTop3: CachedTopUser[] = [];

async function refreshTop3Cache() {
  try {
    const raw = await redis.get("spawnix:leaderboard:top3");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        cachedTop3 = parsed.map((u: any, idx: number) => ({
          userId: u.userId,
          rank: u.rank ?? (idx + 1),
          username: u.username,
          level: u.level ?? 1,
        }));
        return;
      }
    }
  } catch {}

  try {
    const profiles = await prisma.profile.findMany({
      orderBy: [{ xp: "desc" }, { createdAt: "asc" }],
      take: 3,
      include: { user: true },
    });
    cachedTop3 = profiles.map((p, idx) => ({
      userId: p.userId,
      rank: idx + 1,
      username: p.user.username,
      level: p.level,
    }));
  } catch (err) {
    logger.warn({ error: err instanceof Error ? err.message : err }, "Failed to load Top 3 cache");
  }
}
void refreshTop3Cache();
setInterval(() => void refreshTop3Cache(), 30000);


function getIp(req: http.IncomingMessage): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string") {
    const firstIp = forwarded.split(",")[0]?.trim();
    if (firstIp) return firstIp;
  }
  const realIp = req.headers["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }
  return req.socket.remoteAddress ?? "unknown";
}

function originAllowed(origin: string | undefined): boolean {
  if (!origin) return config.NODE_ENV === "development";
  return config.allowedOrigins.has(origin);
}

function extractBearer(req: http.IncomingMessage): string | null {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return header.slice(7).trim();

  // Support token passed via query parameter (standard for browser WebSockets)
  if (req.url) {
    try {
      const parsedUrl = new URL(req.url, "http://localhost");
      const token = parsedUrl.searchParams.get("token");
      if (token) return token.trim();
    } catch {
      // ignore URL parse errors
    }
  }

  // Support token passed via Sec-WebSocket-Protocol
  const secProto = req.headers["sec-websocket-protocol"];
  if (secProto) {
    const protocols = secProto.split(",").map((s) => s.trim());
    if (protocols.length > 0 && protocols[protocols.length - 1]) {
      return protocols[protocols.length - 1];
    }
  }

  return null;
}

async function authenticateFromProtocol(req: http.IncomingMessage): Promise<AuthUser> {
  const token = extractBearer(req);
  // No token: anonymous viewer. A token that fails verification is still rejected,
  // so clients learn they must refresh instead of silently degrading to guest.
  if (!token) return createGuest();
  return authenticate(token);
}

function increment(map: Map<string, number>, key: string) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function decrement(map: Map<string, number>, key: string) {
  const next = (map.get(key) ?? 1) - 1;
  if (next <= 0) map.delete(key);
  else map.set(key, next);
}

function errorEvent(message: string, requestId?: string) {
  return {
    type: "error",
    requestId,
    payload: { message }
  };
}

const server = http.createServer((req, res) => {
  const origin = req.headers.origin;
  if (origin && originAllowed(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
  } else {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.url === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (req.url === "/ready") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (req.url?.startsWith("/viewers") || req.url?.startsWith("/api/viewers")) {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const roomId = parsedUrl.searchParams.get("room");
    if (!roomId) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "room query parameter required" }));
      return;
    }
    void presence.count(roomId).then((viewers) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, roomId, viewers }));
    });
    return;
  }

  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: config.MAX_MESSAGE_BYTES,
  perMessageDeflate: false
});

server.on("upgrade", async (req, socket, head) => {
  try {
    const pathname = req.url ? req.url.split("?")[0] : "";
    if (pathname !== "/ws") {
      socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
      socket.destroy();
      return;
    }

    const origin = req.headers.origin;
    if (!originAllowed(origin)) {
      socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
      socket.destroy();
      return;
    }

    const ip = getIp(req);
    const currentIpConnections = ipConnections.get(ip) ?? 0;
    if (currentIpConnections >= config.MAX_CONNECTIONS_PER_IP) {
      socket.write("HTTP/1.1 429 Too Many Requests\r\n\r\n");
      socket.destroy();
      return;
    }

    const user = await authenticateFromProtocol(req);
    const currentUserConnections = userConnections.get(user.id) ?? 0;
    if (!user.isGuest && currentUserConnections >= config.MAX_CONNECTIONS_PER_USER) {
      socket.write("HTTP/1.1 429 Too Many Requests\r\n\r\n");
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req, user, ip);
    });
  } catch (error) {
    logger.info({ error: error instanceof Error ? error.message : error }, "WS upgrade rejected");
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
  }
});

wss.on("connection", (ws: WebSocket, req: http.IncomingMessage, user: AuthUser, ip: string) => {
  const id = crypto.randomUUID();
  const now = Date.now();

  const client: ClientMeta = {
    id,
    ip,
    user,
    connectedAt: now,
    lastPongAt: now,
    rooms: new Set(),
    ws
  };

  rooms.addClient(client);
  increment(ipConnections, ip);
  increment(userConnections, user.id);

  ws.on("pong", () => {
    client.lastPongAt = Date.now();
  });

  ws.send(JSON.stringify({
    type: "connection.ready",
    payload: {
      connectionId: id,
      userId: user.id,
      isGuest: user.isGuest,
      serverTime: Date.now()
    }
  }));

  ws.on("message", async (data, isBinary) => {
    if (isBinary) {
      ws.close(1003, "Binary messages are not supported");
      return;
    }

    const raw = data.toString();

    try {
      const event = parseEvent(raw, config.MAX_MESSAGE_BYTES);
      const requestId = "requestId" in event ? event.requestId : undefined;

      if (event.type === "presence.ping") {
        ws.send(JSON.stringify({
          type: "presence.pong",
          requestId,
          payload: { serverTime: Date.now() }
        }));
        return;
      }

      if (user.isGuest && !GUEST_ALLOWED_EVENTS.has(event.type)) {
        rooms.send(client, errorEvent("Sign in to chat", requestId));
        return;
      }

      if (event.type === "room.join") {
        if (rooms.has(client, event.roomId)) {
          rooms.send(client, {
            type: "room.joined",
            requestId,
            payload: { roomId: event.roomId, viewers: await presence.count(event.roomId) }
          });
          return;
        }

        const denied = await authorizeRoomJoin(user, event.roomId);
        if (denied) {
          rooms.send(client, errorEvent(denied, requestId));
          return;
        }

        rooms.join(client, event.roomId);
        const isStudioRoom = parseStudioRoomId(event.roomId) !== null;
        if (!isStudioRoom) {
          await presence.add(event.roomId, id);
          markViewersDirty(event.roomId);
        }

        if (!user.isGuest && !isStudioRoom) {
          await bus.publish({
            roomId: event.roomId,
            origin: id,
            event: {
              type: "presence.joined",
              payload: { userId: user.id, username: user.username }
            }
          });
        }

        rooms.send(client, {
          type: "room.joined",
          requestId,
          payload: { roomId: event.roomId, viewers: await presence.count(event.roomId) }
        });
        return;
      }

      if (event.type === "room.leave") {
        if (!rooms.has(client, event.roomId)) return;
        rooms.leave(client, event.roomId);
        await presence.remove(event.roomId, id);
        markViewersDirty(event.roomId);

        if (!user.isGuest) {
          await bus.publish({
            roomId: event.roomId,
            origin: id,
            event: {
              type: "presence.left",
              payload: { userId: user.id }
            }
          });
        }

        rooms.send(client, {
          type: "room.left",
          requestId,
          payload: { roomId: event.roomId }
        });
        return;
      }

      if (event.type === "chat.send") {
        if (!parseChannelRoomId(event.roomId)) {
          rooms.send(client, errorEvent("Chat is only available in channel rooms", requestId));
          return;
        }
        if (!rooms.has(client, event.roomId)) {
          rooms.send(client, errorEvent("Join the room before sending messages", requestId));
          return;
        }

        const restriction = await activeRestriction(event.roomId, user.id);
        if (restriction) {
          rooms.send(client, errorEvent(restrictionMessage(restriction), requestId));
          return;
        }

        // Duplicate message protection: block exact same text sent within 5 seconds by the same user in the same room
        const trimmedMessage = event.message.trim();
        const dupKey = `${user.id}:${event.roomId}`;
        const lastMsg = lastChatMessageByUser.get(dupKey);
        const now = Date.now();
        if (
          lastMsg &&
          lastMsg.text.toLowerCase() === trimmedMessage.toLowerCase() &&
          now - lastMsg.timestamp < DUPLICATE_WINDOW_MS
        ) {
          rooms.send(
            client,
            errorEvent("Duplicate message. Please wait before sending the same message again.", requestId)
          );
          return;
        }

        const allowed = await limiter.consume(
          `chat:${user.id}:${event.roomId}`,
          config.CHAT_RATE_LIMIT_COUNT,
          config.CHAT_RATE_LIMIT_WINDOW_MS
        );

        if (!allowed) {
          rooms.send(client, errorEvent("You are sending messages too quickly", requestId));
          return;
        }
        lastChatMessageByUser.set(dupKey, { text: trimmedMessage, timestamp: now });

        // Persist chat message and award chat XP
        const messageId = crypto.randomUUID();
        const streamId = await liveStreamIdForRoom(event.roomId).catch(() => null);

        void prisma.chatMessage.create({
          data: {
            id: messageId,
            roomId: event.roomId,
            streamId,
            userId: user.id,
            message: event.message,
          },
        }).catch((err: unknown) => {
          logger.warn({ error: err instanceof Error ? err.message : err }, "Failed to persist chat message");
        });

        // Sender card from a short-lived per-node cache (no DB query per message);
        // XP/level from the shared XP engine (one atomic Redis script, no DB writes).
        const card = await senderCard(user.id, user.username);
        const senderDisplayName = card.displayName;
        const senderAvatarUrl = card.avatarUrl;
        let senderXp = 0;
        let senderLevel = 1;
        let leveledUp = false;
        let xpAwarded = 0;

        try {
          const lastXp = lastChatXp.get(user.id) ?? 0;
          if (now - lastXp >= CHAT_XP_COOLDOWN_SECONDS * 1000) {
            lastChatXp.set(user.id, now);
            const award = await xpEngine.award(user.id, XP_PER_CHAT_MESSAGE, XpAction.CHAT_MESSAGE);
            xpAwarded = award.xpAwarded;
            senderXp = award.newXp;
            senderLevel = award.currentLevel;
            leveledUp = award.leveledUp;
          } else {
            senderXp = (await xpEngine.score(user.id)) ?? 0;
            senderLevel = calculateLevelFromXp(senderXp);
          }
        } catch (err) {
          logger.warn({ error: err instanceof Error ? err.message : err }, "Chat XP award failed");
        }

        // Zero-DB lookup for Top 3 sender badge
        const topUser = cachedTop3.find((t) => t.userId === user.id);
        const topRank = topUser ? topUser.rank : undefined;

        const message = {
          type: "chat.message",
          payload: {
            id: messageId,
            roomId: event.roomId,
            userId: user.id,
            username: user.username,
            displayName: senderDisplayName,
            avatarUrl: senderAvatarUrl,
            message: event.message,
            userLevel: senderLevel,
            userXp: senderXp,
            topRank,
            createdAt: Date.now()
          }
        };

        await bus.publish({
          roomId: event.roomId,
          // NOTE: Do not exclude sender so that the user who is chatting also sees their own chat message
          event: message
        });


        // Broadcast level-up announcement if user reached a new milestone level
        if (leveledUp) {
          await bus.publish({
            roomId: event.roomId,
            event: {
              type: "chat.message",
              payload: {
                id: crypto.randomUUID(),
                roomId: event.roomId,
                userId: "system",
                username: "SpawniX Bot",
                message: `⭐ Congratulations @${user.username} for reaching Level ${senderLevel}!`,
                isSystem: true,
                createdAt: Date.now()
              }
            }
          });
        }

        rooms.send(client, {
          type: "chat.sent",
          requestId,
          payload: {
            accepted: true,
            messageId,
            xpAwarded,
            currentLevel: senderLevel,
            totalXp: senderXp,
            leveledUp,
          }
        });
        return;
      }

      if (event.type === "chat.delete") {
        if (!(await canModerateRoom(user, event.roomId))) {
          rooms.send(client, errorEvent("Moderator permission required", requestId));
          return;
        }
        if ((await deleteMessage(user, event.roomId, event.messageId)) === null) {
          rooms.send(client, errorEvent("Message not found", requestId));
          return;
        }

        await bus.publish({
          roomId: event.roomId,
          event: {
            type: "chat.message_deleted",
            payload: {
              messageId: event.messageId,
              moderatorId: user.id,
              createdAt: Date.now()
            }
          }
        });
        return;
      }

      if (event.type === "chat.timeout" || event.type === "chat.ban" || event.type === "chat.unban") {
        if (!(await canModerateRoom(user, event.roomId))) {
          rooms.send(client, errorEvent("Moderator permission required", requestId));
          return;
        }

        if (event.type === "chat.unban") {
          if (!(await liftRestriction(user, event.roomId, event.userId))) {
            rooms.send(client, errorEvent("That user isn't banned or timed out here", requestId));
            return;
          }
          await bus.publish({
            roomId: event.roomId,
            event: { type: "chat.user_unbanned", payload: { userId: event.userId, moderatorId: user.id, createdAt: Date.now() } },
          });
          return;
        }

        const denied = await moderationTargetError(user, event.roomId, event.userId);
        if (denied) {
          rooms.send(client, errorEvent(denied, requestId));
          return;
        }

        const isTimeout = event.type === "chat.timeout";
        const restriction = await restrictUser(
          user,
          event.roomId,
          event.userId,
          isTimeout ? "TIMEOUT" : "BAN",
          isTimeout ? event.durationSeconds : undefined,
          event.reason
        );

        await bus.publish({
          roomId: event.roomId,
          event: {
            type: isTimeout ? "chat.user_timed_out" : "chat.user_banned",
            payload: {
              userId: event.userId,
              moderatorId: user.id,
              ...(isTimeout ? { durationSeconds: event.durationSeconds } : {}),
              expiresAt: restriction.expiresAt,
              createdAt: Date.now()
            }
          }
        });
        return;
      }

      // ────────────────────────────────────────────────────────────────────────
      //                         Watch Party Events
      // ────────────────────────────────────────────────────────────────────────

      if (event.type === "party.join") {
        const partyRoom = `party:${event.partyId}`;
        if (!(await isActivePartyMember(user.id, event.partyId))) {
          rooms.send(client, errorEvent("Not a member of this watch party", requestId));
          return;
        }
        rooms.join(client, partyRoom);

        // Fetch user profile for display
        let displayName = user.username;
        let avatarUrl: string | null = null;
        let level = 1;
        try {
          const profile = await prisma.profile.findUnique({
            where: { userId: user.id },
          });
          displayName = profile?.displayName || user.username;
          avatarUrl = profile?.avatarUrl || null;
          level = profile?.level ?? 1;
        } catch {}

        await bus.publish({
          roomId: partyRoom,
          event: {
            type: "party.member_joined",
            payload: {
              partyId: event.partyId,
              userId: user.id,
              username: user.username,
              displayName,
              avatarUrl,
              level,
              viewers: rooms.roomSize(partyRoom),
              createdAt: Date.now(),
            },
          },
        });

        rooms.send(client, {
          type: "party.joined",
          requestId,
          payload: {
            partyId: event.partyId,
            viewers: rooms.roomSize(partyRoom),
          },
        });
        return;
      }

      if (event.type === "party.leave") {
        const partyRoom = `party:${event.partyId}`;
        if (!rooms.has(client, partyRoom)) return;
        rooms.leave(client, partyRoom);

        await bus.publish({
          roomId: partyRoom,
          event: {
            type: "party.member_left",
            payload: {
              partyId: event.partyId,
              userId: user.id,
              username: user.username,
              viewers: rooms.roomSize(partyRoom),
              createdAt: Date.now(),
            },
          },
        });

        rooms.send(client, {
          type: "party.left",
          requestId,
          payload: { partyId: event.partyId },
        });
        return;
      }

      if (event.type === "party.chat") {
        const partyRoom = `party:${event.partyId}`;
        if (!rooms.has(client, partyRoom)) {
          rooms.send(client, errorEvent("Join the watch party before sending messages", requestId));
          return;
        }

        let displayName = user.username;
        let avatarUrl: string | null = null;
        let level = 1;
        try {
          const profile = await prisma.profile.findUnique({
            where: { userId: user.id },
          });
          displayName = profile?.displayName || user.username;
          avatarUrl = profile?.avatarUrl || null;
          level = profile?.level ?? 1;
        } catch {}

        const messageId = crypto.randomUUID();

        await bus.publish({
          roomId: partyRoom,
          event: {
            type: "party.chat_message",
            payload: {
              id: messageId,
              partyId: event.partyId,
              userId: user.id,
              username: user.username,
              displayName,
              avatarUrl,
              level,
              message: event.message,
              createdAt: Date.now(),
            },
          },
        });

        rooms.send(client, {
          type: "party.chat_sent",
          requestId,
          payload: { accepted: true, messageId },
        });
        return;
      }

      if (event.type === "party.voice_signal") {
        const partyRoom = `party:${event.partyId}`;
        if (!rooms.has(client, partyRoom)) {
          rooms.send(client, errorEvent("Join the watch party first", requestId));
          return;
        }

        // Relay WebRTC signal to the target user only, via the bus so it reaches members on other nodes.
        await bus.publish({
          roomId: partyRoom,
          targetUserId: event.targetUserId,
          event: {
            type: "party.voice_signal",
            payload: {
              partyId: event.partyId,
              fromUserId: user.id,
              fromUsername: user.username,
              signalType: event.signalType,
              signalData: event.signalData,
            },
          },
        });
        return;
      }

      if (event.type === "party.sync") {
        const partyRoom = `party:${event.partyId}`;
        if (!rooms.has(client, partyRoom)) {
          rooms.send(client, errorEvent("Join the watch party first", requestId));
          return;
        }

        // Playback and stream changes are host-only, matching the REST updatePartyStream rule.
        const info = await partyInfo(event.partyId);
        if (!info?.active || info.hostId !== user.id) {
          rooms.send(client, errorEvent("Only the host can control playback", requestId));
          return;
        }

        // Broadcast play state sync to all party members
        await bus.publish({
          roomId: partyRoom,
          event: {
            type: "party.sync_state",
            payload: {
              partyId: event.partyId,
              userId: user.id,
              username: user.username,
              action: event.action,
              timestamp: event.timestamp,
              streamId: event.streamId,
              streamTitle: event.streamTitle,
              hlsUrl: event.hlsUrl,
              createdAt: Date.now(),
            },
          },
        });
        return;
      }
    } catch (error) {
      logger.debug({
        clientId: id,
        userId: user.id,
        error: error instanceof Error ? error.message : error
      }, "Invalid WS message");

      ws.send(JSON.stringify(errorEvent("Invalid request")));
    }
  });

  ws.on("close", async () => {
    const leftRooms = Array.from(client.rooms);
    rooms.removeClient(client);
    decrement(ipConnections, ip);
    decrement(userConnections, user.id);

    for (const r of leftRooms) {
      if (r.startsWith("party:")) {
        const partyId = r.replace("party:", "");
        await bus.publish({
          roomId: r,
          event: {
            type: "party.member_left",
            payload: {
              partyId,
              userId: user.id,
              username: user.username,
              viewers: rooms.roomSize(r),
            },
          },
        });
      }
      await presence.remove(r, id);
      markViewersDirty(r);
    }
  });

  ws.on("error", (error) => {
    logger.warn({ clientId: id, error }, "WebSocket error");
  });
});

const heartbeat = setInterval(() => {
  const now = Date.now();

  for (const client of rooms.allClients()) {
    if (client.ws.readyState !== WebSocket.OPEN) continue;

    if (now - client.lastPongAt > config.CLIENT_TIMEOUT_MS) {
      client.ws.terminate();
      continue;
    }

    client.ws.ping();
  }

  const held: Array<{ roomId: string; connectionId: string }> = [];
  for (const client of rooms.allClients()) {
    for (const roomId of client.rooms) held.push({ roomId, connectionId: client.id });
  }
  void presence.refresh(held);
}, config.HEARTBEAT_INTERVAL_MS);

await bus.start((message) => {
  const evType = (message.event as { type?: unknown })?.type;
  if (evType === "stream.started" || evType === "stream.ended") {
    const creatorUserId = parseChannelRoomId(message.roomId);
    const streamId = (message.event as { payload?: { streamId?: string } }).payload?.streamId ?? null;
    if (creatorUserId) {
      liveStreamCache.set(creatorUserId, {
        streamId: evType === "stream.started" ? streamId : null,
        expiresAt: Date.now() + LIVE_STREAM_CACHE_TTL_MS,
      });
    }
  }
  if (
    message.event &&
    typeof message.event === "object" &&
    "type" in message.event &&
    message.event.type === "leaderboard.top_updated"
  ) {
    const payload = (message.event as any).payload;
    if (payload?.top3 && Array.isArray(payload.top3)) {
      cachedTop3 = payload.top3.map((u: any, idx: number) => ({
        userId: u.userId,
        rank: u.rank ?? (idx + 1),
        username: u.username,
        level: u.level ?? 1,
      }));
    }
  }
  // Never trust messages from clients as authority.
  // Redis should be ACL-protected and only trusted internal services should publish.
  applyModerationBusEvent(message.roomId, message.event as { type?: unknown; payload?: unknown });
  if (message.targetUserId) {
    rooms.sendToUserInRoom(message.roomId, message.targetUserId, message.event);
    return;
  }
  rooms.broadcast(message.roomId, message.event, message.origin);
});


server.listen(config.PORT, config.HOST, () => {
  logger.info({ port: config.PORT, host: config.HOST }, "SpawniX WebSocket server listening");
});

async function shutdown(signal: string) {
  logger.info({ signal }, "Shutting down");

  clearInterval(heartbeat);
  clearInterval(viewerBroadcast);
  clearInterval(chatStatePrune);

  // Drop this node's presence immediately rather than waiting for TTL expiry.
  for (const client of rooms.allClients()) {
    for (const roomId of client.rooms) await presence.remove(roomId, client.id);
  }

  for (const ws of wss.clients) {
    ws.close(1001, "Server shutting down");
  }

  wss.close();
  server.close();

  await bus.close();
  if (redis.status === "ready") {
    await redis.quit();
  }

  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
