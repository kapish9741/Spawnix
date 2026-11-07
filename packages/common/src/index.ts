export const APP_NAME = "SpawniX";

export type Role = "user" | "creator" | "moderator" | "admin";
export type UserRole = Role;

export type StreamStatus =
  | "OFFLINE"
  | "STARTING"
  | "LIVE"
  | "ENDING"
  | "ENDED"
  | "ERROR";

export interface UserProfile {
  id: string;
  email: string;
  username: string;
  displayName: string;
  role: Role;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  bio?: string | null;
  xp?: number;
  level?: number;
  virtualPoints?: number;
  createdAt?: Date | string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
}

export interface AuthSession {
  user: UserProfile;
  tokens: AuthTokens;
}

export interface ApiSuccessResponse<T = unknown> {
  success: true;
  message?: string;
  data: T;
}

export interface ApiErrorDetail {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiErrorResponse {
  success: false;
  error: string | ApiErrorDetail;
}

export type ApiResponse<T = unknown> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface DomainEvent<T = unknown> {
  id: string;
  type: string;
  version: number;
  timestamp: string;
  actorId?: string;
  data: T;
}

export function formatUserDisplayName(name?: string | null): string {
  return name && name.trim() ? name.trim() : "Anonymous User";
}

/* -------------------------------------------------------------------------- */
/*                         User Level & XP Progression                        */
/* -------------------------------------------------------------------------- */

export const XP_PER_WATCH_HEARTBEAT = 10; // Earned every 30 seconds of stream watching (20 XP / min)
export const XP_PER_CHAT_MESSAGE = 5;      // Earned per active chat message
export const CHAT_XP_COOLDOWN_SECONDS = 15; // Minimum seconds between granting chat XP to prevent spam

export interface UserLevelProgress {
  currentLevel: number;
  nextLevel: number;
  currentXp: number;
  currentLevelXp: number;
  nextLevelXp: number;
  xpInCurrentLevel: number;
  xpNeededForNextLevel: number;
  progressPercentage: number;
  title: string;
}

/**
 * Total cumulative XP required to reach a given level L.
 * Formula: 50 * (L - 1)^2 + 50 * (L - 1)
 * L=1: 0 XP
 * L=2: 100 XP
 * L=3: 300 XP
 * L=4: 600 XP
 * L=5: 1000 XP
 * L=10: 4950 XP
 */
export function calculateXpForLevel(level: number): number {
  const l = Math.max(1, Math.floor(level));
  if (l === 1) return 0;
  return 50 * (l - 1) * (l - 1) + 50 * (l - 1);
}

/**
 * Calculates current level from total accumulated XP.
 * Derived from the inverse of 50(L-1)^2 + 50(L-1) = XP.
 */
export function calculateLevelFromXp(xp: number): number {
  const validXp = Math.max(0, Math.floor(xp || 0));
  if (validXp < 100) return 1;
  const level = Math.floor((Math.sqrt(1 + 0.08 * validXp) - 1) / 2) + 1;
  return Math.max(1, level);
}

/**
 * Returns rank tier / title based on level.
 */
export function getLevelTitle(level: number): string {
  const lvl = Math.max(1, Math.floor(level));
  if (lvl >= 50) return "Grandmaster";
  if (lvl >= 40) return "Legend";
  if (lvl >= 30) return "Champion";
  if (lvl >= 20) return "Elite";
  if (lvl >= 15) return "Veteran";
  if (lvl >= 10) return "Enthusiast";
  if (lvl >= 5)  return "Regular";
  if (lvl >= 3)  return "Active";
  if (lvl >= 2)  return "Explorer";
  return "Novice";
}

/**
 * Computes full level progress metadata for display in UI.
 */
export function calculateLevelProgress(xp: number): UserLevelProgress {
  const validXp = Math.max(0, Math.floor(xp || 0));
  const currentLevel = calculateLevelFromXp(validXp);
  const nextLevel = currentLevel + 1;
  const currentLevelXp = calculateXpForLevel(currentLevel);
  const nextLevelXp = calculateXpForLevel(nextLevel);

  const xpInCurrentLevel = validXp - currentLevelXp;
  const xpNeededForNextLevel = Math.max(1, nextLevelXp - currentLevelXp);
  const progressPercentage = Math.min(
    100,
    Math.max(0, Math.round((xpInCurrentLevel / xpNeededForNextLevel) * 100))
  );

  return {
    currentLevel,
    nextLevel,
    currentXp: validXp,
    currentLevelXp,
    nextLevelXp,
    xpInCurrentLevel,
    xpNeededForNextLevel,
    progressPercentage,
    title: getLevelTitle(currentLevel),
  };
}

/* -------------------------------------------------------------------------- */
/*                         Virtual Points & Predictions                       */
/* -------------------------------------------------------------------------- */

export type PredictionStatus = "OPEN" | "LOCKED" | "RESOLVED" | "CANCELED";
export type PredictionOption = "YES" | "NO";

export interface PredictionEntryDto {
  id: string;
  predictionId: string;
  userId: string;
  option: PredictionOption;
  stake: number;
  payout?: number | null;
  createdAt: string;
}

export interface PredictionDto {
  id: string;
  streamId: string;
  creatorId: string;
  question: string;
  status: PredictionStatus;
  winningOption?: PredictionOption | null;
  totalYesPoints: number;
  totalNoPoints: number;
  totalEntries: number;
  createdAt: string;
  lockedAt?: string | null;
  resolvedAt?: string | null;
  userEntry?: PredictionEntryDto | null;
}

export interface PointTransactionDto {
  id: string;
  userId: string;
  amount: number;
  type: "INITIAL_GRANT" | "PREDICTION_STAKE" | "PREDICTION_WIN" | "PREDICTION_REFUND";
  referenceId?: string | null;
  balanceAfter: number;
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/*                                 Super Chat                                 */
/* -------------------------------------------------------------------------- */

export interface SuperChatDto {
  id: string;
  roomId: string;
  userId: string;
  username: string;
  displayName?: string;
  avatarUrl?: string | null;
  userLevel?: number;
  amount: number;
  currency: string;
  message: string;
  createdAt: string | number;
}

/* -------------------------------------------------------------------------- */
/*                           Leaderboard Pagination                           */
/* -------------------------------------------------------------------------- */

export interface LeaderboardEntryDto {
  rank: number;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  level: number;
  xp: number;
  title: string;
}

export interface PaginatedLeaderboardResponse {
  users: LeaderboardEntryDto[];
  nextCursor?: string | null;
  hasMore: boolean;
  top3: LeaderboardEntryDto[];
  totalUsers?: number;
}

/* -------------------------------------------------------------------------- */
/*                              Watch Parties                                  */
/* -------------------------------------------------------------------------- */

export interface WatchPartyMemberDto {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  level: number;
  isMuted: boolean;
  joinedAt: string;
}

export interface WatchPartyStreamDto {
  id: string;
  title: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  streamCategory?: string | null;
  status: string;
  totalViews?: number;
  creatorName?: string;
  hlsUrl?: string | null;
  masterPlaylistUrl?: string | null;
  availableQualities?: string[];
}

export interface WatchPartyDto {
  id: string;
  name: string;
  description?: string | null;
  streamId?: string | null;
  stream?: WatchPartyStreamDto | null;
  hostId: string;
  hostUsername: string;
  hostDisplayName: string;
  hostAvatarUrl?: string | null;
  isPublic: boolean;
  inviteCode: string;
  maxMembers: number;
  voiceEnabled: boolean;
  status: string;
  memberCount: number;
  members: WatchPartyMemberDto[];
  createdAt: string;
}

/* -------------------------------------------------------------------------- */
/*                 Adaptive Bitrate Streaming (ABR) & Transcoding             */
/* -------------------------------------------------------------------------- */

export type TranscodingStatus =
  | "OFFLINE"
  | "STARTING"
  | "RUNNING"
  | "READY"
  | "STOPPING"
  | "STOPPED"
  | "FAILED";

export interface StreamQualityProfile {
  name: "1080p" | "720p" | "480p" | "360p";
  width: number;
  height: number;
  videoBitrate: string;      // e.g. "6000k"
  audioBitrate: string;      // e.g. "160k"
  bandwidth: number;         // in bps, e.g. 6000000
  maxrate: string;           // e.g. "6000k"
  bufsize: string;           // e.g. "12000k"
  fps: number;               // target fps, e.g. 60 or 30
  codecs: string;            // e.g. "avc1.64002a,mp4a.40.2"
}

/**
 * Centralized, production-grade Bitrate Ladder configuration.
 * All transcoding resolution variants, bitrates, and HLS parameters are defined here.
 */
export const STREAM_PROFILES: readonly StreamQualityProfile[] = [
  {
    name: "1080p",
    width: 1920,
    height: 1080,
    videoBitrate: "6000k",
    audioBitrate: "160k",
    bandwidth: 6000000,
    maxrate: "6000k",
    bufsize: "12000k",
    fps: 60,
    codecs: 'avc1.64002a,mp4a.40.2',
  },
  {
    name: "720p",
    width: 1280,
    height: 720,
    videoBitrate: "3000k",
    audioBitrate: "128k",
    bandwidth: 3000000,
    maxrate: "3000k",
    bufsize: "6000k",
    fps: 60,
    codecs: 'avc1.4d401f,mp4a.40.2',
  },
  {
    name: "480p",
    width: 854,
    height: 480,
    videoBitrate: "1500k",
    audioBitrate: "128k",
    bandwidth: 1500000,
    maxrate: "1500k",
    bufsize: "3000k",
    fps: 30,
    codecs: 'avc1.4d401f,mp4a.40.2',
  },
  {
    name: "360p",
    width: 640,
    height: 360,
    videoBitrate: "800k",
    audioBitrate: "96k",
    bandwidth: 800000,
    maxrate: "800k",
    bufsize: "1600k",
    fps: 30,
    codecs: 'avc1.4d401e,mp4a.40.2',
  },
] as const;

export interface SourceStreamInfo {
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  audioCodec?: string;
  bitrate?: number;
}

/**
 * Dynamically determines which quality profiles can be generated from the incoming stream.
 * CRITICAL RULE: Never upscale a stream (e.g. 720p input must NEVER produce a 1080p variant).
 */
export function determineEligibleProfiles(
  sourceWidth: number,
  sourceHeight: number,
  sourceFps = 60
): StreamQualityProfile[] {
  // Edge case: if probe returned 0 or invalid dimensions, default to all profiles
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return [...STREAM_PROFILES];
  }

