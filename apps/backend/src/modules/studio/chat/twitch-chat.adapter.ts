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

export class TwitchChatAdapter implements ChatAdapter {
  readonly platform = "twitch" as const;
  private socket: WebSocket | null = null;
  private stopped = false;
  private attempts = 0;
  private connectedAt = 0;
  private retryTimer: NodeJS.Timeout | null = null;
  private idleTimer: NodeJS.Timeout | null = null;
  private readonly recent = new RecentIds();

  constructor(
    readonly channel: string,
    private readonly streamId: string,
    private readonly events: ChatAdapterEvents
  ) {
    if (!TWITCH_LOGIN_PATTERN.test(channel)) throw new Error("Invalid Twitch channel name");
  }

  start(): void {
    this.stopped = false;
    this.connect();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.retryTimer = this.idleTimer = null;
    const socket = this.socket;
    this.socket = null;
    socket?.close();
    this.events.onStatus("DISCONNECTED");
  }

  private connect() {
    this.attempts += 1;
    this.events.onStatus(this.attempts === 1 ? "CONNECTING" : "RECONNECTING", undefined, this.attempts);

    const socket = new WebSocket(TWITCH_IRC_URL);
    this.socket = socket;

    socket.addEventListener("open", () => {
      socket.send("CAP REQ :twitch.tv/tags twitch.tv/commands");
      socket.send("PASS SCHMOOPIIE");
      socket.send(`NICK justinfan${Math.floor(10000 + Math.random() * 89999)}`);
      socket.send(`JOIN #${this.channel}`);
      this.bumpIdle();
    });
    socket.addEventListener("message", (ev) => {
      this.bumpIdle();
      const data = typeof ev.data === "string" ? ev.data : "";
      for (const raw of data.split("\r\n")) this.handleLine(raw);
    });
    socket.addEventListener("close", () => {
      if (this.socket === socket) this.scheduleReconnect("Connection closed");
    });
    socket.addEventListener("error", () => {
      // "close" follows; nothing else to do here.
    });
  }

  private handleLine(raw: string) {
    const line = parseIrcLine(raw);
    if (!line) return;
    switch (line.command) {
      case "PING":
        this.socket?.send(`PONG :${line.params[0] ?? "tmi.twitch.tv"}`);
        return;
      case "ROOMSTATE":
        // Sent once the JOIN succeeded.
        this.connectedAt = Date.now();
        this.events.onStatus("CONNECTED", undefined, this.attempts);
        return;
      case "RECONNECT":
        // Twitch asks clients to reconnect before server maintenance.
        this.socket?.close();
        return;
      case "NOTICE":
        if (/msg_channel_suspended|msg_banned/.test(line.tags["msg-id"] ?? "")) {
          this.fail(line.params[1] || "Channel unavailable");
        }
        return;
      case "CLEARMSG": {
        const target = line.tags["target-msg-id"];
        if (target) this.events.onDeletion({ platform: "twitch", ids: [`twitch:${target}`] });
        return;
      }
      case "CLEARCHAT": {
        const user = line.params[1];
        if (user) this.events.onDeletion({ platform: "twitch", username: user });
        return;
      }
      case "PRIVMSG": {
        const msg = normalizeTwitchPrivmsg(line, this.streamId, this.channel);
        if (msg && !this.recent.seen(msg.id)) this.events.onMessage(msg);
        return;
      }
    }
  }

  private bumpIdle() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.socket?.close(), IDLE_TIMEOUT_MS);
  }

  private fail(reason: string) {
    this.stopped = true;
    this.socket?.close();
    this.socket = null;
    this.events.onStatus("FAILED", reason, this.attempts);
  }

  private scheduleReconnect(reason: string) {
    this.socket = null;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.stopped) return;
    if (this.connectedAt && Date.now() - this.connectedAt >= HEALTHY_AFTER_MS) this.attempts = 0;
    this.connectedAt = 0;
    if (this.attempts >= MAX_ATTEMPTS) {
      this.events.onStatus("FAILED", `${reason}; gave up after ${this.attempts} attempts`, this.attempts);
      return;
    }
    const delay = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** Math.max(0, this.attempts - 1));
    this.events.onStatus("RECONNECTING", reason, this.attempts);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (!this.stopped) this.connect();
    }, delay);
  }
}
