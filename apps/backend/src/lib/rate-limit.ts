import type { Request, Response, NextFunction } from "express";
import { RateLimitError } from "@repo/backend-common";
import { redisBus } from "./redis";

interface RateLimitOptions {
  /** Namespaces the counter, e.g. "login". */
  name: string;
  limit: number;
  windowMs: number;
  /** Bucket key; defaults to the signed-in user, else the client IP. */
  key?: (req: Request) => string | null;
}

// Used only while Redis is unreachable, so limits still hold per node.
const memoryCounts = new Map<string, number>();
setInterval(() => memoryCounts.clear(), 60_000).unref();

const defaultKey = (req: Request) => (req.user?.sub ? `u:${req.user.sub}` : `ip:${req.ip ?? "unknown"}`);

/** Fixed-window limiter shared across API nodes via Redis. */
export function rateLimit({ name, limit, windowMs, key = defaultKey }: RateLimitOptions) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const id = key(req);
    if (!id) return next();

    const windowStart = Math.floor(Date.now() / windowMs);
    const bucket = `spawnix:rl:http:${name}:${id}:${windowStart}`;
    let count = await redisBus.incrWindow(bucket, windowMs);
    if (count === null) {
      count = (memoryCounts.get(bucket) ?? 0) + 1;
      memoryCounts.set(bucket, count);
    }

    const resetSeconds = Math.ceil(((windowStart + 1) * windowMs - Date.now()) / 1000);
    res.setHeader("RateLimit-Limit", String(limit));
    res.setHeader("RateLimit-Remaining", String(Math.max(0, limit - count)));
    res.setHeader("RateLimit-Reset", String(resetSeconds));

    if (count > limit) {
      res.setHeader("Retry-After", String(resetSeconds));
      return next(new RateLimitError("Too many requests. Please slow down."));
    }
    next();
  };
}

const ipKey = (req: Request) => `ip:${req.ip ?? "unknown"}`;

/** Shared limiter presets. Auth endpoints key on IP since there's no user yet. */
export const limits = {
  global: rateLimit({ name: "global", limit: 600, windowMs: 60_000, key: ipKey }),
  login: rateLimit({ name: "login", limit: 10, windowMs: 60_000, key: ipKey }),
  register: rateLimit({ name: "register", limit: 5, windowMs: 10 * 60_000, key: ipKey }),
  refresh: rateLimit({ name: "refresh", limit: 30, windowMs: 60_000, key: ipKey }),
  superChat: rateLimit({ name: "superchat", limit: 5, windowMs: 60_000 }),
  predictionEnter: rateLimit({ name: "prediction-enter", limit: 20, windowMs: 60_000 }),
  write: rateLimit({ name: "write", limit: 60, windowMs: 60_000 }),
};
