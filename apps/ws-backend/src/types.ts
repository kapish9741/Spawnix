import type { WebSocket } from "ws";

export type Role = "user" | "creator" | "moderator" | "admin";

export interface AuthUser {
  id: string;
  username: string;
  roles: Role[];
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
  | { type: "chat.timeout"; roomId: string; userId: string; durationSeconds: number }
  | { type: "chat.ban"; roomId: string; userId: string }
  | { type: "presence.ping" };

export interface ServerEvent {
  type: string;
  requestId?: string;
  payload?: unknown;
}
