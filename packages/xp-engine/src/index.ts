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

export interface XpEngineOptions {
  redis: Redis;
  prisma: PrismaClient;
  namespace?: string;
}

const MAX_RESYNC_BACKLOG = 100_000;

export class XpEngine {
  readonly keys: XpKeys;
  private readonly redis: Redis;
  private readonly prisma: PrismaClient;
  /** Users awarded via the Postgres fallback while Redis was down; their scores are re-synced later. */
  private readonly resyncBacklog = new Set<string>();

  constructor(opts: XpEngineOptions) {
    this.redis = opts.redis;
    this.prisma = opts.prisma;
    this.keys = xpKeys(opts.namespace);
  }

  get redisReady(): boolean {
    return this.redis.status === "ready";
  }

  async award(userId: string, amount: number, action: XpAction): Promise<XpAwardResult> {
    const xpAwarded = Math.max(0, Math.floor(amount));
    if (xpAwarded === 0) {
      const current = (await this.score(userId)) ?? 0;
      const level = calculateLevelFromXp(current);
      return { userId, xpAwarded, newXp: current, oldLevel: level, currentLevel: level, leveledUp: false, appliedVia: "redis" };
    }

    // Only fall back when Redis is known to be down *before* sending: if a command fails
    // mid-flight it may already have been applied, and applying it again in Postgres would
    // double-count. Dropping one award is the safer failure.
    if (!this.redisReady) return this.awardViaPostgres(userId, xpAwarded, action);

    if (this.resyncBacklog.size) void this.drainResyncBacklog();

    let raw = await this.runAward(userId, xpAwarded, action);
    if (raw === null) {
      await this.seed(userId);
      raw = await this.runAward(userId, xpAwarded, action);
      if (raw === null) throw new Error(`XP member ${userId} could not be seeded`);
    }

    const newXp = Math.round(Number(raw));
    const oldLevel = calculateLevelFromXp(newXp - xpAwarded);
    const currentLevel = calculateLevelFromXp(newXp);
    return { userId, xpAwarded, newXp, oldLevel, currentLevel, leveledUp: currentLevel > oldLevel, appliedVia: "redis" };
  }

  /** Current XP from Redis (includes unflushed deltas), falling back to Postgres. */
  async score(userId: string): Promise<number | null> {
    if (this.redisReady) {
      const s = await this.redis.zscore(this.keys.leaderboard, userId);
      if (s !== null) return Math.round(Number(s));
    }
    const profile = await this.prisma.profile.findUnique({ where: { userId }, select: { xp: true } });
    return profile?.xp ?? null;
  }

  /** Adds a member (e.g. at registration) without touching an existing score. */
  async ensureMember(userId: string, xp = 0): Promise<void> {
    if (!this.redisReady) return;
    await this.redis.zadd(this.keys.leaderboard, "NX", xp, userId);
  }

  /** Seeds a missing member from Postgres + unflushed deltas. Creates the profile if needed. */
  async seed(userId: string): Promise<void> {
    let profile = await this.prisma.profile.findUnique({ where: { userId }, select: { xp: true } });
    if (!profile) {
      const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { username: true } });
      if (!user) throw new Error(`User ${userId} not found`);
      profile = await this.prisma.profile.upsert({
        where: { userId },
        create: { userId, displayName: user.username },
        update: {},
        select: { xp: true },
      });
    }
    await this.sync(userId, profile.xp, "NX");
  }

  /** Atomically moves pending deltas into a new flush batch. Returns the batch id, or null if nothing pending. */
  async rotatePending(batchId: string): Promise<string | null> {
    const k = this.keys;
    const created = await this.redis.eval(ROTATE_LUA, 3, k.pending, k.pendingLog, k.flushing, k.batchPrefix, batchId);
    return created === 1 ? batchId : null;
  }

  private async sync(userId: string, dbXp: number, mode: "NX" | "GT"): Promise<void> {
    const k = this.keys;
    await this.redis.eval(SYNC_LUA, 3, k.leaderboard, k.pending, k.flushing, userId, String(dbXp), mode, k.batchPrefix);
  }

  private async runAward(userId: string, amount: number, action: XpAction): Promise<string | null> {
    const k = this.keys;
    const res = await this.redis.eval(AWARD_LUA, 3, k.leaderboard, k.pending, k.pendingLog, userId, String(amount), `${userId}|${action}`);
    return res === null ? null : String(res);
  }

  /** Redis-down path: atomic increment straight in Postgres (no read-modify-write). */
  private async awardViaPostgres(userId: string, xpAwarded: number, action: XpAction): Promise<XpAwardResult> {
    const profile = await this.prisma.$transaction(async (tx) => {
      await tx.userXpLog.create({ data: { userId, amount: xpAwarded, action } });
      const updated = await tx.profile.update({ where: { userId }, data: { xp: { increment: xpAwarded } } });
      const level = calculateLevelFromXp(updated.xp);
      if (level !== updated.level) await tx.profile.update({ where: { userId }, data: { level } });
      return updated;
    });
    if (this.resyncBacklog.size < MAX_RESYNC_BACKLOG) this.resyncBacklog.add(userId);
    const oldLevel = calculateLevelFromXp(profile.xp - xpAwarded);
    const currentLevel = calculateLevelFromXp(profile.xp);
    return { userId, xpAwarded, newXp: profile.xp, oldLevel, currentLevel, leveledUp: currentLevel > oldLevel, appliedVia: "postgres" };
  }

  /** After an outage, raise Redis scores to include awards written straight to Postgres. */
  private draining = false;
  async drainResyncBacklog(): Promise<void> {
    if (this.draining || !this.redisReady) return;
    this.draining = true;
    try {
      const ids = Array.from(this.resyncBacklog).slice(0, 1000);
      const rows = await this.prisma.profile.findMany({ where: { userId: { in: ids } }, select: { userId: true, xp: true } });
      for (const r of rows) await this.sync(r.userId, r.xp, "GT");
      for (const id of ids) this.resyncBacklog.delete(id);
    } finally {
      this.draining = false;
    }
  }
}
export { XpFlusher, type FlushStats, type XpFlusherOptions } from "./flusher";
export { LeaderboardService, encodeCursor, decodeCursor, type LeaderboardPage, type UserRank } from "./leaderboard";
