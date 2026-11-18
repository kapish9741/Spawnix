import type { WebSocket } from "ws";

export type Role = "user" | "creator" | "moderator" | "admin";

export interface AuthUser {
  id: string;
  username: string;
  roles: Role[];
  /** Anonymous viewer: may watch rooms and count as a viewer, but cannot chat or moderate. */
  isGuest: boolean;
}

export interface ClientMeta {
  id: string;
  ip: string;
  user: AuthUser;
  connectedAt: number;
  lastPongAt: number;
  rooms: Set<string>;
  ws: WebSocket;
}

export type ClientEvent =
  | { type: "room.join"; roomId: string }
  | { type: "room.leave"; roomId: string }
  | { type: "chat.send"; roomId: string; message: string }
  | { type: "chat.delete"; roomId: string; messageId: string }
  | { type: "chat.timeout"; roomId: string; userId: string; durationSeconds: number; reason?: string }
  | { type: "chat.ban"; roomId: string; userId: string; reason?: string }
  | { type: "chat.unban"; roomId: string; userId: string }
  | { type: "presence.ping" }
  | { type: "party.join"; partyId: string }
  | { type: "party.leave"; partyId: string }
  | { type: "party.chat"; partyId: string; message: string }
  | { type: "party.voice_signal"; partyId: string; targetUserId: string; signalType: string; signalData: any }
  | { type: "party.sync"; partyId: string; action: string; timestamp?: number; streamId?: string; streamTitle?: string; hlsUrl?: string };

export interface ServerEvent {
  type: string;
  requestId?: string;
  payload?: unknown;
}
