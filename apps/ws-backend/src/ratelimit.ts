import { Redis } from "ioredis";

export class FixedWindowRateLimiter {
  private readonly memoryStore = new Map<string, number>();

  constructor(
    private readonly redis: Redis,
    private readonly prefix: string
  ) {}

  async consume(key: string, limit: number, windowMs: number): Promise<boolean> {
    if (this.redis.status !== "ready") {
      const bucket = Math.floor(Date.now() / windowMs);
      const memKey = `${this.prefix}:${key}:${bucket}`;
      const count = (this.memoryStore.get(memKey) ?? 0) + 1;
      this.memoryStore.set(memKey, count);
      if (count === 1) {
        setTimeout(() => this.memoryStore.delete(memKey), windowMs + 1000);
      }
      return count <= limit;
    }

    try {
      const bucket = Math.floor(Date.now() / windowMs);
      const redisKey = `${this.prefix}:${key}:${bucket}`;

      const count = await this.redis.incr(redisKey);
      if (count === 1) {
        await this.redis.pexpire(redisKey, windowMs + 1000);
      }

      return count <= limit;
    } catch {
      return true;
    }
  }
}
