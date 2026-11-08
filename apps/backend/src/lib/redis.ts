import { Redis } from "ioredis";
import { DOMAIN_EVENTS_CHANNEL, PRESENCE_TTL_MS, presenceKey } from "@repo/common";
import { env } from "../config/env";

export interface BusMessage {
  roomId: string;
  event: object;
  origin?: string;
}

class BackendRedisBus {
  private publisher: Redis | null = null;
  private isConnected = false;

  private getClient(): Redis {
    if (!this.publisher) {
      this.publisher = new Redis(env.REDIS_URL, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        // Reconnect with backoff: with retries disabled one Redis blip silenced realtime events until restart.
        retryStrategy: (attempt: number) => Math.min(attempt * 200, 5000),
      });

      this.publisher.on("error", (err: Error) => {
        console.warn(`[Redis Publisher] Error: ${err.message}`);
      });

      this.publisher.connect().then(() => {
        this.isConnected = true;
        console.log("[Redis Publisher] Connected to Redis Pub/Sub");
      }).catch((err) => {
        console.warn(`[Redis Publisher] Failed to connect: ${err.message}`);
      });
    }
    return this.publisher;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    try {
      const client = this.getClient();
      if (ttlSeconds) {
        await client.set(key, value, "EX", ttlSeconds);
      } else {
        await client.set(key, value);
      }
    } catch (error) {
      console.warn("[Redis Bus] Failed to set key:", error);
    }
  }

  async get(key: string): Promise<string | null> {
    try {
      const client = this.getClient();
      return await client.get(key);
    } catch (error) {
      console.warn("[Redis Bus] Failed to get key:", error);
      return null;
    }
  }

  async del(key: string): Promise<void> {
    try {
      await this.getClient().del(key);
    } catch (error) {
      console.warn("[Redis Bus] Failed to delete key:", error);
    }
  }

  /** Fixed-window counter: increments and returns this window's count, or null if Redis is unavailable. */
  async incrWindow(key: string, windowMs: number): Promise<number | null> {
    try {
      const client = this.getClient();
      if (client.status !== "ready") return null;
      const count = await client.incr(key);
      if (count === 1) await client.pexpire(key, windowMs + 1000);
      return count;
    } catch {
      return null;
    }
  }

  /** SET NX with TTL. Returns true if this caller now holds the key. */
  async setIfAbsent(key: string, value: string, ttlMs: number): Promise<boolean> {
    const result = await this.getClient().set(key, value, "PX", ttlMs, "NX");
    return result === "OK";
  }

  /** Extends a key's TTL only if it still holds the expected value (lock renewal). */
  async renewIfOwner(key: string, value: string, ttlMs: number): Promise<boolean> {
    const script =
      'if redis.call("GET", KEYS[1]) == ARGV[1] then return redis.call("PEXPIRE", KEYS[1], ARGV[2]) else return 0 end';
    const result = await this.getClient().eval(script, 1, key, value, String(ttlMs));
    return result === 1;
  }

  /** Live connection count for a room across all WS nodes. */
  async countPresence(roomId: string): Promise<number> {
    try {
      const client = this.getClient();
      const key = presenceKey(roomId);
      const cutoff = Date.now() - PRESENCE_TTL_MS;
      const [, count] = await client
        .multi()
        .zremrangebyscore(key, "-inf", cutoff)
        .zcard(key)
        .exec() ?? [];
      return typeof count?.[1] === "number" ? count[1] : 0;
    } catch (error) {
      console.warn("[Redis Bus] Failed to count presence:", error);
      return 0;
    }
  }

  /** Publishes a platform domain event for backend consumers (notifications, analytics, ...). */
  async publishDomainEvent(event: object): Promise<void> {
    try {
      await this.getClient().publish(DOMAIN_EVENTS_CHANNEL, JSON.stringify(event));
    } catch (error) {
      console.warn("[Redis Publisher] Failed to publish domain event:", error);
    }
  }

  async publish(message: BusMessage): Promise<void> {
    try {
      const client = this.getClient();
      await client.publish("spawnix:ws:events", JSON.stringify(message));
    } catch (error) {
      console.warn("[Redis Publisher] Failed to publish message:", error);
    }
  }
}

export const redisBus = new BackendRedisBus();

