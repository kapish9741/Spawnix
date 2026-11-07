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

