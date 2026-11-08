import crypto from "node:crypto";
import type { Redis } from "ioredis";
import type { PrismaClient } from "@repo/db";
import { calculateLevelFromXp, getLevelTitle, type LeaderboardEntryDto } from "@repo/common";
import type { XpEngine } from "./index";

/**
 * Leaderboard reads served from the Redis ZSET maintained by XpEngine.
 *
 *  - page:   ZREVRANGE offset..offset+n  -> O(log N + n), independent of how deep you page
 *  - rank:   ZREVRANK                    -> O(log N)
 *  - total:  ZCARD                       -> O(1)
 *  - names/avatars come from a per-user "card" cache (MGET), refilled from Postgres in one query
 *  - hot pages (top 1000 ranks) are additionally memoized per node for ~1s
 *
 * Ties: equal XP is ordered by userId descending (Redis' reverse-lexicographic order);
 * the Postgres fallback uses the same ordering.
 */

export interface LeaderboardPage {
  users: LeaderboardEntryDto[];
  nextCursor: string | null;
  hasMore: boolean;
  totalUsers: number;
  source: "redis" | "postgres";
}

export interface UserRank {
  rank: number | null;
  xp: number;
  level: number;
  around: LeaderboardEntryDto[];
  totalUsers: number;
}

interface Card {
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

const CARD_TTL_SECONDS = 6 * 60 * 60;
const HOT_RANKS = 1000;
const MEMO_TTL_MS = 1000;
const MEMO_MAX = 500;
const REBUILD_BATCH = 10_000;

export function encodeCursor(offset: number): string {
  return `o${offset}`;
}

/** Opaque cursor: "o<offset>". Anything else starts from the top. */
export function decodeCursor(cursor?: string | null): number {
  const m = cursor ? /^o(\d{1,9})$/.exec(cursor) : null;
  return m ? Number.parseInt(m[1], 10) : 0;
}

export interface LeaderboardServiceOptions {
  redis: Redis;
  prisma: PrismaClient;
  engine: XpEngine;
  namespace?: string;
}

export class LeaderboardService {
  private readonly cardPrefix: string;
  private readonly readyKey: string;
  private readonly rebuildLockKey: string;
  private readonly memo = new Map<string, { at: number; value: unknown }>();
  private readyCache: { at: number; ready: boolean } | null = null;
  private fallbackCount: { at: number; value: number } | null = null;

  constructor(private readonly opts: LeaderboardServiceOptions) {
    const ns = opts.namespace ?? "spawnix";
    this.cardPrefix = `${ns}:{lbcard}:`;
    this.readyKey = `${opts.engine.keys.leaderboard}:ready`;
    this.rebuildLockKey = `${opts.engine.keys.leaderboard}:rebuild-lock`;
  }

  private get lb() {
    return this.opts.engine.keys.leaderboard;
  }

  /** Redis can serve reads only when it's up and the ZSET has been fully built from Postgres. */
  async redisServesReads(): Promise<boolean> {
    if (this.opts.redis.status !== "ready") return false;
    const now = Date.now();
    if (this.readyCache && now - this.readyCache.at < 5000) return this.readyCache.ready;
    try {
      const ready = (await this.opts.redis.exists(this.readyKey)) === 1;
      this.readyCache = { at: now, ready };
      return ready;
    } catch {
      return false;
    }
  }

  async getPage(cursor: string | undefined, limit: number): Promise<LeaderboardPage> {
    const take = Math.min(Math.max(1, Math.floor(limit) || 20), 100);
    const offset = decodeCursor(cursor);
    const memoKey = `page:${offset}:${take}`;
    if (offset < HOT_RANKS) {
      const hit = this.memoGet<LeaderboardPage>(memoKey);
      if (hit) return hit;
    }

    let page: LeaderboardPage;
    if (await this.redisServesReads()) {
      const [raw, total] = await Promise.all([
        this.opts.redis.zrevrange(this.lb, offset, offset + take, "WITHSCORES"), // one extra -> hasMore
        this.opts.redis.zcard(this.lb),
      ]);
      const pairs: Array<[string, number]> = [];
      for (let i = 0; i < raw.length; i += 2) pairs.push([raw[i], Math.round(Number(raw[i + 1]))]);
      const hasMore = pairs.length > take;
      const users = await this.hydrate(pairs.slice(0, take), offset + 1);
      page = { users, hasMore, nextCursor: hasMore ? encodeCursor(offset + take) : null, totalUsers: total, source: "redis" };
    } else {
      page = await this.pageFromPostgres(offset, take);
    }

    if (offset < HOT_RANKS) this.memoSet(memoKey, page);
    return page;
  }

