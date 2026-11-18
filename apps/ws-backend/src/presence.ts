import crypto from "node:crypto";
import type { Redis } from "ioredis";
import { PRESENCE_TTL_MS, presenceKey } from "@repo/common";
import { logger } from "./logger.js";

/**
 * Cross-node room presence backed by Redis sorted sets
 * (member = "<nodeId>:<connectionId>", score = last heartbeat).
 * Stale members from crashed nodes age out after PRESENCE_TTL_MS.
 * Falls back to this node's local counts when Redis is unavailable.
 */
export class PresenceTracker {
  private readonly nodeId = crypto.randomUUID();

  constructor(
    private readonly redis: Redis,
    private readonly localSize: (roomId: string) => number
  ) {}

  private member(connectionId: string) {
    return `${this.nodeId}:${connectionId}`;
  }

  private get available() {
    return this.redis.status === "ready";
  }

  async add(roomId: string, connectionId: string): Promise<void> {
    if (!this.available) return;
    const key = presenceKey(roomId);
    try {
      await this.redis
        .multi()
        .zadd(key, Date.now(), this.member(connectionId))
        .pexpire(key, PRESENCE_TTL_MS * 2)
        .exec();
    } catch (err) {
      logger.warn({ error: err instanceof Error ? err.message : err }, "Presence add failed");
    }
  }

  async remove(roomId: string, connectionId: string): Promise<void> {
    if (!this.available) return;
    try {
      await this.redis.zrem(presenceKey(roomId), this.member(connectionId));
    } catch (err) {
      logger.warn({ error: err instanceof Error ? err.message : err }, "Presence remove failed");
    }
  }

  /** Refreshes heartbeats for every (room, connection) pair held by this node. */
  async refresh(entries: Iterable<{ roomId: string; connectionId: string }>): Promise<void> {
    if (!this.available) return;
    const now = Date.now();
    const pipeline = this.redis.pipeline();
    const touched = new Set<string>();
    for (const { roomId, connectionId } of entries) {
      const key = presenceKey(roomId);
      pipeline.zadd(key, now, this.member(connectionId));
      touched.add(key);
    }
    for (const key of touched) pipeline.pexpire(key, PRESENCE_TTL_MS * 2);
    try {
      await pipeline.exec();
    } catch (err) {
      logger.warn({ error: err instanceof Error ? err.message : err }, "Presence refresh failed");
    }
  }

  async count(roomId: string): Promise<number> {
    if (!this.available) return this.localSize(roomId);
    const key = presenceKey(roomId);
    try {
      const results = await this.redis
        .multi()
        .zremrangebyscore(key, "-inf", Date.now() - PRESENCE_TTL_MS)
        .zcard(key)
        .exec();
      const card = results?.[1]?.[1];
      return typeof card === "number" ? card : this.localSize(roomId);
    } catch {
      return this.localSize(roomId);
    }
  }
}
