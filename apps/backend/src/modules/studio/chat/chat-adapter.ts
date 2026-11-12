import type {
  ChatPlatform,
  ChatSourceState,
  UnifiedChatDeletionPayload,
  UnifiedChatMessage,
} from "@repo/common";

export interface ChatAdapterEvents {
  onMessage(message: UnifiedChatMessage): void;
  onDeletion(deletion: UnifiedChatDeletionPayload): void;
  onStatus(state: ChatSourceState, message?: string, attempts?: number): void;
}

/**
 * One external chat source for one live stream. Implementations own their
 * connection, reconnect policy, normalization and dedupe, and must release
 * every resource in stop().
 */
export interface ChatAdapter {
  readonly platform: ChatPlatform;
  readonly channel: string;
  start(): void;
  stop(): Promise<void>;
}

/** Bounded set of recently seen ids for dedupe across reconnects/redelivery. */
export class RecentIds {
  private readonly ids = new Set<string>();
  constructor(private readonly capacity = 1000) {}

  /** Returns true if the id was already seen; otherwise records it. */
  seen(id: string): boolean {
    if (this.ids.has(id)) return true;
    this.ids.add(id);
    if (this.ids.size > this.capacity) {
      const oldest = this.ids.values().next().value;
      if (oldest !== undefined) this.ids.delete(oldest);
    }
    return false;
  }
}
