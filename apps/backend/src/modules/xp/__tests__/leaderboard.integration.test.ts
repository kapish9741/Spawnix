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

