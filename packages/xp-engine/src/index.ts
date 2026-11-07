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

/** KEYS: lb, pending, pendlog. ARGV: userId, amount, logField. Returns new score, or nil if the member isn't seeded. */
const AWARD_LUA = `
if redis.call('ZSCORE', KEYS[1], ARGV[1]) == false then return false end
local s = redis.call('ZINCRBY', KEYS[1], ARGV[2], ARGV[1])
redis.call('HINCRBY', KEYS[2], ARGV[1], ARGV[2])
redis.call('HINCRBY', KEYS[3], ARGV[3], ARGV[2])
return s
`;

/**
 * Sets a member's score from Postgres + every not-yet-flushed delta.
 * KEYS: lb, pending, flushing. ARGV: userId, dbXp, mode ("NX" seed | "GT" resync), batchPrefix.
 */
const SYNC_LUA = `
local total = tonumber(ARGV[2]) + tonumber(redis.call('HGET', KEYS[2], ARGV[1]) or '0')
for _, id in ipairs(redis.call('SMEMBERS', KEYS[3])) do
  total = total + tonumber(redis.call('HGET', ARGV[4] .. id, ARGV[1]) or '0')
end
redis.call('ZADD', KEYS[1], ARGV[3], total, ARGV[1])
return redis.call('ZSCORE', KEYS[1], ARGV[1])
`;

/**
 * Atomically hands the current pending deltas to a new flush batch.
 * KEYS: pending, pendlog, flushing. ARGV: batchPrefix, batchId. Returns 1 if a batch was created.
 */
const ROTATE_LUA = `
local hasXp = redis.call('EXISTS', KEYS[1]) == 1
local hasLog = redis.call('EXISTS', KEYS[2]) == 1
if not hasXp and not hasLog then return 0 end
if hasXp then redis.call('RENAME', KEYS[1], ARGV[1] .. ARGV[2]) end
if hasLog then redis.call('RENAME', KEYS[2], ARGV[1] .. ARGV[2] .. ':log') end
redis.call('SADD', KEYS[3], ARGV[2])
return 1
`;

export interface XpAwardResult {
  userId: string;
  xpAwarded: number;
  newXp: number;
  oldLevel: number;
  currentLevel: number;
  leveledUp: boolean;
  /** Where the award was applied. "postgres" = Redis unavailable, direct write fallback. */
  appliedVia: "redis" | "postgres";
}

