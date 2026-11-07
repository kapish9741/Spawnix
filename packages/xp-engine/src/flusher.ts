import crypto from "node:crypto";
import type { Redis } from "ioredis";
import { Prisma, type PrismaClient, type XpAction } from "@repo/db";
import { calculateLevelFromXp } from "@repo/common";
import type { XpEngine } from "./index";

/**
 * Write-behind: moves buffered XP deltas from Redis into Postgres in bulk.
 *
 * Each tick (one node at a time, via a Redis lock):
 *  1. finish any batch left in-flight by a crashed/failed tick,
 *  2. atomically rotate `pending` into a new batch,
 *  3. apply it in short per-chunk Postgres transactions (5k users each): bulk `UPDATE ... FROM unnest(...)`,
 *     level fixes, aggregated xp-log rows, plus an `xp_flush_batches` row keyed by batch id + chunk,
 *  4. delete the batch from Redis.
 *
 * The per-chunk ledger row makes retried work a no-op (exactly-once). A crash between commit and
 * step 4 is safe: the next tick sees the id already applied and only cleans up.
 */

const CHUNK = 5000;
/** Concurrent chunk transactions per batch; keep well below the Prisma connection pool size. */
const FLUSH_CONCURRENCY = 4;

export interface FlushStats {
  batches: number;
  users: number;
  xp: number;
  logRows: number;
}

export interface XpFlusherOptions {
  redis: Redis;
  prisma: PrismaClient;
  engine: XpEngine;
  intervalMs: number;
  onError?: (err: unknown) => void;
}

export class XpFlusher {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private readonly lockKey: string;
  private readonly nodeId = crypto.randomUUID();
  private ticks = 0;

