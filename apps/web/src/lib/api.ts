import type {
  ChannelDto,
  ClipDto,
  ModerationStateDto,
  NotificationPageDto,
  VodDto,
  ChatSourceStatusPayload,
  DestinationPlatform,
  EffectSettings,
  LiveChannelSummaryDto,
  StreamDestinationDto,
  StudioAudioMonitorStatusPayload,
} from "@repo/common";

export interface StudioStateDto {
  destinations: StreamDestinationDto[];
  audioMonitor: StudioAudioMonitorStatusPayload | null;
  chatSources: ChatSourceStatusPayload[];
  effects: EffectSettings;
}

export function getDynamicApiBase(): string {
  if (typeof window !== "undefined" && window.location.port !== "3002") {
    return window.location.origin;
  }
  return process.env.NEXT_PUBLIC_API_URL || "http://localhost:5002";
}

export function getDynamicWsBase(): string {
  if (typeof window !== "undefined" && window.location.port !== "3002") {
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${window.location.host}/ws`;
  }
  return process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8080/ws";
}

export const API_BASE_URL = getDynamicApiBase();
export const WS_BASE_URL = getDynamicWsBase();

export interface NetworkLogItem {
  id: string;
  timestamp: string;
  method: string;
  url: string;
  status: number | "ERR";
  durationMs: number;
  requestBody?: unknown;
  responseBody?: unknown;
  error?: string;
}

type LogListener = (log: NetworkLogItem) => void;
const logListeners = new Set<LogListener>();

export function subscribeNetworkLogs(listener: LogListener) {
  logListeners.add(listener);
  return () => {
    logListeners.delete(listener);
  };
}

const SECRET_FIELDS = new Set(["password", "streamKey", "accessToken", "refreshToken", "hlsUrl", "embedUrl", "webrtcUrl"]);

/** Strips credentials (stream keys, tokens, key-bearing URLs) before anything reaches the in-app network log. */
export function redactSecrets(value: unknown, depth = 0): unknown {
  if (depth > 6 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => redactSecrets(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SECRET_FIELDS.has(k) && v ? "[redacted]" : redactSecrets(v, depth + 1);
  }
  return out;
}

function broadcastLog(log: NetworkLogItem) {
  const safe = { ...log, requestBody: redactSecrets(log.requestBody), responseBody: redactSecrets(log.responseBody) };
  logListeners.forEach((l) => l(safe));
}

export const LOCAL_STORAGE_TOKEN = "spawnix_dev_token";
export const LOCAL_STORAGE_USER = "spawnix_dev_user";
export const LOCAL_STORAGE_REFRESH = "spawnix_dev_refresh_token";

export function getStoredAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(LOCAL_STORAGE_TOKEN);
  } catch {
    return null;
  }
}

export function getStoredRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(LOCAL_STORAGE_REFRESH);
  } catch {
    return null;
  }
}

export function setStoredSession(accessToken: string, refreshToken?: string, user?: any) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(LOCAL_STORAGE_TOKEN, accessToken);
    if (refreshToken) localStorage.setItem(LOCAL_STORAGE_REFRESH, refreshToken);
    if (user) localStorage.setItem(LOCAL_STORAGE_USER, JSON.stringify(user));
  } catch {}
}

export const SESSION_CHANGED_EVENT = "spawnix:session-changed";

function notifySessionChanged() {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(SESSION_CHANGED_EVENT));
}

/** Saves tokens (and user, when present) from a successful auth response. */
function persistSession<T extends { accessToken?: string; refreshToken?: string; user?: unknown }>(
  res: { success: boolean; data?: T; error?: string; status: number }
) {
  if (res.success && res.data?.accessToken) {
    setStoredSession(res.data.accessToken, res.data.refreshToken, res.data.user);
    notifySessionChanged();
  }
  return res;
}

export function clearStoredSession() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(LOCAL_STORAGE_TOKEN);
    localStorage.removeItem(LOCAL_STORAGE_REFRESH);
    localStorage.removeItem(LOCAL_STORAGE_USER);
  } catch {}
  notifySessionChanged();
}

let refreshPromise: Promise<string | null> | null = null;

export async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const storedRefreshToken = getStoredRefreshToken();
      const res = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ refreshToken: storedRefreshToken || undefined }),
      });

      if (!res.ok) {
        clearStoredSession();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("spawnix:session-expired"));
        }
        return null;
      }

      const json = await res.json();
      const newAccessToken = json?.data?.accessToken;
      const newRefreshToken = json?.data?.refreshToken;
      if (newAccessToken) {
        setStoredSession(newAccessToken, newRefreshToken);
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("spawnix:token-refreshed", {
              detail: { accessToken: newAccessToken, refreshToken: newRefreshToken },
            })
          );
        }
        return newAccessToken;
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function requestApi<T = unknown>(
  path: string,
  options: RequestInit & { token?: string | null; skipAutoRefresh?: boolean } = {}
): Promise<{ success: boolean; data?: T; error?: string; status: number }> {
  const { token, skipAutoRefresh, ...fetchOptions } = options;
  const effectiveToken = token !== undefined ? token : getStoredAccessToken();
  const url = `${getDynamicApiBase()}${path}`;
  const startTime = Date.now();

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };

  if (effectiveToken) {
    headers["Authorization"] = `Bearer ${effectiveToken}`;
  }

  let requestBodyParsed: unknown;
  if (fetchOptions.body && typeof fetchOptions.body === "string") {
    try {
      requestBodyParsed = JSON.parse(fetchOptions.body);
    } catch {
      requestBodyParsed = fetchOptions.body;
    }
  }

  try {
    const res = await fetch(url, {
      ...fetchOptions,
      headers,
      credentials: "include", // for refresh token cookie
    });

    const durationMs = Date.now() - startTime;
    const text = await res.text();
    let json: any;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text };
    }

    // Auto-refresh token if 401 received on a non-auth endpoint
    const isAuthEndpoint = path.startsWith("/api/v1/auth/") || path === "/api/health";
    if (res.status === 401 && !isAuthEndpoint && !skipAutoRefresh) {
      const refreshedToken = await refreshAccessToken();
      if (refreshedToken) {
        return requestApi<T>(path, {
          ...options,
          token: refreshedToken,
          skipAutoRefresh: true,
        });
      }
    }

    const logItem: NetworkLogItem = {
      id: Math.random().toString(36).substring(2, 9),
      timestamp: new Date().toLocaleTimeString(),
      method: fetchOptions.method || "GET",
      url: path,
      status: res.status,
      durationMs,
      requestBody: requestBodyParsed,
      responseBody: json,
    };

    if (!res.ok) {
      const errMsg =
        typeof json?.error === "string"
          ? json.error
          : json?.error?.message || `HTTP ${res.status}: ${res.statusText}`;
      logItem.error = errMsg;
      broadcastLog(logItem);
      return { success: false, error: errMsg, status: res.status, data: json?.data };
    }

    broadcastLog(logItem);
    return {
      success: true,
      data: json?.data !== undefined ? json.data : json,
      status: res.status,
    };
  } catch (err: any) {
    const durationMs = Date.now() - startTime;
    const errorMsg = err?.message || "Network error";
    broadcastLog({
      id: Math.random().toString(36).substring(2, 9),
      timestamp: new Date().toLocaleTimeString(),
      method: fetchOptions.method || "GET",
      url: path,
      status: "ERR",
      durationMs,
      requestBody: requestBodyParsed,
      error: errorMsg,
    });
    return { success: false, error: errorMsg, status: 0 };
  }
}

export const WS_HTTP_BASE_URL =
  (process.env.NEXT_PUBLIC_WS_URL || "ws://localhost:8080/ws")
    .replace(/^ws:\/\//, "http://")
    .replace(/^wss:\/\//, "https://")
    .replace(/\/ws$/, "");

export const api = {
  studio: {
    getState: (token?: string | null) => requestApi<StudioStateDto>("/api/v1/studio/state", { token }),
    saveDestination: (
      token: string | null | undefined,
      platform: DestinationPlatform,
      data: { ingestUrl?: string; streamKey?: string; enabled?: boolean; chatChannel?: string }
    ) =>
      requestApi<StreamDestinationDto>(`/api/v1/studio/destinations/${platform.toLowerCase()}`, {
        method: "PUT",
        token,
        body: JSON.stringify(data),
      }),
    deleteDestination: (token: string | null | undefined, platform: DestinationPlatform) =>
      requestApi<StreamDestinationDto>(`/api/v1/studio/destinations/${platform.toLowerCase()}`, { method: "DELETE", token }),
    retryDestination: (token: string | null | undefined, platform: DestinationPlatform) =>
      requestApi<StreamDestinationDto>(`/api/v1/studio/destinations/${platform.toLowerCase()}/retry`, { method: "POST", token }),
    saveEffects: (token: string | null | undefined, settings: EffectSettings) =>
      requestApi<EffectSettings>("/api/v1/studio/effects", { method: "PUT", token, body: JSON.stringify(settings) }),
  },
  channels: {
    get: (username: string, token?: string | null) =>
      requestApi<ChannelDto>(`/api/v1/channels/${encodeURIComponent(username)}`, { token }),
    listLive: (limit = 24) =>
      requestApi<LiveChannelSummaryDto[]>(`/api/v1/channels/live?limit=${limit}`),
    listFollowing: (token?: string | null) =>
      requestApi<Array<{ creator: ChannelDto["creator"]; roomId: string; isLive: boolean }>>(
        "/api/v1/channels/following",
        { token }
      ),
    follow: (username: string, token?: string | null) =>
      requestApi<{ following: boolean; followerCount: number }>(
        `/api/v1/channels/${encodeURIComponent(username)}/follow`,
        { method: "POST", token }
      ),
    unfollow: (username: string, token?: string | null) =>
      requestApi<{ following: boolean; followerCount: number }>(
        `/api/v1/channels/${encodeURIComponent(username)}/follow`,
        { method: "DELETE", token }
      ),
  },
  health: {
    checkHealth: () => requestApi<{ status: string; service: string }>("/api/health"),
    checkLiveness: () => requestApi<{ status: string }>("/health"),
    checkReadiness: () => requestApi<{ status: string; checks?: any }>("/ready"),
    checkWsHealth: async (): Promise<{ success: boolean; status: number }> => {
      try {
        const res = await fetch(`${WS_HTTP_BASE_URL}/health`);
        return { success: res.ok, status: res.status };
      } catch {
        return { success: false, status: 0 };
      }
    },
  },
  // Every successful sign-in/refresh is persisted here, so the session survives navigation
  // no matter which page or component performed it. Logout always clears it.
  auth: {
    register: async (body: { email: string; username: string; password: string; displayName?: string }) =>
      persistSession(
        await requestApi<{ user: any; accessToken: string; expiresIn: number; refreshToken?: string }>("/api/v1/auth/register", {
          method: "POST",
          body: JSON.stringify(body),
          skipAutoRefresh: true,
        })
      ),
    login: async (body: { login: string; password: string }) =>
      persistSession(
        await requestApi<{ user: any; accessToken: string; expiresIn: number; refreshToken?: string }>("/api/v1/auth/login", {
          method: "POST",
          body: JSON.stringify(body),
          skipAutoRefresh: true,
        })
      ),
    refresh: async (refreshToken?: string) =>
      persistSession(
        await requestApi<{ accessToken: string; expiresIn: number; refreshToken?: string }>("/api/v1/auth/refresh", {
          method: "POST",
          body: JSON.stringify({ refreshToken: refreshToken || getStoredRefreshToken() || undefined }),
          skipAutoRefresh: true,
        })
      ),
    logout: async () => {
      const res = await requestApi<{ loggedOut: boolean }>("/api/v1/auth/logout", {
        method: "POST",
        skipAutoRefresh: true,
      });
      // Clear locally even if the server call failed: the user asked to sign out.
      clearStoredSession();
      return res;
    },
    me: (token?: string) =>
      requestApi<any>("/api/v1/auth/me", {
        token,
      }),
  },
  users: {
    list: (limit = 20) =>
      requestApi<{ items: any[]; nextCursor?: string | null }>(`/api/v1/users?limit=${limit}`),
    getByUsername: (username: string) =>
      requestApi<any>(`/api/v1/users/${encodeURIComponent(username)}`),
    getProfile: (token?: string) =>
      requestApi<any>("/api/v1/users/me/profile", { token }),
    updateProfile: (
      token: string,
      data: { displayName?: string; bio?: string; avatarUrl?: string; bannerUrl?: string }
    ) =>
      requestApi<any>("/api/v1/users/me/profile", {
        method: "PATCH",
        token,
        body: JSON.stringify(data),
      }),
  },
  stream: {
    list: () => requestApi<any[]>("/api/v1/stream/list"),
    getConfig: (token?: string) =>
      requestApi<{
        serverUrl: string;
        streamKey: string;
        keyLast4: string;
        hlsUrl: string;
        embedUrl: string;
        webrtcUrl: string;
        createdAt: string;
      }>("/api/v1/stream/config", { token }),
    regenerateKey: (token?: string) =>
      requestApi<{
        serverUrl: string;
        streamKey: string;
        keyLast4: string;
        hlsUrl: string;
        embedUrl: string;
        webrtcUrl: string;
        createdAt: string;
      }>("/api/v1/stream/key/regenerate", { method: "POST", token }),
    getStatus: (token?: string) =>
      requestApi<{
        isLive: boolean;
        activeStreamId?: string;
        streamTitle?: string;
        streamDescription?: string;
        thumbnailUrl?: string;
        streamCategory?: string;
        startedAt?: string;
        viewerCount?: number;
        totalViews?: number;
        peakViewers?: number;
      }>("/api/v1/stream/status", { token }),
    updateSetup: (
      token: string | undefined,
      data: { title?: string; description?: string; thumbnailUrl?: string; streamCategory?: string }
    ) =>
      requestApi<any>("/api/v1/stream/setup", {
        method: "POST",
        token,
        body: JSON.stringify(data),
      }),
    goLive: (token?: string) =>
      requestApi<any>("/api/v1/stream/go-live", { method: "POST", token }),
    endStream: (token?: string) =>
      requestApi<any>("/api/v1/stream/end", { method: "POST", token }),
    getPublicStatus: (username?: string) =>
      requestApi<{
        isLive: boolean;
        streamId?: string;
        streamTitle: string;
        streamDescription?: string;
        thumbnailUrl?: string;
        streamCategory?: string;
        startedAt?: string;
        viewerCount: number;
        totalViews: number;
        peakViewers: number;
        hlsUrl: string | null;
        transcodingStatus?: string;
        availableQualities?: string[];
        masterPlaylistUrl?: string | null;
        creator: {
          id: string;
          username: string;
          displayName: string;
          avatarUrl?: string;
        } | null;
      }>(`/api/v1/stream/public/status${username ? `?username=${encodeURIComponent(username)}` : ""}`),
    getQualities: (streamId: string) =>
      requestApi<{
        streamId: string;
        status: string;
        availableQualities: string[];
        masterPlaylistUrl?: string;
      }>(`/api/v1/stream/transcoder/${encodeURIComponent(streamId)}/qualities`),
    recordView: (
      data: { streamId: string; durationSeconds?: number },
      token?: string
    ) =>
      requestApi<{ totalViews: number; watchedDuration?: number }>("/api/v1/stream/watch", {
        method: "POST",
        token,
        body: JSON.stringify(data),
      }),
    getWatchHistory: (token?: string) =>
      requestApi<Array<{
        id: string;
        userId: string;
        streamId: string;
        watchedDuration: number;
        lastWatchedAt: string;
        createdAt: string;
        stream: {
          id: string;
          title: string;
          description: string | null;
          thumbnailUrl: string | null;
          streamCategory: string | null;
          isLive: boolean;
          totalViews: number;
          startedAt: string | null;
          endedAt: string | null;
          user: {
            id: string;
            username: string;
            displayName: string;
            avatarUrl: string | null;
          };
        };
      }>>("/api/v1/stream/watch-history", { token }),
    clearWatchHistory: (token?: string) =>
      requestApi<{ cleared: boolean }>("/api/v1/stream/watch-history", {
        method: "DELETE",
        token,
      }),
    deleteWatchHistoryItem: (id: string, token?: string) =>
      requestApi<{ deleted: boolean }>(`/api/v1/stream/watch-history/${id}`, {
        method: "DELETE",
        token,
      }),
  },
  dashboard: {
    getStats: (token?: string) =>
      requestApi<{
        totalStreams: number;
        totalHoursStreamed: number;
        totalViews: number;
        peakViewers: number;
        followerCount: number;
        isLive: boolean;
        streamTitle: string;
        streamCategory?: string;
      }>("/api/v1/dashboard/stats", { token }),
    getPastStreams: (token?: string, cursor?: string) =>
      requestApi<{
        items: any[];
        nextCursor?: string;
      }>(`/api/v1/dashboard/past-streams${cursor ? `?cursor=${cursor}` : ""}`, { token }),
    getPastStream: (id: string, token?: string) =>
      requestApi<any>(`/api/v1/dashboard/past-streams/${encodeURIComponent(id)}`, { token }),
    updatePastStream: (
      id: string,
      data: {
        title?: string;
        description?: string;
        thumbnailUrl?: string;
        streamCategory?: string;
        tags?: string[];
      },
      token?: string
    ) =>
      requestApi<any>(`/api/v1/dashboard/past-streams/${encodeURIComponent(id)}`, {
        method: "PATCH",
        token,
        body: JSON.stringify(data),
      }),
    getAnalytics: (range = "30d", token?: string) =>
      requestApi<any>(`/api/v1/dashboard/analytics?range=${encodeURIComponent(range)}`, { token }),
    getScheduled: (token?: string) =>
      requestApi<any[]>("/api/v1/dashboard/scheduled", { token }),
    scheduleStream: (
      token: string | undefined,
      data: {
        title: string;
        description?: string;
        thumbnailUrl?: string;
        streamCategory?: string;
        scheduledAt: string;
      }
    ) =>
      requestApi<any>("/api/v1/dashboard/schedule", {
        method: "POST",
        token,
        body: JSON.stringify(data),
      }),
    cancelScheduled: (token: string | undefined, id: string) =>
      requestApi<any>(`/api/v1/dashboard/scheduled/${id}`, { method: "DELETE", token }),
  },
  xp: {
    getMyLevelInfo: (token?: string) =>
      requestApi<{
        userId: string;
        username: string;
        displayName: string;
        avatarUrl?: string | null;
        progress: {
          currentLevel: number;
          nextLevel: number;
          currentXp: number;
          currentLevelXp: number;
          nextLevelXp: number;
          xpInCurrentLevel: number;
          xpNeededForNextLevel: number;
          progressPercentage: number;
          title: string;
        };
        stats: {
          totalXp: number;
          watchXp: number;
          chatXp: number;
          bonusXp: number;
        };
        recentLogs: Array<{
          id: string;
          amount: number;
          action: "WATCH_TIME" | "CHAT_MESSAGE" | "BONUS";
          metadata?: unknown;
          createdAt: string;
        }>;
      }>("/api/v1/xp/me", { token }),
    getLeaderboard: (limit = 25) =>
      requestApi<
        Array<{
          rank: number;
          userId: string;
          username: string;
          displayName: string;
          avatarUrl?: string | null;
          level: number;
          xp: number;
          title: string;
        }>
      >(`/api/v1/xp/leaderboard?limit=${limit}`),
    getUserLevel: (userId: string) =>
      requestApi<any>(`/api/v1/xp/users/${userId}`),
  },
  predictions: {
    getBalance: (token?: string) =>
      requestApi<{ virtualPoints: number; transactions: any[] }>("/api/v1/predictions/balance", { token }),
    getActive: (streamId: string, token?: string) =>
      requestApi<any>(`/api/v1/predictions/streams/${streamId}/active`, { token }),
    create: (streamId: string, question: string, token?: string) =>
      requestApi<any>(`/api/v1/predictions/streams/${streamId}`, {
        method: "POST",
        body: JSON.stringify({ question }),
        token,
      }),
    enter: (predictionId: string, data: { option: "YES" | "NO"; stake: number }, token?: string) =>
      requestApi<any>(`/api/v1/predictions/${predictionId}/enter`, {
        method: "POST",
        body: JSON.stringify(data),
        token,
      }),
    lock: (predictionId: string, token?: string) =>
      requestApi<any>(`/api/v1/predictions/${predictionId}/lock`, {
        method: "POST",
        token,
      }),
    resolve: (predictionId: string, winningOption: "YES" | "NO", token?: string) =>
      requestApi<any>(`/api/v1/predictions/${predictionId}/resolve`, {
        method: "POST",
        body: JSON.stringify({ winningOption }),
        token,
      }),
  },
  moderation: {
    getState: (username: string, token?: string | null) =>
      requestApi<ModerationStateDto>(`/api/v1/moderation/channels/${encodeURIComponent(username)}`, { token }),
    addModerator: (username: string, token?: string | null) =>
      requestApi<{ ok: true }>("/api/v1/moderation/moderators", { method: "POST", token, body: JSON.stringify({ username }) }),
    removeModerator: (userId: string, token?: string | null) =>
      requestApi<{ ok: true }>(`/api/v1/moderation/moderators/${encodeURIComponent(userId)}`, { method: "DELETE", token }),
    liftRestriction: (channelUsername: string, userId: string, token?: string | null) =>
      requestApi<{ ok: true }>(
        `/api/v1/moderation/channels/${encodeURIComponent(channelUsername)}/restrictions/${encodeURIComponent(userId)}`,
        { method: "DELETE", token }
      ),
  },
  notifications: {
    list: (token?: string | null, cursor?: string | null) =>
      requestApi<NotificationPageDto>(`/api/v1/notifications${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`, { token }),
    unreadCount: (token?: string | null) =>
      requestApi<{ unreadCount: number }>("/api/v1/notifications/unread-count", { token }),
    markRead: (token?: string | null, ids?: string[]) =>
      requestApi<{ unreadCount: number }>("/api/v1/notifications/read", { method: "POST", token, body: JSON.stringify({ ids }) }),
  },
  vods: {
    list: (username: string) => requestApi<VodDto[]>(`/api/v1/vods?username=${encodeURIComponent(username)}`),
    get: (id: string) => requestApi<VodDto>(`/api/v1/vods/${encodeURIComponent(id)}`),
    remove: (id: string, token?: string | null) =>
      requestApi<{ ok: true }>(`/api/v1/vods/${encodeURIComponent(id)}`, { method: "DELETE", token }),
  },
  clips: {
    create: (data: { streamId: string; durationSeconds: number; title?: string; endSeconds?: number }, token?: string | null) =>
      requestApi<ClipDto>("/api/v1/clips", { method: "POST", token, body: JSON.stringify(data) }),
    list: (username: string) => requestApi<ClipDto[]>(`/api/v1/clips?username=${encodeURIComponent(username)}`),
    get: (id: string) => requestApi<ClipDto>(`/api/v1/clips/${encodeURIComponent(id)}`),
    remove: (id: string, token?: string | null) =>
      requestApi<{ ok: true }>(`/api/v1/clips/${encodeURIComponent(id)}`, { method: "DELETE", token }),
  },
  superChat: {
    send: (data: { roomId: string; amount: number; message: string }, token?: string) =>
      requestApi<any>("/api/v1/super-chats", {
        method: "POST",
        body: JSON.stringify(data),
        token,
      }),
    getRecent: (roomId: string, limit = 20) =>
      requestApi<any[]>(`/api/v1/super-chats/${roomId}?limit=${limit}`),
  },
  leaderboard: {
    /** Caller's rank + neighbours (O(log N) on the server, works at any depth). */
    getMine: (token?: string | null) =>
      requestApi<{ rank: number | null; xp: number; level: number; around: any[]; totalUsers: number }>(
        "/api/v1/leaderboard/me",
        { token }
      ),
    getPaginated: (cursor?: string, limit = 20) =>
      requestApi<any>(`/api/v1/leaderboard?limit=${limit}${cursor ? `&cursor=${cursor}` : ""}`),
    getTop3: () =>
      requestApi<any[]>("/api/v1/leaderboard/top"),
  },
  watchParty: {
    listPublic: (limit = 20, cursor?: string) =>
      requestApi<{ parties: any[]; nextCursor?: string }>(`/api/v1/watch-parties?limit=${limit}${cursor ? `&cursor=${cursor}` : ""}`),
    getMine: (token?: string) =>
      requestApi<any[]>("/api/v1/watch-parties/mine", { token }),
    get: (partyId: string) =>
      requestApi<any>(`/api/v1/watch-parties/${partyId}`),
    getByInviteCode: (inviteCode: string) =>
      requestApi<any>(`/api/v1/watch-parties/invite/${inviteCode}`),
    create: (data: { name: string; description?: string; streamId?: string; isPublic?: boolean; maxMembers?: number; voiceEnabled?: boolean }, token?: string) =>
      requestApi<any>("/api/v1/watch-parties", {
        method: "POST",
        body: JSON.stringify(data),
        token,
      }),
    join: (partyId: string, token?: string, inviteCode?: string) =>
      requestApi<any>(`/api/v1/watch-parties/${partyId}/join`, {
        method: "POST",
        token,
        body: inviteCode ? JSON.stringify({ inviteCode }) : undefined,
      }),
    leave: (partyId: string, token?: string) =>
      requestApi<any>(`/api/v1/watch-parties/${partyId}/leave`, { method: "POST", token }),
    end: (partyId: string, token?: string) =>
      requestApi<any>(`/api/v1/watch-parties/${partyId}/end`, { method: "POST", token }),
    updateMute: (partyId: string, isMuted: boolean, token?: string) =>
      requestApi<any>(`/api/v1/watch-parties/${partyId}/mute`, {
        method: "PATCH",
        body: JSON.stringify({ isMuted }),
        token,
      }),
    updateStream: (partyId: string, streamId: string | null, token?: string) =>
      requestApi<any>(`/api/v1/watch-parties/${partyId}/stream`, {
        method: "PATCH",
        body: JSON.stringify({ streamId }),
        token,
      }),
  },
};


