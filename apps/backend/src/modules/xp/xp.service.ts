import { prisma, XpAction } from "@repo/db";
import {
  calculateLevelFromXp,
  calculateLevelProgress,
  getLevelTitle,
  type UserLevelProgress,
  type LeaderboardEntryDto,
  type PaginatedLeaderboardResponse,
} from "@repo/common";
import { NotFoundError } from "@repo/backend-common";
import type { UserRank } from "@repo/xp-engine";
import { xpEngine } from "../../lib/xp";
import { leaderboard } from "../../lib/leaderboard";

export interface AwardXpResult {
  userId: string;
  newXp: number;
  currentLevel: number;
  oldLevel: number;
  leveledUp: boolean;
  xpAwarded: number;
  action: XpAction;
  progress: UserLevelProgress;
}

export interface UserLevelInfo {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  progress: UserLevelProgress;
  stats: {
    totalXp: number;
    watchXp: number;
    chatXp: number;
    bonusXp: number;
  };
  recentLogs: Array<{
    id: string;
    amount: number;
    action: XpAction;
    metadata?: unknown;
    createdAt: Date;
  }>;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  level: number;
  xp: number;
  title: string;
}

export class XpService {
  /**
   * Award XP to a user and automatically compute level progression.
   */
  async awardXp(
    userId: string,
    amount: number,
    action: XpAction,
    _metadata?: Record<string, unknown>
  ): Promise<AwardXpResult> {
    // One atomic Redis script (no read-modify-write, no lost updates). Postgres is updated in
    // bulk by the write-behind flusher, and the top-3 broadcaster runs on its own cadence,
    // so an award costs no database round trips. Per-award metadata is not kept: XP logs are
    // aggregated per user+action per flush window.
    const r = await xpEngine.award(userId, amount, action);
    return {
      userId,
      newXp: r.newXp,
      currentLevel: r.currentLevel,
      oldLevel: r.oldLevel,
      leveledUp: r.leveledUp,
      xpAwarded: r.xpAwarded,
      action,
      progress: calculateLevelProgress(r.newXp),
    };
  }

  /**
   * Fetch full level info, XP statistics breakdown, and recent history for a user.
   */
  async getUserLevelInfo(userId: string): Promise<UserLevelInfo> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });

    if (!user) {
      throw new NotFoundError("User not found");
    }

    // Redis score includes XP not yet flushed to Postgres.
    const currentXp = (await xpEngine.score(userId)) ?? user.profile?.xp ?? 0;
    const progress = calculateLevelProgress(currentXp);

    // Group XP by action
    const [watchXpSum, chatXpSum, bonusXpSum, recentLogs] = await Promise.all([
      prisma.userXpLog.aggregate({
        where: { userId, action: XpAction.WATCH_TIME },
        _sum: { amount: true },
      }),
      prisma.userXpLog.aggregate({
        where: { userId, action: XpAction.CHAT_MESSAGE },
        _sum: { amount: true },
      }),
      prisma.userXpLog.aggregate({
        where: { userId, action: XpAction.BONUS },
        _sum: { amount: true },
      }),
      prisma.userXpLog.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
    ]);

    return {
      userId: user.id,
      username: user.username,
      displayName: user.profile?.displayName || user.username,
      avatarUrl: user.profile?.avatarUrl,
      progress,
      stats: {
        totalXp: currentXp,
        watchXp: watchXpSum._sum.amount ?? 0,
        chatXp: chatXpSum._sum.amount ?? 0,
        bonusXp: bonusXpSum._sum.amount ?? 0,
      },
      recentLogs: recentLogs.map((log) => ({
        id: log.id,
        amount: log.amount,
        action: log.action,
        metadata: log.metadata,
        createdAt: log.createdAt,
      })),
    };
  }

  /** Top-N leaderboard (legacy limit-based). */
  async getLeaderboard(limit = 25): Promise<LeaderboardEntry[]> {
    const page = await leaderboard.getPage(undefined, Math.min(Math.max(1, limit), 100));
    return page.users;
  }

  /** Current Top 3 for widgets and live badges (Redis, ~1s fresh). */
  async getTop3(): Promise<LeaderboardEntryDto[]> {
    return leaderboard.getTop(3);
  }

  async getCachedTop3(): Promise<LeaderboardEntryDto[]> {
    return leaderboard.getTop(3);
  }

  /** Cursor pagination over the Redis ZSET: cost is the same at rank 10 or rank 900,000. */
  async getPaginatedLeaderboard(cursor?: string, limit = 20): Promise<PaginatedLeaderboardResponse> {
    const take = Math.min(Math.max(1, limit), 50);
    const [page, top3] = await Promise.all([leaderboard.getPage(cursor, take), leaderboard.getTop(3)]);
    return {
      users: page.users,
      nextCursor: page.nextCursor,
      hasMore: page.hasMore,
      top3,
      totalUsers: page.totalUsers,
    };
  }

  /** The caller's own rank and neighbours. */
  async getMyRank(userId: string): Promise<UserRank> {
    return leaderboard.getRank(userId);
  }
}

export const xpService = new XpService();

