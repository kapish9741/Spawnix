import type { Redis } from "ioredis";
import type { PrismaClient, XpAction } from "@repo/db";
import { calculateLevelFromXp } from "@repo/common";

/**
 * XP engine shared by the API and the WebSocket gateway.
 *
 * Redis is the real-time source of truth for XP scores:
 *   {xp}:lb        ZSET   userId -> total XP (leaderboard; O(log n) rank/page)
 *   {xp}:pending   HASH   userId -> XP not yet written to Postgres
 *   {xp}:pendlog   HASH   "userId|ACTION" -> XP not yet logged (aggregated per flush window)
 *   {xp}:batch:<id>        pending deltas taken by an in-flight flush
 *   {xp}:flushing  SET    ids of in-flight flush batches
 *
 * An award is one Lua script (ZINCRBY + 2x HINCRBY): atomic, no lost updates, ~1 round trip.
 * Postgres is updated in bulk by the flusher (write-behind), so Postgres load is
 * O(active users per flush window), not O(awards).
 *
 * All keys share the {xp} hash tag so the scripts also run on Redis Cluster.
 */

export interface XpKeys {
  leaderboard: string;
  pending: string;
  pendingLog: string;
  flushing: string;
  batchPrefix: string;
}

export function xpKeys(namespace = "spawnix"): XpKeys {
  const base = `${namespace}:{xp}`;
  return {
    leaderboard: `${base}:lb`,
    pending: `${base}:pending`,
    pendingLog: `${base}:pendlog`,
    flushing: `${base}:flushing`,
    batchPrefix: `${base}:batch:`,
  };
}