  // Filter out any profiles whose width or height strictly exceeds the source dimensions
  const eligible = STREAM_PROFILES.filter((profile) => {
    return profile.width <= sourceWidth && profile.height <= sourceHeight;
  }).map((profile) => ({
    ...profile,
    // Preserve source fps if source fps is lower than profile target
    fps: Math.min(profile.fps, sourceFps > 0 ? sourceFps : profile.fps),
  }));

  // If source stream resolution is lower than 360p, retain at least the lowest profile scaled
  if (eligible.length === 0) {
    const lowest = STREAM_PROFILES[STREAM_PROFILES.length - 1];
    return [{ ...lowest, width: sourceWidth, height: sourceHeight }];
  }

  return eligible;
}

export interface MasterPlaylistVariant {
  profile: StreamQualityProfile;
  relativeUri: string;
}

/**
 * Builds a standard HLS master playlist (.m3u8) referencing all active quality variants.
 */
export function generateMasterPlaylist(
  variants: MasterPlaylistVariant[],
  customHeader?: string
): string {
  const lines: string[] = [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
  ];

  if (customHeader) {
    lines.push(customHeader);
  }

  // Sort variants descending by bandwidth (highest quality first)
  const sorted = [...variants].sort(
    (a, b) => b.profile.bandwidth - a.profile.bandwidth
  );

  for (const v of sorted) {
    const p = v.profile;
    lines.push(
      `#EXT-X-STREAM-INF:BANDWIDTH=${p.bandwidth},RESOLUTION=${p.width}x${p.height},FRAME-RATE=${p.fps.toFixed(3)},CODECS="${p.codecs}",NAME="${p.name}"`
    );
    lines.push(v.relativeUri);
  }

  return lines.join("\n") + "\n";
}

/**
 * Parses an HLS master playlist string to extract the available profile names.
 */
export function parseMasterPlaylistQualities(playlistContent: string): string[] {
  const qualities: string[] = [];
  const lines = playlistContent.split("\n");
  for (const line of lines) {
    const match = line.match(/NAME="([^"]+)"/);
    if (match && match[1]) {
      qualities.push(match[1]);
    } else {
      const resMatch = line.match(/RESOLUTION=(\d+)x(\d+)/);
      if (resMatch && resMatch[2]) {
        const height = parseInt(resMatch[2], 10);
        if (height >= 1080) qualities.push("1080p");
        else if (height >= 720) qualities.push("720p");
        else if (height >= 480) qualities.push("480p");
        else if (height >= 360) qualities.push("360p");
      }
    }
  }
  return Array.from(new Set(qualities));
}

