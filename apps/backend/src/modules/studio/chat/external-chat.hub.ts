import {
  DESTINATION_PLATFORM_INFO,
  studioRoomId,
  type ChatPlatform,
  type ChatSourceStatusPayload,
  type DestinationPlatform,
} from "@repo/common";
import { redisBus } from "../../../lib/redis";
import { saveStudioStatus } from "../studio-status.store";
import type { ChatAdapter, ChatAdapterEvents } from "./chat-adapter";
import { TwitchChatAdapter } from "./twitch-chat.adapter";

export interface ChatSourceSpec {
  platform: DestinationPlatform;
  channel: string;
}

const PLATFORM_KEY: Record<DestinationPlatform, ChatPlatform> = {
  YOUTUBE: "youtube",
  TWITCH: "twitch",
  KICK: "kick",
};

interface StreamChat {
  creatorUserId: string;
  adapters: Map<string, ChatAdapter>; // key: platform:channel
}

/**
 * Runs external chat adapters per live stream and fans normalized events into the
 * creator's studio room over the existing realtime bus. Adapters are isolated:
 * one failing never affects the others or SpawniX chat.
 */
export class ExternalChatHub {
  private readonly streams = new Map<string, StreamChat>();

  /** Idempotent desired-state sync for a live stream's external chat sources. */
  sync(streamId: string, creatorUserId: string, specs: ChatSourceSpec[]): void {
    let entry = this.streams.get(streamId);
    if (!entry) {
      entry = { creatorUserId, adapters: new Map() };
      this.streams.set(streamId, entry);
    }

    const wanted = new Map(specs.map((s) => [`${PLATFORM_KEY[s.platform]}:${s.channel.toLowerCase()}`, s]));

    for (const [key, adapter] of entry.adapters) {
      if (!wanted.has(key)) {
        entry.adapters.delete(key);
        void adapter.stop();
      }
    }

    for (const [key, spec] of wanted) {
      if (entry.adapters.has(key)) continue;
      const platform = PLATFORM_KEY[spec.platform];
      const channel = spec.channel.toLowerCase();
      const events = this.eventsFor(streamId, creatorUserId, platform, channel);

      if (!DESTINATION_PLATFORM_INFO[spec.platform].chat.supported) {
        // Report honestly instead of pretending to connect.
        events.onStatus("UNSUPPORTED", `Needs ${DESTINATION_PLATFORM_INFO[spec.platform].chat.requires}`);
        entry.adapters.set(key, { platform, channel, start() {}, async stop() {} });
        continue;
      }

      let adapter: ChatAdapter;
      try {
        adapter = new TwitchChatAdapter(channel, streamId, events);
      } catch (err) {
        events.onStatus("FAILED", err instanceof Error ? err.message : "Invalid channel");
        continue;
      }
      entry.adapters.set(key, adapter);
      adapter.start();
    }
  }

  async stopStream(streamId: string): Promise<void> {
    const entry = this.streams.get(streamId);
    if (!entry) return;
    this.streams.delete(streamId);
    await Promise.allSettled(Array.from(entry.adapters.values()).map((a) => a.stop()));
  }

  private eventsFor(streamId: string, creatorUserId: string, platform: ChatPlatform, channel: string): ChatAdapterEvents {
    const roomId = studioRoomId(creatorUserId);
    return {
      onMessage: (message) => void redisBus.publish({ roomId, event: { type: "studio.chat_message", payload: message } }),
      onDeletion: (deletion) => void redisBus.publish({ roomId, event: { type: "studio.chat_deleted", payload: deletion } }),
      onStatus: (state, message, attempts) => {
        const payload: ChatSourceStatusPayload = { streamId, platform, channel, state, message, attempts };
        void saveStudioStatus(creatorUserId, `chat:${platform}`, payload);
        void redisBus.publish({ roomId, event: { type: "studio.chat_source_status", payload } });
      },
    };
  }
}

export const externalChatHub = new ExternalChatHub();
