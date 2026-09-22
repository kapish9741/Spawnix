import { Router } from "express";
import { prisma } from "@repo/db";
import { Redis } from "ioredis";
import { env } from "../../config/env";

export const healthRouter = Router();

const handleLiveness = (_req: any, res: any) => {
  res.status(200).json({
    status: "ok",
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
};

healthRouter.get("/health", handleLiveness);
healthRouter.get("/health/live", handleLiveness);
healthRouter.get("/live", handleLiveness);

const handleReadiness = async (_req: any, res: any) => {
  const checks: Record<string, { status: "up" | "down"; latencyMs?: number; error?: string }> = {};
  let isReady = true;

  // 1. Check PostgreSQL Database
  const dbStart = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.database = {
      status: "up",
      latencyMs: Date.now() - dbStart,
    };
  } catch (error) {
    isReady = false;
    checks.database = {
      status: "down",
      error: error instanceof Error ? error.message : "Database connection failed",
    };
  }

  // 2. Check Redis
  const redisStart = Date.now();
  try {
    const redis = new Redis(env.REDIS_URL, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 2000,
      retryStrategy: () => null,
    });
    redis.on("error", () => {});
    await redis.connect();
    await redis.ping();
    await redis.quit();
    checks.redis = {
      status: "up",
      latencyMs: Date.now() - redisStart,
    };
  } catch (error) {
    checks.redis = {
      status: "down",
      error: error instanceof Error ? error.message : "Redis connection failed",
    };
    // If running in development and Redis is offline, we still report readiness if DB is up
    if (env.NODE_ENV === "production") {
      isReady = false;
    }
  }

    const statusCode = isReady ? 200 : 503;
    return res.status(statusCode).json({
      status: isReady ? "ready" : "not_ready",
      timestamp: new Date().toISOString(),
      checks,
    });
  };

healthRouter.get("/ready", handleReadiness);
healthRouter.get("/health/ready", handleReadiness);