  async getTop(n = 3): Promise<LeaderboardEntryDto[]> {
    const page = await this.getPage(undefined, Math.max(n, 3));
    return page.users.slice(0, n);
  }

  /** The caller's rank and neighbours: findable in O(log N) even at rank 700,000. */
  async getRank(userId: string, radius = 2): Promise<UserRank> {
    if (await this.redisServesReads()) {
      const [rank, score, total] = await Promise.all([
        this.opts.redis.zrevrank(this.lb, userId),
        this.opts.redis.zscore(this.lb, userId),
        this.opts.redis.zcard(this.lb),
      ]);
      const xp = score === null ? 0 : Math.round(Number(score));
      if (rank === null) return { rank: null, xp, level: calculateLevelFromXp(xp), around: [], totalUsers: total };
      const start = Math.max(0, rank - radius);
      const raw = await this.opts.redis.zrevrange(this.lb, start, rank + radius, "WITHSCORES");
      const pairs: Array<[string, number]> = [];
      for (let i = 0; i < raw.length; i += 2) pairs.push([raw[i], Math.round(Number(raw[i + 1]))]);
      return { rank: rank + 1, xp, level: calculateLevelFromXp(xp), around: await this.hydrate(pairs, start + 1), totalUsers: total };
    }

    const profile = await this.opts.prisma.profile.findUnique({ where: { userId }, select: { xp: true } });
    const xp = profile?.xp ?? 0;
    const totalUsers = await this.countFromPostgres();
    if (!profile) return { rank: null, xp, level: 1, around: [], totalUsers };
    const higher = await this.opts.prisma.profile.count({
      where: { OR: [{ xp: { gt: xp } }, { xp, userId: { gt: userId } }] },
    });
    const page = await this.pageFromPostgres(Math.max(0, higher - radius), radius * 2 + 1);
    return { rank: higher + 1, xp, level: calculateLevelFromXp(xp), around: page.users, totalUsers };
  }

  /** Call when a user's display name/avatar changes. */
  async invalidateCard(userId: string): Promise<void> {
    this.memo.clear();
    if (this.opts.redis.status !== "ready") return;
    await this.opts.redis.del(this.cardPrefix + userId);
  }

  async removeUser(userId: string): Promise<void> {
    if (this.opts.redis.status !== "ready") return;
    await this.opts.redis.multi().zrem(this.lb, userId).del(this.cardPrefix + userId).exec();
  }

  /**
   * Builds the ZSET from Postgres if it isn't marked ready (first deploy, or Redis lost its data).
   * ZADD NX keeps members already seeded by live awards (their score includes unflushed XP).
   * Streams by userId cursor in batches; one node does it (lock).
   */
  async rebuildIfNeeded(log: (msg: string) => void = () => {}): Promise<boolean> {
    const { redis, prisma } = this.opts;
    if (redis.status !== "ready" || (await redis.exists(this.readyKey)) === 1) return false;
    const token = crypto.randomUUID();
    if ((await redis.set(this.rebuildLockKey, token, "PX", 15 * 60 * 1000, "NX")) !== "OK") return false;
    try {
      let after: string | undefined;
      let total = 0;
      const started = Date.now();
      for (;;) {
        const rows = await prisma.profile.findMany({
          select: { userId: true, xp: true },
          orderBy: { userId: "asc" },
          take: REBUILD_BATCH,
          ...(after ? { cursor: { userId: after }, skip: 1 } : {}),
        });
        if (!rows.length) break;
        const args: Array<string | number> = [];
        for (const r of rows) args.push(r.xp, r.userId);
        await redis.zadd(this.lb, "NX", ...args);
        total += rows.length;
        after = rows[rows.length - 1].userId;
        if (rows.length < REBUILD_BATCH) break;
      }
      await redis.set(this.readyKey, new Date().toISOString());
      this.readyCache = null;
      log(`[Leaderboard] rebuilt from Postgres: ${total} users in ${Date.now() - started}ms`);
      return true;
    } finally {
      await redis.eval('if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) else return 0 end', 1, this.rebuildLockKey, token);
    }
  }

