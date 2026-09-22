import { z } from "zod";
import type { ClientEvent } from "./types.js";

const RoomId = z.string().min(1).max(128).regex(/^[a-zA-Z0-9:_-]+$/);
const RequestId = z.string().max(128).optional();

const envelope = z.object({
  type: z.string(),
  requestId: RequestId
}).passthrough();

const Join = envelope.extend({
  type: z.literal("room.join"),
  roomId: RoomId
});

const Leave = envelope.extend({
  type: z.literal("room.leave"),
  roomId: RoomId
});

const ChatSend = envelope.extend({
  type: z.literal("chat.send"),
  roomId: RoomId,
  message: z.string().trim().min(1).max(1000)
});

const ChatDelete = envelope.extend({
  type: z.literal("chat.delete"),
  roomId: RoomId,
  messageId: z.string().min(1).max(128)
});

const Timeout = envelope.extend({
  type: z.literal("chat.timeout"),
  roomId: RoomId,
  userId: z.string().min(1).max(128),
  durationSeconds: z.number().int().min(1).max(60 * 60 * 24 * 30)
});

const Ban = envelope.extend({
  type: z.literal("chat.ban"),
  roomId: RoomId,
  userId: z.string().min(1).max(128)
});

const Ping = envelope.extend({
  type: z.literal("presence.ping")
});

const EventSchema = z.discriminatedUnion("type", [
  Join, Leave, ChatSend, ChatDelete, Timeout, Ban, Ping
]);

export function parseEvent(raw: string, maxBytes: number): ClientEvent & { requestId?: string } {
  if (Buffer.byteLength(raw, "utf8") > maxBytes) {
    throw new Error("Message too large");
  }

  const value: unknown = JSON.parse(raw);
  const parsed = EventSchema.parse(value);
  return parsed as ClientEvent & { requestId?: string };
}
