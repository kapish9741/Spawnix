import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { Redis } from "ioredis";
import { prisma, XpAction } from "@repo/db";
import { XpEngine, XpFlusher, LeaderboardService } from "@repo/xp-engine";
import { env } from "../../../config/env";

/**
 * Integration tests on the real Redis + Postgres: isolated Redis namespace, throwaway users.
 * Skipped automatically when either service is unreachable.
 */

const ns = `spawnix-test-${crypto.randomBytes(4).toString("hex")}`;
const tag = crypto.randomBytes(3).toString("hex");
let redis: Redis;
let engine: XpEngine;
let flusher: XpFlusher;
let board: LeaderboardService;
const userIds: string[] = [];

async function available(): Promise<boolean> {
  try {
    const r = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 1, retryStrategy: () => null });
    await r.connect();
    await r.ping();
    r.disconnect();
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}

let servicesUp = false;

async function makeUsers(n: number, xp = 0): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const u = await prisma.user.create({
      data: {
        email: `lbtest_${tag}_${userIds.length}@example.com`,
        username: `lbtest_${tag}_${userIds.length}`,
        passwordHash: "x",
        profile: { create: { displayName: `LB Test ${userIds.length}`, xp } },
      },
    });
    userIds.push(u.id);
    ids.push(u.id);
  }
  return ids;
}

async function dbXp(id: string): Promise<number> {
  return (await prisma.profile.findUniqueOrThrow({ where: { userId: id } })).xp;
}