  // ── internals ─────────────────────────────────────────────────────────────

  private async hydrate(pairs: Array<[string, number]>, firstRank: number): Promise<LeaderboardEntryDto[]> {
    if (!pairs.length) return [];
    const ids = pairs.map(([id]) => id);
    const cards = await this.loadCards(ids);
    const out: LeaderboardEntryDto[] = [];
    const missing: string[] = [];
    pairs.forEach(([userId, xp], i) => {
      const card = cards.get(userId);
      if (!card) {
        missing.push(userId);
        return;
      }
      const level = calculateLevelFromXp(xp);
      out.push({
        rank: firstRank + i,
        userId,
        username: card.username,
        displayName: card.displayName,
        avatarUrl: card.avatarUrl,
        level,
        xp,
        title: getLevelTitle(level),
      });
    });
    // Members whose user no longer exists: drop them so they stop occupying ranks.
    if (missing.length) void Promise.all(missing.map((id) => this.removeUser(id))).catch(() => {});
    return out;
  }

  private async loadCards(ids: string[]): Promise<Map<string, Card>> {
    const result = new Map<string, Card>();
    let misses = ids;
    if (this.opts.redis.status === "ready") {
      const raw = await this.opts.redis.mget(ids.map((id) => this.cardPrefix + id));
      misses = [];
      raw.forEach((v, i) => {
        if (v) result.set(ids[i], JSON.parse(v) as Card);
        else misses.push(ids[i]);
      });
    }
    if (!misses.length) return result;

    const users = await this.opts.prisma.user.findMany({
      where: { id: { in: misses }, status: { not: "BANNED" } },
      select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } },
    });
    const pipeline = this.opts.redis.status === "ready" ? this.opts.redis.pipeline() : null;
    for (const u of users) {
      const card: Card = { username: u.username, displayName: u.profile?.displayName || u.username, avatarUrl: u.profile?.avatarUrl ?? null };
      result.set(u.id, card);
      pipeline?.set(this.cardPrefix + u.id, JSON.stringify(card), "EX", CARD_TTL_SECONDS);
    }
    await pipeline?.exec();
    return result;
  }

  private async pageFromPostgres(offset: number, take: number): Promise<LeaderboardPage> {
    const [rows, totalUsers] = await Promise.all([
      this.opts.prisma.profile.findMany({
        orderBy: [{ xp: "desc" }, { userId: "desc" }],
        skip: offset,
        take: take + 1,
        select: { userId: true, xp: true, displayName: true, avatarUrl: true, user: { select: { username: true } } },
      }),
      this.countFromPostgres(),
    ]);
    const hasMore = rows.length > take;
    const users = rows.slice(0, take).map((p, i) => {
      const level = calculateLevelFromXp(p.xp);
      return {
        rank: offset + i + 1,
        userId: p.userId,
        username: p.user.username,
        displayName: p.displayName || p.user.username,
        avatarUrl: p.avatarUrl,
        level,
        xp: p.xp,
        title: getLevelTitle(level),
      };
    });
    return { users, hasMore, nextCursor: hasMore ? encodeCursor(offset + take) : null, totalUsers, source: "postgres" };
  }

  /** COUNT(*) over a million rows is expensive; cache it in the fallback path. */
  private async countFromPostgres(): Promise<number> {
    const now = Date.now();
    if (this.fallbackCount && now - this.fallbackCount.at < 30_000) return this.fallbackCount.value;
    const value = await this.opts.prisma.profile.count();
    this.fallbackCount = { at: now, value };
    return value;
  }

  private memoGet<T>(key: string): T | null {
    const hit = this.memo.get(key);
    if (!hit) return null;
    if (Date.now() - hit.at > MEMO_TTL_MS) {
      this.memo.delete(key);
      return null;
    }
    return hit.value as T;
  }

  private memoSet(key: string, value: unknown) {
    if (this.memo.size >= MEMO_MAX) this.memo.clear();
    this.memo.set(key, { at: Date.now(), value });
  }
}
