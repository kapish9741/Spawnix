import type { UnifiedChatBadge, UnifiedChatEmote, UnifiedChatMessage } from "@repo/common";
import { RecentIds, type ChatAdapter, type ChatAdapterEvents } from "./chat-adapter";

/**
 * Read-only Twitch chat via Twitch's IRC-over-WebSocket interface using an anonymous
 * ("justinfan") login, which Twitch supports for reading public chat. No credentials,
 * so this adapter cannot send messages or moderate.
 */

const TWITCH_IRC_URL = "wss://irc-ws.chat.twitch.tv:443";
export const TWITCH_LOGIN_PATTERN = /^[a-z0-9_]{3,25}$/;

const MAX_ATTEMPTS = 8;
const BASE_BACKOFF_MS = 1000;
const MAX_BACKOFF_MS = 30000;
const HEALTHY_AFTER_MS = 60000;
/** Twitch sends PING roughly every 5 min; treat 7 min of silence as a dead socket. */
const IDLE_TIMEOUT_MS = 7 * 60 * 1000;

export interface IrcLine {
  tags: Record<string, string>;
  prefix: string;
  command: string;
  params: string[];
}

const TAG_ESCAPES: Record<string, string> = { ":": ";", s: " ", "\\": "\\", r: "\r", n: "\n" };

/** Minimal IRCv3 line parser (tags, prefix, command, params, trailing). */
export function parseIrcLine(raw: string): IrcLine | null {
  let rest = raw.trim();
  if (!rest) return null;
  const tags: Record<string, string> = {};
  if (rest.startsWith("@")) {
    const end = rest.indexOf(" ");
    if (end < 0) return null;
    for (const pair of rest.slice(1, end).split(";")) {
      const eq = pair.indexOf("=");
      const key = eq < 0 ? pair : pair.slice(0, eq);
      const value = eq < 0 ? "" : pair.slice(eq + 1);
      tags[key] = value.replace(/\\(.)/g, (_m, c: string) => TAG_ESCAPES[c] ?? c);
    }
    rest = rest.slice(end + 1).trimStart();
  }
  let prefix = "";
  if (rest.startsWith(":")) {
    const end = rest.indexOf(" ");
    if (end < 0) return null;
    prefix = rest.slice(1, end);
    rest = rest.slice(end + 1).trimStart();
  }
  const trailingIdx = rest.indexOf(" :");
  const trailing = trailingIdx >= 0 ? rest.slice(trailingIdx + 2) : undefined;
  const head = (trailingIdx >= 0 ? rest.slice(0, trailingIdx) : rest).split(" ").filter(Boolean);
  const command = head.shift();
  if (!command) return null;
  const params = trailing !== undefined ? [...head, trailing] : head;
  return { tags, prefix, command, params };
}