describe("Redis leaderboard + XP write-behind (real Redis/Postgres)", () => {
  before(async () => {
    servicesUp = await available();
    if (!servicesUp) return;
    redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 1 });
    await new Promise<void>((r) => (redis.status === "ready" ? r() : redis.once("ready", () => r())));
    engine = new XpEngine({ redis, prisma, namespace: ns });
    flusher = new XpFlusher({ redis, prisma, engine, intervalMs: 60_000 });
    board = new LeaderboardService({ redis, prisma, engine, namespace: ns });
  });

  after(async () => {
    if (!servicesUp) return;
    const keys = await redis.keys(`${ns}:*`);
    if (keys.length) await redis.del(...keys);
    // Ledger rows from these batches are harmless and pruned by the flusher after 7 days.
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    redis.disconnect();
  });

  it("applies thousands of concurrent awards with no lost updates", async (t) => {
    if (!servicesUp) return t.skip("Redis or Postgres not reachable");
    const ids = await makeUsers(20);
    await Promise.all(ids.map((id) => engine.ensureMember(id, 0)));
    // 2,000 awards fired at once: 100 per user, 5 XP each.
    await Promise.all(
      Array.from({ length: 2000 }, (_, i) => engine.award(ids[i % ids.length], 5, XpAction.WATCH_TIME))
    );
    for (const id of ids) assert.equal(await engine.score(id), 500);
    const pending = await redis.hgetall(engine.keys.pending);
    for (const id of ids) assert.equal(Number(pending[id]), 500);
  });

  it("seeds a member from Postgres the first time it is awarded", async (t) => {
    if (!servicesUp) return t.skip("Redis or Postgres not reachable");
    const [id] = await makeUsers(1, 1234);
    const r = await engine.award(id, 10, XpAction.BONUS);
    assert.equal(r.newXp, 1244);
    assert.equal(r.appliedVia, "redis");
  });

  it("flushes to Postgres exactly once, aggregating logs, without losing concurrent awards", async (t) => {
    if (!servicesUp) return t.skip("Redis or Postgres not reachable");
    const ids = await makeUsers(5);
    await Promise.all(ids.map((id) => engine.ensureMember(id, 0)));
    for (const id of ids) {
      await engine.award(id, 30, XpAction.WATCH_TIME);
      await engine.award(id, 20, XpAction.WATCH_TIME);
      await engine.award(id, 5, XpAction.CHAT_MESSAGE);
    }
    // Awards racing the flush must land in the next batch, not vanish.
    const [stats] = await Promise.all([
      flusher.flushAll(),
      Promise.all(ids.map((id) => engine.award(id, 1, XpAction.CHAT_MESSAGE))),
    ]);
    await flusher.flushAll();
    assert.ok(stats.batches >= 1);
    for (const id of ids) {
      assert.equal(await dbXp(id), 56, "Postgres has every award exactly once");
      assert.equal(await engine.score(id), 56);
      const logs = await prisma.userXpLog.findMany({ where: { userId: id } });
      const watch = logs.filter((l) => l.action === "WATCH_TIME");
      assert.equal(watch.length, 1, "watch awards aggregated into one log row per flush");
      assert.equal(watch[0].amount, 50);
    }
    assert.equal(await redis.exists(engine.keys.pending), 0);
    assert.equal(await redis.scard(engine.keys.flushing), 0);
  });

  it("does not double-apply a batch replayed after a crash", async (t) => {
    if (!servicesUp) return t.skip("Redis or Postgres not reachable");
    const [id] = await makeUsers(1);
    await engine.ensureMember(id, 0);
    await engine.award(id, 40, XpAction.WATCH_TIME);
    const batchId = crypto.randomUUID();
    await engine.rotatePending(batchId);
    const snapshot = await redis.hgetall(engine.keys.batchPrefix + batchId);
    await flusher.flushAll();
    assert.equal(await dbXp(id), 40);
    // Simulate a crash after COMMIT but before Redis cleanup: the batch reappears.
    await redis.hset(engine.keys.batchPrefix + batchId, snapshot);
    await redis.sadd(engine.keys.flushing, batchId);
    await flusher.flushAll();
    assert.equal(await dbXp(id), 40, "ledger prevented a second application");
    assert.equal(await redis.scard(engine.keys.flushing), 0);
  });

  it("serves ordered pages, ranks and cursors from Redis", async (t) => {
    if (!servicesUp) return t.skip("Redis or Postgres not reachable");
    const ids = await makeUsers(6);
    const scores = [5000, 9000, 7000, 7000, 100, 3000];
    await Promise.all(ids.map((id, i) => redis.zadd(engine.keys.leaderboard, scores[i], id)));
    // Isolated namespace: only our members exist, mark it built.
    await redis.zrem(engine.keys.leaderboard, ...userIds.filter((u) => !ids.includes(u)));
    await redis.set(`${engine.keys.leaderboard}:ready`, "1");

    const p1 = await board.getPage(undefined, 4);
    assert.equal(p1.source, "redis");
    assert.deepEqual(p1.users.map((u) => u.xp), [9000, 7000, 7000, 5000]);
    assert.deepEqual(p1.users.map((u) => u.rank), [1, 2, 3, 4]);
    assert.equal(p1.hasMore, true);
    assert.equal(p1.totalUsers, 6);
    const p2 = await board.getPage(p1.nextCursor!, 4);
    assert.deepEqual(p2.users.map((u) => u.xp), [3000, 100]);
    assert.equal(p2.hasMore, false);

    const me = await board.getRank(ids[5]);
    assert.equal(me.rank, 5);
    assert.equal(me.xp, 3000);
    assert.ok(me.around.some((u) => u.userId === ids[5]));
    assert.equal(p1.users[0].displayName.startsWith("LB Test"), true, "names hydrated from Postgres/card cache");
  });

  it("drops leaderboard members whose user no longer exists", async (t) => {
    if (!servicesUp) return t.skip("Redis or Postgres not reachable");
    const ghost = crypto.randomUUID();
    await redis.zadd(engine.keys.leaderboard, 999_999, ghost);
    const page = await board.getPage("o0", 3);
    assert.ok(!page.users.some((u) => u.userId === ghost));
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(await redis.zscore(engine.keys.leaderboard, ghost), null);
  });

  it("falls back to atomic Postgres increments when Redis is down", async (t) => {
    if (!servicesUp) return t.skip("Redis or Postgres not reachable");
    const [id] = await makeUsers(1, 10);
    const offline = new Redis(env.REDIS_URL, { lazyConnect: true }); // never connected -> status "wait"
    const downEngine = new XpEngine({ redis: offline, prisma, namespace: ns });
    const results = await Promise.all(Array.from({ length: 20 }, () => downEngine.award(id, 5, XpAction.WATCH_TIME)));
    assert.ok(results.every((r) => r.appliedVia === "postgres"));
    assert.equal(await dbXp(id), 110, "20 concurrent fallback awards, none lost");
    offline.disconnect();
  });
});
