import { Redis } from "ioredis";
import { logger } from "./logger.js";

export interface BusMessage {
  roomId: string;
  event: object;
  origin?: string;
  /** Deliver only to this user's sockets in roomId (e.g. WebRTC signalling). */
  targetUserId?: string;
}

export class PubSubBus {
  private readonly publisher: Redis;
  private readonly subscriber: Redis;
  private isConnected = false;
  private onMessageHandler?: (message: BusMessage) => void;

  constructor(private readonly redisUrl: string) {
    this.publisher = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      retryStrategy: (attempt: number) => Math.min(attempt * 200, 5000)
    });
    this.subscriber = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      retryStrategy: (attempt: number) => Math.min(attempt * 200, 5000)
    });

    this.publisher.on("error", (err: Error) => {
      logger.warn({ error: err.message }, "Redis publisher error");
    });

    this.subscriber.on("error", (err: Error) => {
      logger.warn({ error: err.message }, "Redis subscriber error");
    });
  }

  async start(onMessage: (message: BusMessage) => void) {
    this.onMessageHandler = onMessage;
    try {
      await this.subscriber.connect();
      await this.publisher.connect();
      await this.subscriber.subscribe("spawnix:ws:events");
      this.isConnected = true;
      logger.info("Connected to Redis Pub/Sub cluster");

      this.subscriber.on("message", (_channel: string, raw: string) => {
        try {
          const parsed = JSON.parse(raw) as BusMessage;
          onMessage(parsed);
        } catch (error) {
          logger.warn({ error }, "Invalid Redis Pub/Sub message");
        }
      });
    } catch (error) {
      logger.warn(
        { error: error instanceof Error ? error.message : error },
        "Redis Pub/Sub unavailable; running in single-node in-memory mode"
      );
    }
  }

  async publish(message: BusMessage) {
    if (!this.isConnected) {
      // In-memory fallback for local node
      this.onMessageHandler?.(message);
      return;
    }
    try {
      await this.publisher.publish("spawnix:ws:events", JSON.stringify(message));
    } catch (error) {
      logger.warn({ error }, "Failed to publish Redis Pub/Sub message");
      this.onMessageHandler?.(message);
    }
  }

  async close() {
    if (this.isConnected) {
      await Promise.allSettled([
        this.publisher.quit(),
        this.subscriber.quit()
      ]);
    }
  }
}
