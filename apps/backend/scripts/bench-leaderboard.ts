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

async function main() {
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
  await new Promise<void>((r) => redis.once("ready", () => r()));
  const engine = new XpEngine({ redis, prisma, namespace: NS });
  const board = new LeaderboardService({ redis, prisma, engine, namespace: NS });
  const flusher = new XpFlusher({ redis, prisma, engine, intervalMs: 60_000 });

  await cleanup(redis);
  try {
    console.log(`\n== Seeding ${USERS.toLocaleString()} users in Postgres`);
    const [, seedMs] = await timed(() =>
      prisma.$executeRawUnsafe(`
        WITH u AS (
          INSERT INTO users (id, email, username, "passwordHash", "updatedAt")
          SELECT gen_random_uuid()::text, 'lbbench_' || g || '@example.com', 'lbbench_' || g, 'x', NOW()
          FROM generate_series(1, ${USERS}) g
          RETURNING id, username
        )
        INSERT INTO profiles (id, "userId", "displayName", xp, level, "updatedAt")
        SELECT gen_random_uuid()::text, id, username, floor(random() * 100000)::int, 1, NOW() FROM u`)
    );
    console.log(`  inserted in ${(seedMs / 1000).toFixed(1)}s`);
    // Production tables have current planner statistics; give the bench data the same.
    await prisma.$executeRawUnsafe("ANALYZE users");
    await prisma.$executeRawUnsafe("ANALYZE profiles");
    const benchIds = (await prisma.$queryRawUnsafe<Array<{ userId: string }>>(
      `SELECT p."userId" FROM profiles p JOIN users u ON u.id = p."userId" WHERE u.username LIKE 'lbbench\\_%'`
    )).map((r) => r.userId);

    console.log(`\n== Building Redis leaderboard from Postgres`);
    const [, rebuildMs] = await timed(() => board.rebuildIfNeeded());
    const members = await redis.zcard(engine.keys.leaderboard);
    const mem = Number(await redis.call("MEMORY", "USAGE", engine.keys.leaderboard, "SAMPLES", "0"));
    console.log(`  ${members.toLocaleString()} members in ${(rebuildMs / 1000).toFixed(1)}s, ZSET memory ${(mem / 1024 / 1024).toFixed(1)} MB`);

    console.log(`\n== ${AWARDS.toLocaleString()} XP awards, ${CONCURRENCY} concurrent`);
    const lat: number[] = [];
    let issued = 0;
    let totalXp = 0;
    const t0 = performance.now();
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (issued < AWARDS) {
          issued++;
          const id = benchIds[Math.floor(Math.random() * benchIds.length)];
          const amount = 1 + Math.floor(Math.random() * 10);
          totalXp += amount;
          const s = performance.now();
          await engine.award(id, amount, XpAction.WATCH_TIME);
          lat.push(performance.now() - s);
        }
      })
    );
    const awardSecs = (performance.now() - t0) / 1000;
    console.log(`  ${Math.round(AWARDS / awardSecs).toLocaleString()} awards/s from ONE Node process (${awardSecs.toFixed(1)}s)`);
    summary("award latency", lat);

    console.log(`\n== Reads (memo bypassed: offsets >= 1000)`);
    for (const offset of [1_000, Math.floor(members / 2), members - 25]) {
      const samples: number[] = [];
      for (let i = 0; i < 200; i++) {
        const [, ms] = await timed(() => board.getPage(encodeCursor(offset), 20));
        samples.push(ms);
      }
      summary(`page of 20 at rank ${offset.toLocaleString()}`, samples);
    }
    const rankSamples: number[] = [];
    for (let i = 0; i < 1000; i++) {
      const id = benchIds[Math.floor(Math.random() * benchIds.length)];
      const [, ms] = await timed(() => board.getRank(id));
      rankSamples.push(ms);
    }
    summary("my rank + neighbours (random user)", rankSamples);
    const memoSamples: number[] = [];
    for (let i = 0; i < 1000; i++) memoSamples.push((await timed(() => board.getPage(undefined, 20)))[1]);
    summary("top page (memoized)", memoSamples);

    console.log(`\n== Write-behind flush to Postgres`);
    const before = await prisma.$queryRawUnsafe<Array<{ s: bigint }>>(
      `SELECT COALESCE(SUM(p.xp),0)::bigint AS s FROM profiles p JOIN users u ON u.id = p."userId" WHERE u.username LIKE 'lbbench\\_%'`
    );
    const [stats, flushMs] = await timed(() => flusher.flushAll());
    const after = await prisma.$queryRawUnsafe<Array<{ s: bigint }>>(
      `SELECT COALESCE(SUM(p.xp),0)::bigint AS s FROM profiles p JOIN users u ON u.id = p."userId" WHERE u.username LIKE 'lbbench\\_%'`
    );
    const applied = Number(after[0].s - before[0].s);
    console.log(`  ${stats.users.toLocaleString()} users, ${stats.logRows.toLocaleString()} aggregated log rows in ${(flushMs / 1000).toFixed(2)}s`);
    console.log(`  XP awarded ${totalXp.toLocaleString()} | XP applied to Postgres ${applied.toLocaleString()} | ${applied === totalXp ? "EXACT MATCH" : "MISMATCH"}`);
    console.log(`  => ${AWARDS.toLocaleString()} awards became ${stats.logRows.toLocaleString()} log inserts + 1 bulk UPDATE per 5k users`);

    console.log(`\n== Previous design (Postgres queries it ran), for comparison`);
    const sample = benchIds[Math.floor(benchIds.length / 2)];
    const prof = await prisma.profile.findUniqueOrThrow({ where: { userId: sample } });
    for (const [label, sql] of [
      ["COUNT(*) on every page request", `SELECT count(*) FROM profiles`],
      ["rank of a mid-table user (count above)", `SELECT count(*) FROM profiles WHERE xp > ${prof.xp}`],
      ["top-3 query (ran twice per award)", `SELECT * FROM profiles ORDER BY xp DESC, "createdAt" ASC LIMIT 3`],
    ] as const) {
      const samples: number[] = [];
      for (let i = 0; i < 5; i++) samples.push((await timed(() => prisma.$queryRawUnsafe(sql)))[1]);
      summary(label, samples);
    }
  } finally {
    await cleanup(redis);
    redis.disconnect();
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
