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

