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

