import { Redis } from "ioredis";
import { prisma } from "@repo/db";
import { XpEngine } from "@repo/xp-engine";
import { env } from "../config/env";

/**
 * Dedicated Redis connection for XP/leaderboard traffic.
 * Reconnects with backoff (the leaderboard must survive Redis restarts) and fails fast
 * while disconnected instead of queueing, so callers can fall back to Postgres.
 */
export const xpRedis = new Redis(env.REDIS_URL, {
  // Connected by connectXpRedis() at server start, so importing this module (tests, scripts)
  // doesn't open a socket that keeps the process alive.
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
  retryStrategy: (attempt) => Math.min(attempt * 200, 5000),
});
xpRedis.on("error", (err: Error) => {
  console.warn(`[XP Redis] ${err.message}`);
});

export const xpEngine = new XpEngine({ redis: xpRedis, prisma });

export async function connectXpRedis(): Promise<void> {
  if (xpRedis.status !== "wait") return;
  await xpRedis.connect().catch((err: Error) => {
    // retryStrategy keeps trying in the background; XP falls back to Postgres meanwhile.
    console.warn(`[XP Redis] initial connect failed: ${err.message}`);
  });
}
