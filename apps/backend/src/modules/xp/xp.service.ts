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

