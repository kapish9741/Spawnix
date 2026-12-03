/**
 * Leaderboard / XP benchmark at realistic scale against the real local Redis + Postgres.
 *
 *   npx tsx scripts/bench-leaderboard.ts [users=1000000] [awards=200000] [concurrency=500]
 *
 * Creates throwaway users (username prefix "lbbench_") and an isolated Redis namespace,
 * measures award throughput, read latency at deep ranks and write-behind flush time,
 * compares with the previous Postgres query pattern, then deletes everything it created.
 */
import { performance } from "node:perf_hooks";
import { Redis } from "ioredis";
import { prisma, XpAction } from "@repo/db";
import { LeaderboardService, XpEngine, XpFlusher, encodeCursor } from "@repo/xp-engine";
import { env } from "../src/config/env";

const USERS = Number(process.argv[2] ?? 1_000_000);
const AWARDS = Number(process.argv[3] ?? 200_000);
const CONCURRENCY = Number(process.argv[4] ?? 500);
const NS = "spawnix-bench";

function pct(sorted: number[], p: number) {
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}
function summary(label: string, samples: number[]) {
  const s = [...samples].sort((a, b) => a - b);
  console.log(`  ${label.padEnd(34)} p50 ${pct(s, 50).toFixed(2)}ms  p95 ${pct(s, 95).toFixed(2)}ms  p99 ${pct(s, 99).toFixed(2)}ms`);
}
async function timed<T>(fn: () => Promise<T>): Promise<[T, number]> {
  const t = performance.now();
  const r = await fn();
  return [r, performance.now() - t];
}

async function cleanup(redis: Redis) {
  let cursor = "0";
  do {
    const [next, keys] = await redis.scan(cursor, "MATCH", `${NS}:*`, "COUNT", 1000);
    cursor = next;
    if (keys.length) await redis.del(...keys);
  } while (cursor !== "0");
  const [deleted, ms] = await timed(() => prisma.$executeRawUnsafe(`DELETE FROM users WHERE username LIKE 'lbbench\\_%'`));
  // Reclaim the dead rows the benchmark leaves behind so repeated runs don't bloat the database.
  if (deleted > 0) for (const t of ["users", "profiles", "user_xp_logs"]) await prisma.$executeRawUnsafe(`VACUUM (ANALYZE) ${t}`);
  console.log(`cleanup: bench users + Redis namespace removed (${(ms / 1000).toFixed(1)}s)`);
}