export interface TranscodingEventPayload {
  streamId: string;
  status: TranscodingStatus;
  availableQualities: string[];
  masterPlaylistUrl?: string;
  sourceWidth?: number;
  sourceHeight?: number;
  sourceFps?: number;
  timestamp: number;
}


// -----------------------------------------------------------------------------
//                         Channels & Stream Lifecycle
// -----------------------------------------------------------------------------

/** Chat/presence room for a creator's channel. Keyed by creator user id so it survives username changes. */
export const CHANNEL_ROOM_PREFIX = "channel:";

export function channelRoomId(creatorUserId: string): string {
  return `${CHANNEL_ROOM_PREFIX}${creatorUserId}`;
}

export function parseChannelRoomId(roomId: string): string | null {
  if (!roomId.startsWith(CHANNEL_ROOM_PREFIX)) return null;
  const id = roomId.slice(CHANNEL_ROOM_PREFIX.length);
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

/** Redis channel for platform domain events (STREAM_STARTED, USER_FOLLOWED, ...). */
export const DOMAIN_EVENTS_CHANNEL = "spawnix:domain-events";

export type StreamLifecycleEventType = "STREAM_STARTED" | "STREAM_ENDED";

export interface StreamLifecycleEventPayload {
  streamId: string;
  creatorUserId: string;
  username: string;
  title: string;
  startedAt?: string;
  endedAt?: string;
  durationSeconds?: number;
}

export interface ChannelCreatorDto {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  bio?: string | null;
}

export interface ChannelLiveStreamDto {
  id: string;
  title: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  streamCategory: string;
  status: StreamStatus;
  startedAt?: string | null;
  viewerCount: number;
  /** Transcoded ABR playlist. Never contains the creator's stream key. */
  playbackUrl: string | null;
  transcodingStatus: string;
  availableQualities: string[];
}

export interface ChannelDto {
  creator: ChannelCreatorDto;
  roomId: string;
  isLive: boolean;
  followerCount: number;
  isFollowing: boolean;
  /** The viewer is the owner, an appointed moderator, or platform staff. */
  viewerCanModerate: boolean;
  stream: ChannelLiveStreamDto | null;
  lastStreamedAt?: string | null;
}

export interface LiveChannelSummaryDto {
  creator: ChannelCreatorDto;
  roomId: string;
  stream: ChannelLiveStreamDto;
}

/**
 * Cross-node presence: each WS node keeps a Redis sorted set per room
 * (member = node-scoped connection id, score = last heartbeat ms).
 * Entries older than PRESENCE_TTL_MS are stale (node crashed / missed heartbeats).
 */
export const PRESENCE_TTL_MS = 90_000;

export function presenceKey(roomId: string): string {
  return `spawnix:presence:${roomId}`;
}

/** Top-level web routes; a channel at /<username> must not collide with these. */
export const RESERVED_USERNAMES: readonly string[] = [
  "admin", "api", "auth", "browse", "categories", "clips", "dashboard", "directory", "following",
  "help", "leaderboard", "login", "logout", "profile", "search", "settings", "signup", "spawnix",
  "stream", "streams", "studio", "support", "videos", "vods", "watch-party", "ws",
];

// -----------------------------------------------------------------------------
//                     Live Studio (creator-only realtime)
// -----------------------------------------------------------------------------

/** Creator-only control-room channel: audio meters, destination status, external chat. */
export const STUDIO_ROOM_PREFIX = "studio:";

export function studioRoomId(creatorUserId: string): string {
  return `${STUDIO_ROOM_PREFIX}${creatorUserId}`;
}

export function parseStudioRoomId(roomId: string): string | null {
  if (!roomId.startsWith(STUDIO_ROOM_PREFIX)) return null;
  const id = roomId.slice(STUDIO_ROOM_PREFIX.length);
  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

/** Mixed-program audio levels measured from the ingest (dBFS; null = digital silence). */
export interface StudioAudioLevelsPayload {
  streamId: string;
  source: "stream_output";
  rmsDb: number | null;
  peakDb: number | null;
  measuredAt: number;
}

export interface StudioAudioMonitorStatusPayload {
  streamId: string;
  state: "STARTING" | "MONITORING" | "NO_AUDIO_TRACK" | "STOPPED" | "FAILED";
  message?: string;
}

// -----------------------------------------------------------------------------
//                         Multistream destinations
// -----------------------------------------------------------------------------

export type DestinationPlatform = "YOUTUBE" | "TWITCH" | "KICK";

export const DESTINATION_PLATFORMS: readonly DestinationPlatform[] = ["YOUTUBE", "TWITCH", "KICK"];

export interface DestinationPlatformInfo {
  label: string;
  /** Prefilled ingest server; creators may pick another server from the same platform. */
  defaultIngestUrl: string;
  /**
   * Ingest hosts we will connect to for this platform. Outbound URLs are restricted to
   * these so a destination can't be pointed at internal services (SSRF).
   */
  allowedHostSuffixes: readonly string[];
  /** Where the creator finds their key today (manual configuration path). */
  keyHelpUrl: string;
  /** Read-only unified chat support in this build, and what is missing if not. */
  chat: { supported: boolean; requires?: string };
}

export const DESTINATION_PLATFORM_INFO: Record<DestinationPlatform, DestinationPlatformInfo> = {
  YOUTUBE: {
    label: "YouTube Live",
    defaultIngestUrl: "rtmps://a.rtmps.youtube.com/live2",
    allowedHostSuffixes: ["a.rtmp.youtube.com", "a.rtmps.youtube.com", "b.rtmp.youtube.com", "b.rtmps.youtube.com"],
    keyHelpUrl: "https://studio.youtube.com",
    chat: { supported: false, requires: "Google OAuth app (YouTube Data API liveChatMessages)" },
  },
  TWITCH: {
    label: "Twitch",
    defaultIngestUrl: "rtmp://live.twitch.tv/app",
    allowedHostSuffixes: ["live.twitch.tv", ".contribute.live-video.net"],
    keyHelpUrl: "https://dashboard.twitch.tv/settings/stream",
    chat: { supported: true },
  },
  KICK: {
    label: "Kick",
    defaultIngestUrl: "rtmps://fa723fc1b171.global-contribute.live-video.net/app",
    allowedHostSuffixes: [".global-contribute.live-video.net"],
    keyHelpUrl: "https://dashboard.kick.com",
    chat: { supported: false, requires: "Kick OAuth app + public HTTPS webhook (chat.message.sent)" },
  },
};

/** Stream keys are opaque tokens; restrict to a conservative charset and length. */
export const DESTINATION_STREAM_KEY_PATTERN = /^[A-Za-z0-9_-]{8,200}$/;

/** Returns null if the ingest URL is acceptable for the platform, otherwise a reason. */
export function validateDestinationIngestUrl(platform: DestinationPlatform, raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return "Ingest URL is not a valid URL";
  }
  if (url.protocol !== "rtmp:" && url.protocol !== "rtmps:") return "Ingest URL must start with rtmp:// or rtmps://";
  if (url.username || url.password) return "Ingest URL must not contain credentials";
  if (url.search || url.hash) return "Put the stream key in the stream key field, not in the URL";
  const host = url.hostname.toLowerCase();
  const allowed = DESTINATION_PLATFORM_INFO[platform].allowedHostSuffixes.some((s) =>
    s.startsWith(".") ? host.endsWith(s) && host.length > s.length : host === s
  );
  if (!allowed) return `That server isn't a known ${DESTINATION_PLATFORM_INFO[platform].label} ingest server`;
  if (!/^\/[A-Za-z0-9_\-/]*$/.test(url.pathname)) return "Ingest URL path contains unsupported characters";
  return null;
}

/**
 * NOT_CONFIGURED: no key saved. READY: saved + enabled, waiting for a live broadcast.
 * DISABLED: saved but toggled off. CONNECTING/LIVE/RECONNECTING/FAILED/STOPPED reflect the forwarder.
 */
export type DestinationState =
  | "NOT_CONFIGURED"
  | "DISABLED"
  | "READY"
  | "CONNECTING"
  | "LIVE"
  | "RECONNECTING"
  | "FAILED"
  | "STOPPED";

export interface DestinationStatusPayload {
  destinationId: string;
  platform: DestinationPlatform;
  state: DestinationState;
  error?: string | null;
  bitrateKbps?: number | null;
  bytesSent?: number | null;
  attempts?: number;
  since?: string | null;
}

export interface StreamDestinationDto {
  id: string | null;
  platform: DestinationPlatform;
  connectionType: "MANUAL_RTMP";
  configured: boolean;
  enabled: boolean;
  ingestUrl: string | null;
  keyLast4: string | null;
  chatChannel: string | null;
  status: DestinationStatusPayload;
  updatedAt: string | null;
}

// -----------------------------------------------------------------------------
//                              Unified chat
// -----------------------------------------------------------------------------

export type ChatPlatform = "spawnix" | "youtube" | "twitch" | "kick";

export interface UnifiedChatEmote {
  id: string;
  name: string;
  url: string;
  /** Inclusive code-point ranges in `text` replaced by this emote. */
  ranges: Array<[number, number]>;
}

export interface UnifiedChatBadge {
  id: string;
  label: string;
}

/** Normalized chat message from any platform, as delivered to the Live Studio. */
export interface UnifiedChatMessage {
  /** Internal id: `${platform}:${platformMessageId}`, stable across redelivery (dedupe key). */
  id: string;
  platform: ChatPlatform;
  platformMessageId: string;
  streamId: string;
  channel: string;
  username: string;
  displayName: string;
  text: string;
  timestamp: string;
  badges: UnifiedChatBadge[];
  emotes: UnifiedChatEmote[];
  isSystem?: boolean;
  metadata?: Record<string, string | number | boolean | null>;
}

export type ChatSourceState = "CONNECTING" | "CONNECTED" | "RECONNECTING" | "DISCONNECTED" | "FAILED" | "UNSUPPORTED";

export interface ChatSourceStatusPayload {
  streamId: string;
  platform: ChatPlatform;
  channel: string;
  state: ChatSourceState;
  message?: string;
  attempts?: number;
}

export interface UnifiedChatDeletionPayload {
  platform: ChatPlatform;
  /** Ids (UnifiedChatMessage.id) to remove, or all messages from a user when `username` is set. */
  ids?: string[];
  username?: string;
}

// -----------------------------------------------------------------------------
//                           Creator filters & effects
// -----------------------------------------------------------------------------

export type EffectPresetId = "natural" | "vivid" | "cinematic" | "warm" | "cool" | "grayscale" | "sepia" | "custom";

/** All adjustments are integers in [-100, 100]; 0 = unchanged. */
export interface EffectSettings {
  enabled: boolean;
  preset: EffectPresetId;
  brightness: number;
  contrast: number;
  saturation: number;
  /** Negative = cooler (blue), positive = warmer (amber). */
  temperature: number;
  sepia: boolean;
}

export const EFFECT_RANGE = { min: -100, max: 100 } as const;

export const DEFAULT_EFFECT_SETTINGS: EffectSettings = {
  enabled: false,
  preset: "natural",
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  sepia: false,
};

type PresetValues = Omit<EffectSettings, "enabled" | "preset">;

export const EFFECT_PRESETS: Record<Exclude<EffectPresetId, "custom">, { label: string; values: PresetValues }> = {
  natural: { label: "Natural", values: { brightness: 0, contrast: 0, saturation: 0, temperature: 0, sepia: false } },
  vivid: { label: "Vivid", values: { brightness: 0, contrast: 15, saturation: 35, temperature: 0, sepia: false } },
  cinematic: { label: "Cinematic", values: { brightness: -5, contrast: 20, saturation: -15, temperature: -10, sepia: false } },
  warm: { label: "Warm", values: { brightness: 0, contrast: 0, saturation: 5, temperature: 40, sepia: false } },
  cool: { label: "Cool", values: { brightness: 0, contrast: 0, saturation: 0, temperature: -40, sepia: false } },
  grayscale: { label: "Grayscale", values: { brightness: 0, contrast: 10, saturation: -100, temperature: 0, sepia: false } },
  sepia: { label: "Sepia", values: { brightness: 0, contrast: 0, saturation: -100, temperature: 0, sepia: true } },
};

export function clampEffectValue(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(EFFECT_RANGE.min, Math.min(EFFECT_RANGE.max, Math.round(n)));
}

/** RGB multiplier (0-255 each) for temperature and sepia. */
export function effectTint(s: Pick<EffectSettings, "temperature" | "sepia">): { r: number; g: number; b: number } {
  const t = clampEffectValue(s.temperature);
  let r = 255 - Math.max(0, -t) * 0.35;
  let g = 255 - Math.abs(t) * 0.08;
  let b = 255 - Math.max(0, t) * 0.35;
  if (s.sepia) {
    g *= 0.88;
    b *= 0.7;
  }
  return { r: Math.round(r), g: Math.round(g), b: Math.round(b) };
}

/**
 * Approximate CSS filter for the *local preview only*. Browser filters change what
 * the creator sees in this tab; they never touch the broadcast.
 */
export function effectSettingsToCssFilter(s: EffectSettings): string {
  if (!s.enabled) return "none";
  const parts = [
    `brightness(${(1 + clampEffectValue(s.brightness) / 200).toFixed(3)})`,
    `contrast(${(1 + clampEffectValue(s.contrast) / 100).toFixed(3)})`,
    `saturate(${Math.max(0, 1 + clampEffectValue(s.saturation) / 100).toFixed(3)})`,
  ];
  if (s.sepia) parts.push("sepia(0.6)");
  const t = clampEffectValue(s.temperature);
  if (t > 0) parts.push(`sepia(${(t / 400).toFixed(3)})`);
  if (t < 0) parts.push(`hue-rotate(${(t * 0.12).toFixed(1)}deg)`);
  return parts.join(" ");
}

/**
 * Settings for OBS's built-in "Color Correction" filter (kind `color_filter_v2`).
 * color_multiply is OBS's packed 0xAABBGGRR integer.
 */
export function effectSettingsToObsColorFilter(s: EffectSettings): Record<string, number> {
  const tint = effectTint(s);
  const colorMultiply = (0xff * 2 ** 24) + (tint.b << 16) + (tint.g << 8) + tint.r;
  return {
    gamma: 0,
    brightness: clampEffectValue(s.brightness) / 200, // OBS range -1..1; keep within +-0.5
    contrast: clampEffectValue(s.contrast) / 100, // OBS range -4..4; keep within +-1
    saturation: clampEffectValue(s.saturation) / 100, // -1 = grayscale
    hue_shift: 0,
    opacity: 1,
    color_multiply: colorMultiply,
  };
}

export function applyEffectPreset(preset: Exclude<EffectPresetId, "custom">, enabled = true): EffectSettings {
  return { enabled, preset, ...EFFECT_PRESETS[preset].values };
}

/* -------------------------------------------------------------------------- */
/*                     Moderation, notifications, VODs, clips                 */
/* -------------------------------------------------------------------------- */

export interface UserSummaryDto {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface ModerationStateDto {
  roomId: string;
  isOwner: boolean;
  moderators: Array<UserSummaryDto & { addedAt: string }>;
  restrictions: Array<{
    user: UserSummaryDto;
    type: "BAN" | "TIMEOUT" | string;
    reason: string | null;
    expiresAt: string | null;
    createdAt: string;
  }>;
  log: Array<{
    id: string;
    action: string;
    reason: string | null;
    durationSeconds: number | null;
    createdAt: string;
    moderator: UserSummaryDto;
    target: UserSummaryDto;
  }>;
}

export type NotificationType = "STREAM_LIVE" | "SUPER_CHAT_RECEIVED" | "PREDICTION_RESOLVED" | "NEW_FOLLOWER";

export interface NotificationDto {
  id: string;
  type: NotificationType | string;
  title: string;
  message: string;
  read: boolean;
  /** Where clicking the notification should go, if anywhere. */
  href: string | null;
  createdAt: string;
}

export interface NotificationPageDto {
  items: NotificationDto[];
  unreadCount: number;
  nextCursor: string | null;
}

export interface VodDto {
  id: string;
  /** The live stream this was recorded from (used to clip from the VOD). */
  streamId: string | null;
  title: string;
  durationSeconds: number;
  playbackUrl: string;
  thumbnailUrl: string | null;
  streamCategory: string | null;
  createdAt: string;
  creator: UserSummaryDto;
}

export interface ClipDto {
  id: string;
  title: string;
  durationSeconds: number;
  videoUrl: string;
  views: number;
  createdAt: string;
  streamId: string | null;
  creator: UserSummaryDto;
  clippedBy: UserSummaryDto;
}

/** Clip lengths offered to viewers, in seconds. */
export const CLIP_DURATIONS = [15, 30, 60] as const;

/** Super chats are paid in virtual points. Older rows may carry "₹"/"INR". */
export const SUPER_CHAT_CURRENCY = "PTS";
export const SUPER_CHAT_MIN_POINTS = 50;
export const SUPER_CHAT_MAX_POINTS = 50_000;

export function formatSuperChatAmount(amount: number, currency?: string | null): string {
  if (!currency || currency === SUPER_CHAT_CURRENCY) return `${amount.toLocaleString()} pts`;
  if (currency === "INR" || currency === "₹") return `₹${amount.toLocaleString()}`;
  return `${currency}${amount.toLocaleString()}`;
}
