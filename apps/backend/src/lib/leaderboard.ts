import crypto from "node:crypto";
import { prisma } from "@repo/db";
import { LeaderboardService, XpFlusher } from "@repo/xp-engine";
import { env } from "../config/env";
import { redisBus } from "./redis";
import { connectXpRedis, xpEngine, xpRedis } from "./xp";

export const leaderboard = new LeaderboardService({ redis: xpRedis, prisma, engine: xpEngine });

export const xpFlusher = new XpFlusher({
  redis: xpRedis,
  prisma,
  engine: xpEngine,
  intervalMs: env.XP_FLUSH_INTERVAL_MS,
  onError: (err) => console.warn("[XP Flusher] flush failed, batch kept for retry:", err instanceof Error ? err.message : err),
});

/** Key read by ws-backend for chat "top rank" badges. */
const TOP3_CACHE_KEY = "spawnix:leaderboard:top3";
const TOP3_LOCK_KEY = "spawnix:{xp}:top3:lock";
const TOP3_FP_KEY = "spawnix:{xp}:top3:fp";

/**
 * Broadcasts `leaderboard.top_updated` when the top 3 changes. Runs on a fixed cadence on
 * one node (lock), so the cost is constant no matter how many XP awards happen per second.
 */
class Top3Broadcaster {
  private timer: NodeJS.Timeout | null = null;
  private readonly nodeId = crypto.randomUUID();

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), env.LEADERBOARD_TOP3_INTERVAL_MS);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private async tick() {
    try {
      if (xpRedis.status !== "ready") return;
      const locked = await xpRedis.set(TOP3_LOCK_KEY, this.nodeId, "PX", Math.max(250, env.LEADERBOARD_TOP3_INTERVAL_MS - 50), "NX");
      if (locked !== "OK") return;
      const top3 = await leaderboard.getTop(3);
      const fp = top3.map((u) => `${u.userId}:${u.xp}`).join("|");
      // Refresh the cache every tick (it has a TTL); broadcast only when the top 3 changed.
      const [, [, prev]] = (await xpRedis
        .multi()
        .set(TOP3_CACHE_KEY, JSON.stringify(top3), "EX", 300)
        .getset(TOP3_FP_KEY, fp)
        .exec()) as [unknown, [unknown, string | null]];
      if (prev === fp) return;
      await redisBus.publish({ roomId: "global", event: { type: "leaderboard.top_updated", payload: { top3 } } });
    } catch (err) {
      console.warn("[Leaderboard] top-3 broadcast tick failed:", err instanceof Error ? err.message : err);
    }
  }
}

export const top3Broadcaster = new Top3Broadcaster();

export async function startLeaderboardBackground(): Promise<void> {
  await connectXpRedis();
  void leaderboard
    .rebuildIfNeeded((m) => console.log(m))
    .catch((err) => console.warn("[Leaderboard] rebuild failed:", err instanceof Error ? err.message : err));
  xpFlusher.start();
  top3Broadcaster.start();
}

export async function stopLeaderboardBackground(): Promise<void> {
  top3Broadcaster.stop();
  await xpFlusher.stop(); // final flush of buffered XP
}