  constructor(private readonly opts: XpFlusherOptions) {
    this.lockKey = `${opts.engine.keys.flushing}:lock`;
  }

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), this.opts.intervalMs);
  }

  /** Stops the timer and performs a final flush so buffered XP isn't left behind on shutdown. */
  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.tick();
  }

  async tick(): Promise<FlushStats | null> {
    if (this.running || this.opts.redis.status !== "ready") return null;
    this.running = true;
    try {
      const ttl = Math.max(10_000, this.opts.intervalMs * 10);
      const locked = await this.opts.redis.set(this.lockKey, this.nodeId, "PX", ttl, "NX");
      if (locked !== "OK") return null;
      try {
        const stats = await this.flushAll();
        if (++this.ticks % 1000 === 0) await this.pruneLedger();
        return stats;
      } finally {
        // Release only our own lock.
        await this.opts.redis.eval(
          'if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("DEL", KEYS[1]) else return 0 end',
          1,
          this.lockKey,
          this.nodeId
        );
      }
    } catch (err) {
      this.opts.onError?.(err);
      return null;
    } finally {
      this.running = false;
    }
  }

  /** Applies leftover batches, then rotates and applies the current pending deltas. */
  async flushAll(): Promise<FlushStats> {
    const stats: FlushStats = { batches: 0, users: 0, xp: 0, logRows: 0 };
    const { redis, engine } = this.opts;

    const leftovers = await redis.smembers(engine.keys.flushing);
    for (const id of leftovers) await this.applyBatch(id, stats);

    const id = await engine.rotatePending(crypto.randomUUID());
    if (id) await this.applyBatch(id, stats);
    return stats;
  }

  private async applyBatch(batchId: string, stats: FlushStats): Promise<void> {
    const { redis, engine } = this.opts;
    const xpKey = engine.keys.batchPrefix + batchId;
    const logKey = `${xpKey}:log`;

    const [xpRaw, logRaw] = await Promise.all([redis.hgetall(xpKey), redis.hgetall(logKey)]);

    // Deterministic chunking (sorted by userId) so a retried batch maps onto the same chunks
    // and each chunk's ledger row recognises work that already committed.
    const deltas = Object.entries(xpRaw)
      .map(([userId, v]) => [userId, Number.parseInt(v, 10)] as const)
      .filter(([, d]) => Number.isFinite(d) && d > 0)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

    const logsByUser = new Map<string, Array<{ action: XpAction; amount: number }>>();
    for (const [field, v] of Object.entries(logRaw)) {
      const sep = field.lastIndexOf("|");
      const amount = Number.parseInt(v, 10);
      if (sep <= 0 || !(amount > 0)) continue;
      const userId = field.slice(0, sep);
      const list = logsByUser.get(userId) ?? [];
      list.push({ action: field.slice(sep + 1) as XpAction, amount });
      logsByUser.set(userId, list);
    }

    // Chunks are independent exactly-once transactions, so apply a few concurrently.
    const chunks: Array<{ ledgerId: string; rows: ReadonlyArray<readonly [string, number]> }> = [];
    for (let i = 0, n = 0; i < deltas.length; i += CHUNK, n++) {
      chunks.push({ ledgerId: `${batchId}#${n}`, rows: deltas.slice(i, i + CHUNK) });
    }
    let next = 0;
    const workers = Array.from({ length: Math.min(FLUSH_CONCURRENCY, chunks.length) }, async () => {
      while (next < chunks.length) {
        const c = chunks[next++];
        const applied = await this.applyChunk(c.ledgerId, batchId, c.rows, logsByUser);
        if (applied) {
          stats.users += applied.users;
          stats.xp += applied.xp;
          stats.logRows += applied.logRows;
        }
      }
    });
    // allSettled: let in-flight chunks finish before surfacing an error (the batch is retried).
    const results = await Promise.allSettled(workers);
    const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failed) throw failed.reason;
    stats.batches += 1;

    await redis.multi().del(xpKey, logKey).srem(engine.keys.flushing, batchId).exec();
  }

  /** One short transaction per chunk: ledger row + bulk XP update + level fixes + aggregated logs. */
  private async applyChunk(
    ledgerId: string,
    batchId: string,
    chunk: ReadonlyArray<readonly [string, number]>,
    logsByUser: Map<string, Array<{ action: XpAction; amount: number }>>
  ): Promise<{ users: number; xp: number; logRows: number } | null> {
    const { prisma } = this.opts;
    const already = await prisma.xpFlushBatch.findUnique({ where: { id: ledgerId }, select: { id: true } });
    if (already) return null;

    const ids = chunk.map(([u]) => u);
    const amounts = chunk.map(([, d]) => d);
    const totalXp = amounts.reduce((a, b) => a + b, 0);

    try {
      return await prisma.$transaction(
        async (tx) => {
          await tx.xpFlushBatch.create({ data: { id: ledgerId, users: chunk.length, totalXp } });

          // Two array parameters instead of 2 x CHUNK scalars; unnest lets Postgres use the
          // unique index on profiles."userId" instead of scanning the table.
          const rows = await tx.$queryRaw<Array<{ userId: string; xp: number; level: number }>>`
            UPDATE profiles AS p SET xp = p.xp + v.delta, "updatedAt" = NOW()
            FROM unnest(${ids}::text[], ${amounts}::int[]) AS v("userId", delta)
            WHERE p."userId" = v."userId"
            RETURNING p."userId", p.xp, p.level`;

          const fixIds: string[] = [];
          const fixLevels: number[] = [];
          for (const r of rows) {
            const level = calculateLevelFromXp(r.xp);
            if (level !== r.level) {
              fixIds.push(r.userId);
              fixLevels.push(level);
            }
          }
          if (fixIds.length) {
            await tx.$executeRaw`
              UPDATE profiles AS p SET level = v.level
              FROM unnest(${fixIds}::text[], ${fixLevels}::int[]) AS v("userId", level)
              WHERE p."userId" = v."userId"`;
          }

          // One aggregated log row per user+action per flush window. Only users that still exist.
          // Array parameters + INSERT ... SELECT: ~12x faster than createMany for 5k rows.
          const logUsers: string[] = [];
          const logActions: string[] = [];
          const logAmounts: number[] = [];
          for (const r of rows) {
            for (const l of logsByUser.get(r.userId) ?? []) {
              logUsers.push(r.userId);
              logActions.push(l.action);
              logAmounts.push(l.amount);
            }
          }
          if (logUsers.length) {
            const metadata = JSON.stringify({ aggregated: true, batchId });
            await tx.$executeRaw`
              INSERT INTO user_xp_logs (id, "userId", action, amount, metadata)
              SELECT gen_random_uuid()::text, v.u, v.a::"XpAction", v.n, ${metadata}::jsonb
              FROM unnest(${logUsers}::text[], ${logActions}::text[], ${logAmounts}::int[]) AS v(u, a, n)`;
          }

          return { users: rows.length, xp: totalXp, logRows: logUsers.length };
        },
        { timeout: 30_000, maxWait: 10_000 }
      );
    } catch (err) {
      // Unique violation on the ledger = another run committed this chunk. Anything else: keep the batch for retry.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return null;
      throw err;
    }
  }

  /** The ledger only needs to outlive any realistic retry window. */
  private async pruneLedger(): Promise<void> {
    const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    await this.opts.prisma.xpFlushBatch.deleteMany({ where: { createdAt: { lt: cutoff } } });
  }
}
