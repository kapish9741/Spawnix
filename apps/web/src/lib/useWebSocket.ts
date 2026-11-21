import { useState, useEffect, useRef, useCallback } from "react";
import { WS_BASE_URL, getDynamicWsBase, subscribeNetworkLogs, refreshAccessToken } from "./api";
import type { PredictionDto, LeaderboardEntryDto, SuperChatDto } from "@repo/common";

/** True if the JWT's exp has passed (or it can't be read). Signature is not checked; the server does that. */
function isJwtExpired(token: string): boolean {
  try {
    const part = token.split(".")[1];
    if (!part) return true;
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof json.exp !== "number" || json.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}

export type WsStatus = "DISCONNECTED" | "CONNECTING" | "CONNECTED" | "ERROR";

export interface ChatMessageItem {
  id: string;
  roomId: string;
  userId: string;
  username: string;
  displayName?: string;
  avatarUrl?: string | null;
  message: string;
  timestamp: string;
  isSystem?: boolean;
  userLevel?: number;
  userXp?: number;
  topRank?: number;
  isSuperChat?: boolean;
  superChat?: {
    amount: number;
    currency: string;
  };
}


export interface StreamLifecycleEvent {
  type: "stream.started" | "stream.ended";
  streamId: string;
  receivedAt: number;
}

const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 15000;

/**
 * Realtime connection. Without a token the socket connects as a guest:
 * it can watch rooms (and counts as a viewer) but cannot chat.
 * Pass an empty activeRoom to stay connected without joining a room (global events only).
 */
export interface ServerEventEnvelope {
  type: string;
  requestId?: string;
  payload?: any;
}

export interface UseSpawniXWebSocketOptions {
  /** Additional rooms held for the life of the connection (e.g. the creator's studio room). */
  extraRooms?: string[];
  /**
   * Keep chat messages in this hook's state (default true). Pass false when a child
   * component consumes chat via subscribe(), so each message doesn't re-render the owner.
   */
  trackMessages?: boolean;
}

export function useSpawniXWebSocket(
  token: string | null,
  activeRoom: string,
  options: UseSpawniXWebSocketOptions = {}
) {
  const extraRoomsKey = (options.extraRooms ?? []).filter(Boolean).sort().join("|");
  const trackMessagesRef = useRef(options.trackMessages !== false);
  trackMessagesRef.current = options.trackMessages !== false;
  const [status, setStatus] = useState<WsStatus>("DISCONNECTED");
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [lastError, setLastError] = useState<string | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [viewerCount, setViewerCount] = useState<number>(0);
  const [activePrediction, setActivePrediction] = useState<PredictionDto | null>(null);
  const [top3Leaderboard, setTop3Leaderboard] = useState<LeaderboardEntryDto[]>([]);
  const [superChats, setSuperChats] = useState<SuperChatDto[]>([]);
  const [isGuest, setIsGuest] = useState<boolean>(!token);
  const [lastStreamEvent, setLastStreamEvent] = useState<StreamLifecycleEvent | null>(null);
  const reconnectAttemptRef = useRef(0);
  // Token obtained by refreshing after an auth rejection; replaces the prop token until the prop changes.
  const refreshedTokenRef = useRef<string | null>(null);
  const connectRef = useRef<() => void>(() => {});
  // Read inside socket handlers so switching rooms doesn't tear down the connection.
  const activeRoomRef = useRef(activeRoom);
  activeRoomRef.current = activeRoom;
  const joinedRoomRef = useRef<string | null>(null);

  // Party event listeners: components can register handlers
  const partyEventListenersRef = useRef<Set<(data: any) => void>>(new Set());
  // Raw event listeners: lets high-rate consumers (audio meters, studio panels) read events
  // without pushing them through this hook's React state.
  const eventListenersRef = useRef<Set<(data: ServerEventEnvelope) => void>>(new Set());

  const wsRef = useRef<WebSocket | null>(null);
  const pingStartRef = useRef<number | null>(null);
  const reconnectTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const disconnect = useCallback(() => {
    if (reconnectTimeoutRef.current) {
      clearTimeout(reconnectTimeoutRef.current);
      reconnectTimeoutRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onclose = null;
      wsRef.current.onerror = null;
      wsRef.current.onmessage = null;
      wsRef.current.close();
      wsRef.current = null;
    }
    setStatus("DISCONNECTED");
  }, []);

  const sendEvent = useCallback((eventObj: object) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      const payload = JSON.stringify(eventObj);
      wsRef.current.send(payload);
      return true;
    }
    return false;
  }, []);

  const connect = useCallback(() => {
    disconnect();
    setStatus("CONNECTING");
    setLastError(null);

    try {
      const baseUrl = getDynamicWsBase();
      const authToken = refreshedTokenRef.current ?? token;
      const url = authToken ? `${baseUrl}?token=${encodeURIComponent(authToken)}` : baseUrl;
      const ws = new WebSocket(url);
      wsRef.current = ws;
      let opened = false;

      ws.onopen = () => {
        opened = true;
        setStatus("CONNECTED");
        setLastError(null);
        reconnectAttemptRef.current = 0;
        // Room join happens in the effect below once status flips to CONNECTED.
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          
          if (data.type === "connection.ready") {
            setIsGuest(Boolean(data.payload?.isGuest));
          } else if (data.type === "stream.started" || data.type === "stream.ended") {
            setLastStreamEvent({
              type: data.type,
              streamId: data.payload?.streamId || "",
              receivedAt: Date.now(),
            });
          } else if (data.type === "chat.message" || data.type === "chat.broadcast") {
            const rawTs = data.payload?.createdAt;
            const formattedTime = rawTs
              ? typeof rawTs === "number" || !isNaN(Date.parse(rawTs))
                ? new Date(rawTs).toLocaleTimeString()
                : String(rawTs)
              : new Date().toLocaleTimeString();

            const msg: ChatMessageItem = {
              id: data.payload?.id || Math.random().toString(36).substring(2, 9),
              roomId: data.payload?.roomId || activeRoomRef.current,
              userId: data.payload?.userId || "unknown",
              username: data.payload?.username || "Anonymous",
              displayName: data.payload?.displayName || data.payload?.username || "Anonymous",
              avatarUrl: data.payload?.avatarUrl || null,
              message: data.payload?.message || "",
              timestamp: formattedTime,
              isSystem: Boolean(data.payload?.isSystem),
              userLevel: typeof data.payload?.userLevel === "number" ? data.payload.userLevel : 1,
              userXp: typeof data.payload?.userXp === "number" ? data.payload.userXp : 0,
              topRank: typeof data.payload?.topRank === "number" ? data.payload.topRank : undefined,
            };
            if (trackMessagesRef.current) setMessages((prev) => {
              if (prev.some((m) => m.id === msg.id)) return prev;
              return [...prev.slice(-150), msg];
            });
          } else if (data.type === "superchat.message") {
            const sc = data.payload;
            if (sc) {
              const rawTs = sc.createdAt;
              const formattedTime = rawTs
                ? typeof rawTs === "number" || !isNaN(Date.parse(rawTs))
                  ? new Date(rawTs).toLocaleTimeString()
                  : String(rawTs)
                : new Date().toLocaleTimeString();

              const msg: ChatMessageItem = {
                id: sc.id || Math.random().toString(36).substring(2, 9),
                roomId: sc.roomId || activeRoomRef.current,
                userId: sc.userId || "unknown",
                username: sc.displayName || sc.username || "Anonymous",
                message: sc.message || "",
                timestamp: formattedTime,
                isSystem: false,
                userLevel: sc.userLevel ?? 1,
                isSuperChat: true,
                superChat: {
                  amount: sc.amount,
                  currency: sc.currency || "PTS",
                },
              };
              if (trackMessagesRef.current) setMessages((prev) => {
                if (prev.some((m) => m.id === msg.id)) return prev;
                return [...prev.slice(-150), msg];
              });
              setSuperChats((prev) => [sc, ...prev.slice(0, 19)]);
            }
          } else if (
            data.type === "prediction.created" ||
            data.type === "prediction.entry_added" ||
            data.type === "prediction.locked" ||
            data.type === "prediction.resolved"
          ) {
            setActivePrediction(data.payload);
          } else if (data.type === "leaderboard.top_updated") {
            if (Array.isArray(data.payload?.top3)) {
              setTop3Leaderboard(data.payload.top3);
            }
          } else if (data.type === "chat.message_deleted") {
            const deletedId = data.payload?.messageId;
            if (deletedId) {
              if (trackMessagesRef.current) setMessages((prev) => prev.filter((m) => m.id !== deletedId));
            }
          } else if (data.type === "chat.user_banned" || data.type === "chat.user_timed_out") {
            // Clear the restricted user's messages from the log, like other platforms do.
            const targetId = data.payload?.userId;
            if (targetId && trackMessagesRef.current) {
              setMessages((prev) => {
                const name = prev.find((m) => m.userId === targetId);
                const label = name ? name.displayName || name.username : "A user";
                const what = data.type === "chat.user_banned" ? "was banned" : "was timed out";
                return [
                  ...prev.filter((m) => m.userId !== targetId),
                  {
                    id: `mod-${targetId}-${Date.now()}`,
                    roomId: activeRoomRef.current,
                    userId: "system",
                    username: "System",
                    message: `${label} ${what}`,
                    timestamp: new Date().toLocaleTimeString(),
                    isSystem: true,
                  },
                ];
              });
            }
          } else if (data.type === "room.joined") {
            // Extra rooms (studio) don't affect the viewer count or chat log.
            if (data.payload?.roomId !== activeRoomRef.current) return;
            if (typeof data.payload?.viewers === "number") {
              setViewerCount(data.payload.viewers);
            }
            if (trackMessagesRef.current) setMessages((prev) => [
              ...prev,
              {
                id: Math.random().toString(36),
                roomId: activeRoomRef.current,
                userId: "system",
                username: "System",
                message: `Joined room: ${data.payload?.roomId || activeRoomRef.current}`,
                timestamp: new Date().toLocaleTimeString(),
                isSystem: true,
              },
            ]);
          } else if (data.type === "presence.viewers") {
            if (typeof data.payload?.viewers === "number" && data.payload?.roomId === activeRoomRef.current) {
              setViewerCount(data.payload.viewers);
            }
          } else if (data.type === "presence.pong") {
            if (pingStartRef.current) {
              setLatencyMs(Date.now() - pingStartRef.current);
              pingStartRef.current = null;
            }
          } else if (data.type === "error") {
            setLastError(data.payload?.message || "WebSocket Error event received");
          }

          eventListenersRef.current.forEach((fn) => {
            try {
              fn(data);
            } catch {
              // a faulty listener must not break the socket handler
            }
          });

          // Relay party-specific events to registered listeners
          if (typeof data.type === "string" && data.type.startsWith("party.")) {
            partyEventListenersRef.current.forEach((fn) => fn(data));
          }
        } catch {
          // non-JSON message
        }
      };


      ws.onerror = (e) => {
        setLastError("WebSocket connection encountered an error");
        setStatus("ERROR");
      };

      ws.onclose = (e) => {
        setStatus("DISCONNECTED");
        if (e.code === 1008 || e.code === 4001 || e.code === 403) {
          setLastError(`Authentication failed (code ${e.code})`);
          return;
        }
        // Unexpected drop (server restart, network blip): reconnect with capped exponential backoff + jitter.
        const scheduleReconnect = () => {
          const attempt = reconnectAttemptRef.current++;
          const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** attempt) * (0.5 + Math.random() / 2);
          reconnectTimeoutRef.current = setTimeout(() => connectRef.current(), delay);
        };
        // A token rejected during the upgrade (401) surfaces as 1006 before onopen, so retrying
        // the same expired token would loop forever. Refresh it first, or stop if the session is gone.
        if (!opened && authToken && isJwtExpired(authToken)) {
          void refreshAccessToken().then((fresh) => {
            if (wsRef.current !== ws) return; // superseded by a newer connect/disconnect
            if (!fresh) {
              setLastError("Session expired. Please sign in again.");
              return;
            }
            refreshedTokenRef.current = fresh;
            scheduleReconnect();
          });
          return;
        }
        scheduleReconnect();
      };
    } catch (err: any) {
      setStatus("ERROR");
      setLastError(err?.message || "Failed to initialize WebSocket");
    }
  }, [token, disconnect]);

  // Hold extra rooms while connected (server de-duplicates repeated joins).
  const joinedExtraRef = useRef<string[]>([]);
  useEffect(() => {
    if (status !== "CONNECTED") {
      joinedExtraRef.current = [];
      return;
    }
    const next = extraRoomsKey ? extraRoomsKey.split("|") : [];
    for (const r of joinedExtraRef.current) {
      if (!next.includes(r)) sendEvent({ type: "room.leave", roomId: r });
    }
    for (const r of next) {
      if (!joinedExtraRef.current.includes(r)) sendEvent({ type: "room.join", roomId: r });
    }
    joinedExtraRef.current = next;
  }, [extraRoomsKey, status, sendEvent]);

  // Join the active room once connected; leave the previous one when switching rooms.
  useEffect(() => {
    if (status !== "CONNECTED") {
      joinedRoomRef.current = null;
      return;
    }
    if (joinedRoomRef.current === activeRoom) return;
    if (joinedRoomRef.current) {
      sendEvent({ type: "room.leave", roomId: joinedRoomRef.current });
    }
    if (activeRoom) sendEvent({ type: "room.join", roomId: activeRoom });
    joinedRoomRef.current = activeRoom || null;
    setViewerCount(0);
  }, [activeRoom, status, sendEvent]);

  connectRef.current = connect;

  // (Re)connect whenever the identity changes; guests connect without a token.
  useEffect(() => {
    refreshedTokenRef.current = null;
    connect();
  }, [token, connect]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

  const sendChatMessage = useCallback(
    (message: string) => {
      if (!message.trim()) return false;
      return sendEvent({
        type: "chat.send",
        roomId: activeRoom,
        message: message.trim(),
      });
    },
    [activeRoom, sendEvent]
  );

  const ping = useCallback(() => {
    pingStartRef.current = Date.now();
    return sendEvent({ type: "presence.ping" });
  }, [sendEvent]);

  const timeoutUser = useCallback(
    (targetUserId: string, durationSeconds = 300) => {
      return sendEvent({
        type: "chat.timeout",
        roomId: activeRoom,
        userId: targetUserId,
        durationSeconds,
      });
    },
    [activeRoom, sendEvent]
  );

  const banUser = useCallback(
    (userId: string, reason?: string) => sendEvent({ type: "chat.ban", roomId: activeRoom, userId, reason }),
    [activeRoom, sendEvent]
  );

  const unbanUser = useCallback(
    (userId: string) => sendEvent({ type: "chat.unban", roomId: activeRoom, userId }),
    [activeRoom, sendEvent]
  );

  const deleteChatMessage = useCallback(
    (messageId: string) => {
      return sendEvent({
        type: "chat.delete",
        roomId: activeRoom,
        messageId,
      });
    },
    [activeRoom, sendEvent]
  );

  const subscribe = useCallback((handler: (data: ServerEventEnvelope) => void) => {
    eventListenersRef.current.add(handler);
    return () => {
      eventListenersRef.current.delete(handler);
    };
  }, []);

  const onPartyEvent = useCallback((handler: (data: any) => void) => {
    partyEventListenersRef.current.add(handler);
    return () => {
      partyEventListenersRef.current.delete(handler);
    };
  }, []);

  return {
    status,
    messages,
    viewerCount,
    lastError,
    latencyMs,
    activePrediction,
    setActivePrediction,
    top3Leaderboard,
    superChats,
    isGuest,
    lastStreamEvent,
    connect,
    disconnect,
    sendChatMessage,
    sendEvent,
    ping,
    timeoutUser,
    banUser,
    unbanUser,
    deleteChatMessage,
    onPartyEvent,
    subscribe,
    clearMessages: () => setMessages([]),
  };
}

