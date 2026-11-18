import { prisma } from "@repo/db";
import { parseChannelRoomId } from "@repo/common";
import type { AuthUser } from "./types.js";

// Per-node caches. Bans/timeouts/moderator changes arrive over the bus (see applyModerationBusEvent),
// so the TTL only bounds staleness if an event is missed.
const CACHE_TTL_MS = 30_000;
const CACHE_MAX = 50_000;

export interface Restriction {
  type: "BAN" | "TIMEOUT";
  /** Epoch ms; null = permanent. */
  expiresAt: number | null;
}

const restrictionCache = new Map<string, { value: Restriction | null; at: number }>();
const channelModCache = new Map<string, { ok: boolean; at: number }>();

function remember<E extends { at: number }>(map: Map<string, E>, key: string, entry: Omit<E, "at">) {
  if (map.size > CACHE_MAX) map.clear();
  map.set(key, { ...entry, at: Date.now() } as E);
}

export function isPlatformModerator(user: Pick<AuthUser, "roles">): boolean {
  return user.roles.includes("moderator") || user.roles.includes("admin");
}

async function isChannelModerator(channelOwnerId: string, userId: string): Promise<boolean> {
  const key = `${channelOwnerId}:${userId}`;
  const hit = channelModCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.ok;
  const row = await prisma.channelModerator.findUnique({
    where: { channelOwnerId_userId: { channelOwnerId, userId } },
    select: { id: true },
  });
  remember(channelModCache, key, { ok: row !== null });
  return row !== null;
}

/** Channel owner, a moderator they appointed, or a platform moderator/admin. */
export async function canModerateRoom(user: AuthUser, roomId: string): Promise<boolean> {
  if (user.isGuest) return false;
  if (isPlatformModerator(user)) return true;
  const ownerId = parseChannelRoomId(roomId);
  if (!ownerId) return false;
  return ownerId === user.id || isChannelModerator(ownerId, user.id);
}

/**
 * Whether `actor` may ban/timeout `targetUserId` in `roomId`. Nobody can act on themselves, the
 * channel owner, or platform staff; channel moderators can't act on each other (only the owner can).
 */
export async function moderationTargetError(actor: AuthUser, roomId: string, targetUserId: string): Promise<string | null> {
  if (targetUserId === actor.id) return "You can't moderate yourself";
  const ownerId = parseChannelRoomId(roomId);
  if (ownerId && targetUserId === ownerId) return "You can't moderate the channel owner";

  const target = await prisma.user.findUnique({ where: { id: targetUserId }, select: { role: true } });
  if (!target) return "User not found";
  if (target.role === "MODERATOR" || target.role === "ADMIN") {
    return isPlatformModerator(actor) ? null : "You can't moderate platform staff";
  }
  if (ownerId && actor.id !== ownerId && !isPlatformModerator(actor) && (await isChannelModerator(ownerId, targetUserId))) {
    return "Only the channel owner can moderate other moderators";
  }
  return null;
}

/** The user's active ban/timeout in this room, or null. */
export async function activeRestriction(roomId: string, userId: string): Promise<Restriction | null> {
  const key = `${roomId}:${userId}`;
  const hit = restrictionCache.get(key);
  let value: Restriction | null;
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    value = hit.value;
  } else {
    const row = await prisma.chatRestriction.findUnique({
      where: { roomId_userId: { roomId, userId } },
      select: { type: true, expiresAt: true },
    });
    value = row ? { type: row.type === "BAN" ? "BAN" : "TIMEOUT", expiresAt: row.expiresAt?.getTime() ?? null } : null;
    remember(restrictionCache, key, { value });
  }
  if (value && value.expiresAt !== null && value.expiresAt <= Date.now()) return null;
  return value;
}

export function restrictionMessage(r: Restriction): string {
  if (r.type === "BAN") return "You are banned from this chat";
  const seconds = Math.max(1, Math.ceil(((r.expiresAt ?? Date.now()) - Date.now()) / 1000));
  const human = seconds >= 3600 ? `${Math.ceil(seconds / 3600)}h` : seconds >= 60 ? `${Math.ceil(seconds / 60)}m` : `${seconds}s`;
  return `You are timed out for ${human}`;
}

/** Persists a ban/timeout and its audit-log entry. Returns the restriction to broadcast. */
export async function restrictUser(
  actor: AuthUser,
  roomId: string,
  targetUserId: string,
  type: "BAN" | "TIMEOUT",
  durationSeconds?: number,
  reason?: string
): Promise<Restriction> {
  const expiresAt = type === "TIMEOUT" && durationSeconds ? new Date(Date.now() + durationSeconds * 1000) : null;
  await prisma.$transaction([
    prisma.chatRestriction.upsert({
      where: { roomId_userId: { roomId, userId: targetUserId } },
      create: { roomId, userId: targetUserId, type, expiresAt, reason, createdById: actor.id },
      update: { type, expiresAt, reason, createdById: actor.id, createdAt: new Date() },
    }),
    prisma.moderationAction.create({
      data: { moderatorId: actor.id, targetUserId, roomId, action: type, reason, durationSeconds: durationSeconds ?? null },
    }),
  ]);
  const restriction: Restriction = { type, expiresAt: expiresAt?.getTime() ?? null };
  remember(restrictionCache, `${roomId}:${targetUserId}`, { value: restriction });
  return restriction;
}

export async function liftRestriction(actor: AuthUser, roomId: string, targetUserId: string): Promise<boolean> {
  const removed = await prisma.chatRestriction.deleteMany({ where: { roomId, userId: targetUserId } });
  remember(restrictionCache, `${roomId}:${targetUserId}`, { value: null });
  if (removed.count === 0) return false;
  await prisma.moderationAction.create({
    data: { moderatorId: actor.id, targetUserId, roomId, action: "UNBAN" },
  });
  return true;
}

export async function deleteMessage(actor: AuthUser, roomId: string, messageId: string): Promise<string | null> {
  const msg = await prisma.chatMessage.findFirst({
    where: { id: messageId, roomId, isDeleted: false },
    select: { userId: true },
  });
  if (!msg) return null;
  await prisma.$transaction([
    prisma.chatMessage.update({ where: { id: messageId }, data: { isDeleted: true, deletedAt: new Date() } }),
    prisma.moderationAction.create({
      data: { moderatorId: actor.id, targetUserId: msg.userId, roomId, action: "DELETE_MESSAGE", reason: messageId },
    }),
  ]);
  return msg.userId;
}

/** Keeps this node's caches in step with moderation changes made on other nodes or via the REST API. */
export function applyModerationBusEvent(roomId: string, event: { type?: unknown; payload?: any }): void {
  const p = event.payload;
  if (!p || typeof p.userId !== "string") return;
  switch (event.type) {
    case "chat.user_banned":
    case "chat.user_timed_out":
      remember(restrictionCache, `${roomId}:${p.userId}`, {
        value: {
          type: event.type === "chat.user_banned" ? "BAN" : "TIMEOUT",
          expiresAt: typeof p.expiresAt === "number" ? p.expiresAt : null,
        },
      });
      return;
    case "chat.user_unbanned":
      remember(restrictionCache, `${roomId}:${p.userId}`, { value: null });
      return;
    case "chat.moderators_updated": {
      const ownerId = parseChannelRoomId(roomId);
      if (ownerId) remember(channelModCache, `${ownerId}:${p.userId}`, { ok: Boolean(p.isModerator) });
      return;
    }
  }
}
