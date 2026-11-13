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

/** Twitch `emotes` tag: "25:0-4,12-16/1902:6-10" (code-point offsets). */
export function parseTwitchEmotes(tag: string | undefined, text: string): UnifiedChatEmote[] {
  if (!tag) return [];
  const chars = Array.from(text);
  const emotes: UnifiedChatEmote[] = [];
  for (const part of tag.split("/")) {
    const [id, rangeList] = part.split(":");
    if (!id || !rangeList || !/^[A-Za-z0-9_]+$/.test(id)) continue;
    const ranges: Array<[number, number]> = [];
    for (const r of rangeList.split(",")) {
      const [a, b] = r.split("-").map((n) => Number.parseInt(n, 10));
      if (Number.isInteger(a) && Number.isInteger(b) && a >= 0 && b >= a && b < chars.length) ranges.push([a, b]);
    }
    if (!ranges.length) continue;
    emotes.push({
      id,
      name: chars.slice(ranges[0][0], ranges[0][1] + 1).join(""),
      url: `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/1.0`,
      ranges,
    });
  }
  return emotes;
}

function parseBadges(tag: string | undefined): UnifiedChatBadge[] {
  if (!tag) return [];
  return tag
    .split(",")
    .map((b) => b.split("/")[0])
    .filter((id): id is string => Boolean(id))
    .map((id) => ({ id, label: id.replace(/_/g, " ") }));
}

/** Converts a PRIVMSG into the normalized format, or null if it isn't a usable chat line. */
export function normalizeTwitchPrivmsg(line: IrcLine, streamId: string, channel: string): UnifiedChatMessage | null {
  if (line.command !== "PRIVMSG") return null;
  const msgId = line.tags["id"];
  let text = line.params[1] ?? "";
  if (!msgId || !text) return null;
  // /me actions arrive as CTCP ACTION.
  const action = /^\u0001ACTION (.*)\u0001$/.exec(text);
  if (action) text = action[1];
  const login = line.prefix.split("!")[0] || "unknown";
  const sentTs = Number.parseInt(line.tags["tmi-sent-ts"] ?? "", 10);
  return {
    id: `twitch:${msgId}`,
    platform: "twitch",
    platformMessageId: msgId,
    streamId,
    channel,
    username: login,
    displayName: line.tags["display-name"] || login,
    text,
    timestamp: new Date(Number.isFinite(sentTs) ? sentTs : Date.now()).toISOString(),
    badges: parseBadges(line.tags["badges"]),
    emotes: parseTwitchEmotes(line.tags["emotes"], text),
    metadata: { color: line.tags["color"] || null, action: Boolean(action) },
  };
}

