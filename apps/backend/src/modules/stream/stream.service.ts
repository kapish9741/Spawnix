import { prisma, Prisma, XpAction } from "@repo/db";
import { ConflictError, NotFoundError } from "@repo/backend-common";
import { StreamCategory } from "@prisma/client";
import { XP_PER_WATCH_HEARTBEAT, channelRoomId } from "@repo/common";
import { env } from "../../config/env";
import { xpService } from "../xp/xp.service";
import {
  generateStreamKey,
  hashStreamKey,
  encryptStreamKey,
  decryptStreamKey,
} from "./stream.crypto";
import { redisBus } from "../../lib/redis";
import { ingestPathForKey, kickPublisher, listMediaMtxPaths } from "./mediamtx.client";
import { playbackUrlForStream, streamLifecycle } from "./stream.lifecycle";

// Clients send a 30s heartbeat every 30s; the gap allows some timer jitter.
const MAX_HEARTBEAT_SECONDS = 30;
const MIN_HEARTBEAT_GAP_MS = 25_000;

export { StreamCategory };

export type StreamCategoryType = StreamCategory;

export const STREAM_CATEGORY_LABELS: Record<StreamCategory, string> = {
  GAMING: "Gaming",
  ASMR: "ASMR",
  IRL: "IRL",
  MUSIC: "Music",
  SPORTS: "Sports",
  CREATIVE: "Creative",
  TALK: "Talk Show",
  EDUCATION: "Education",
  COOKING: "Cooking",
  TRAVEL: "Travel",
  TECH: "Technology",
  JUST_CHATTING: "Just Chatting",
};

export interface StreamConfigResponse {
  serverUrl: string;
  streamKey: string;
  keyLast4: string;
  hlsUrl: string;
  embedUrl: string;
  webrtcUrl: string;
  createdAt: Date;
}

export interface StreamSetupInput {
  title?: string;
  description?: string;
  thumbnailUrl?: string;
  streamCategory?: StreamCategory;
}

export interface CreatorStatusResponse {
  isLive: boolean;
  activeStreamId?: string;
  streamTitle?: string;
  streamDescription?: string;
  thumbnailUrl?: string;
  streamCategory?: StreamCategory;
  startedAt?: Date;
  viewerCount?: number;
  totalViews?: number;
  peakViewers?: number;
  hlsUrl?: string;
  serverUrl?: string;
  transcodingStatus?: string;
  availableQualities?: string[];
  masterPlaylistUrl?: string;
}

export interface PublicStreamStatusResponse {
  isLive: boolean;
  streamId?: string;
  streamTitle: string;
  streamDescription?: string;
  thumbnailUrl?: string;
  streamCategory?: StreamCategory;
  startedAt?: Date;
  viewerCount: number;
  totalViews: number;
  peakViewers: number;
  hlsUrl: string | null;
  creator: {
    id: string;
    username: string;
    displayName: string;
    avatarUrl?: string;
  } | null;
  transcodingStatus?: string;
  availableQualities?: string[];
  masterPlaylistUrl?: string | null;
}

export interface MediaMTXAuthPayload {
  ip?: string;
  user?: string;
  password?: string;
  path?: string;
  protocol?: string;
  action?: string;
  query?: string;
}

export class StreamService {
  private buildConfigResponse(streamKey: string, keyLast4: string, createdAt: Date): StreamConfigResponse {
    const hlsBase = env.HLS_SERVER_URL.replace(/\/$/, "");
    const webrtcBase = env.WEBRTC_SERVER_URL.replace(/\/$/, "");
    return {
      serverUrl: env.RTMP_SERVER_URL,
      streamKey,
      keyLast4,
      hlsUrl: `${hlsBase}/${streamKey}/index.m3u8`,
      embedUrl: `${hlsBase}/${streamKey}/`,
      webrtcUrl: `${webrtcBase}/${streamKey}/`,
      createdAt,
    };
  }

  /**
   * Ensures the user has a CreatorProfile and retrieves their current active stream key.
   * If no key exists yet, an initial cryptographically random key is created.
   */
  async getOrCreateStreamConfig(userId: string): Promise<StreamConfigResponse> {
    // Upsert: concurrent first requests must not race on the unique userId.
    const creatorProfile = await prisma.creatorProfile.upsert({
      where: { userId },
      create: { userId, streamTitle: "Live Stream" },
      update: {},
      include: {
        streamKeys: {
          where: { isRevoked: false },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    const activeKey = creatorProfile.streamKeys[0];
    if (activeKey) {
      try {
        const decryptedKey = decryptStreamKey(activeKey.encryptedKey, env.JWT_SECRET);
        return this.buildConfigResponse(decryptedKey, activeKey.keyLast4, activeKey.createdAt);
      } catch (err) {
        // Undecryptable (e.g. secret rotated): replace it rather than hand out a broken key.
        console.error("Failed to decrypt existing stream key, issuing a fresh one:", err);
        return this.issueStreamKey(creatorProfile.id, { revokeExisting: true });
      }
    }

    // First key; issueStreamKey re-checks under a lock so concurrent callers get the same key.
    return this.generateNewStreamKeyForCreator(creatorProfile.id);
  }

  /**
   * Immediately revokes any existing active stream keys and issues a brand new random key.
   */
  async regenerateStreamKey(userId: string): Promise<StreamConfigResponse> {
    const creatorProfile = await prisma.creatorProfile.findUnique({
      where: { userId },
    });

    if (!creatorProfile) {
      throw new NotFoundError("Creator profile not found for user");
    }

    // Revoke + issue atomically so the old key dies the instant the new one exists.
    return this.issueStreamKey(creatorProfile.id, { revokeExisting: true });
  }

  private async generateNewStreamKeyForCreator(creatorProfileId: string): Promise<StreamConfigResponse> {
    return this.issueStreamKey(creatorProfileId, { revokeExisting: false });
  }

  /**
   * Issues a new spx_live_<48 hex> key, guaranteed unique for all time:
   * - keyHash has a unique constraint and revoked keys are kept (never deleted),
   *   so a value can never be issued twice, even after it is revoked;
   * - on the (2^-192) chance of a collision we simply draw again;
   * - a row lock on the creator profile serializes concurrent issue/regenerate
   *   requests, so a creator never ends up with two active keys.
   */
  private async issueStreamKey(
    creatorProfileId: string,
    opts: { revokeExisting: boolean }
  ): Promise<StreamConfigResponse> {
    const MAX_ATTEMPTS = 5;
    for (let attempt = 1; ; attempt++) {
      const rawKey = generateStreamKey();
      try {
        const created = await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM creator_profiles WHERE id = ${creatorProfileId} FOR UPDATE`;

          if (opts.revokeExisting) {
            await tx.streamKey.updateMany({
              where: { creatorProfileId, isRevoked: false },
              data: { isRevoked: true, revokedAt: new Date() },
            });
          } else {
            // A concurrent request may have issued the first key while we waited for the lock.
            const active = await tx.streamKey.findFirst({
              where: { creatorProfileId, isRevoked: false },
              orderBy: { createdAt: "desc" },
            });
            if (active) return { existing: active };
          }

          const row = await tx.streamKey.create({
            data: {
              creatorProfileId,
              keyHash: hashStreamKey(rawKey),
              encryptedKey: encryptStreamKey(rawKey, env.JWT_SECRET),
              keyPrefix: "spx_live_",
              keyLast4: rawKey.slice(-4),
              isRevoked: false,
            },
          });
          return { row };
        });

        if ("existing" in created && created.existing) {
          const key = decryptStreamKey(created.existing.encryptedKey, env.JWT_SECRET);
          return this.buildConfigResponse(key, created.existing.keyLast4, created.existing.createdAt);
        }
        return this.buildConfigResponse(rawKey, created.row!.keyLast4, created.row!.createdAt);
      } catch (err) {
        const collision =
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002" &&
          /keyHash/i.test(JSON.stringify(err.meta?.target ?? ""));
        if (collision && attempt < MAX_ATTEMPTS) continue;
        throw err;
      }
    }
  }

  /**
   * MediaMTX external authentication webhook handler.
   * Validates stream keys when OBS publishes to rtmp://localhost:1935/live/<streamKey>
   */
  async authenticateMediaMTX(payload: MediaMTXAuthPayload): Promise<{ allowed: boolean; reason?: string }> {
    const action = payload.action || "publish";

    // Allow read actions (e.g. viewers playing via HLS or WebRTC)
    if (action === "read") {
      return { allowed: true };
    }

    // Extract stream key from path, password, or query
    // In RTMP OBS stream: path is typically "live/<stream_key>"
    let rawKey = "";
    if (payload.path) {
      const parts = payload.path.split("/").filter(Boolean);
      // If path is "live/spx_live_...", stream key is the last segment
      if (parts.length >= 2 && parts[0] === "live") {
        rawKey = parts.slice(1).join("/");
      } else if (parts.length === 1) {
        rawKey = parts[0];
      }
    }

    if (!rawKey && payload.password) {
      rawKey = payload.password;
    }

    if (!rawKey && payload.query) {
      try {
        const searchParams = new URLSearchParams(payload.query);
        rawKey = searchParams.get("key") || searchParams.get("token") || "";
      } catch {}
    }

    if (!rawKey) {
      console.warn(`[RTMP Auth] Rejected: No stream key provided in request (path: ${payload.path})`);
      return { allowed: false, reason: "No stream key provided" };
    }

    const keyHash = hashStreamKey(rawKey);

    // Look up active stream key in database
    const streamKeyRecord = await prisma.streamKey.findFirst({
      where: {
        keyHash,
        isRevoked: false,
        revokedAt: null,
      },
      include: {
        creatorProfile: {
          include: { user: true },
        },
      },
    });

    if (!streamKeyRecord) {
      console.warn(`[RTMP Auth] Rejected: Invalid or revoked stream key (hash: ${keyHash.slice(0, 10)}...)`);
      return { allowed: false, reason: "Invalid or revoked stream key" };
    }

    if (action === "publish" && (await streamLifecycle.isPublishingBlocked(streamKeyRecord.creatorProfileId))) {
      console.warn(`[RTMP Auth] Rejected: publishing paused after creator ended stream (creator ${streamKeyRecord.creatorProfileId})`);
      return { allowed: false, reason: "Stream was ended from the dashboard. Press Go Live to resume." };
    }

    // Going live is driven by the ingest monitor once MediaMTX reports the path ready.
    await prisma.streamKey.update({
      where: { id: streamKeyRecord.id },
      data: { lastUsedAt: new Date() },
    });

    const username = streamKeyRecord.creatorProfile.user.username;
    console.log(
      `🚀 [RTMP Ingest] Stream authenticated successfully! Creator: @${username} (Path: ${payload.path}, IP: ${payload.ip})`
    );

    return { allowed: true };
  }

  /**
   * Update stream setup metadata (title, description, thumbnail, category).
   */
  async updateStreamSetup(userId: string, input: StreamSetupInput): Promise<CreatorStatusResponse> {
    let creatorProfile = await prisma.creatorProfile.findUnique({ where: { userId } });
    if (!creatorProfile) {
      creatorProfile = await prisma.creatorProfile.create({
        data: { userId, streamTitle: input.title || "Live Stream" },
      });
    }

    // Update creator profile basic fields
    await prisma.creatorProfile.update({
      where: { id: creatorProfile.id },
      data: {
        streamTitle: input.title ?? creatorProfile.streamTitle,
        streamDescription: input.description ?? creatorProfile.streamDescription,
      },
    });

    // If there is an active (non-ended) stream, update it too
    const activeStream = await prisma.stream.findFirst({
      where: {
        creatorProfileId: creatorProfile.id,
        status: { in: ["OFFLINE", "STARTING", "LIVE"] },
      },
      orderBy: { createdAt: "desc" },
    });

    if (activeStream) {
      await prisma.stream.update({
        where: { id: activeStream.id },
        data: {
          title: input.title ?? activeStream.title,
          description: input.description ?? activeStream.description,
          thumbnailUrl: input.thumbnailUrl ?? activeStream.thumbnailUrl,
          streamCategory: input.streamCategory ?? activeStream.streamCategory,
        },
      });
    }

    return this.getCreatorStatus(userId);
  }

  /**
   * Manual Go Live: only allowed while OBS is actually sending video.
   * Also lifts the publish block set by a dashboard "End stream".
   */
  async goLive(userId: string): Promise<CreatorStatusResponse> {
    const creatorProfile = await prisma.creatorProfile.findUnique({
      where: { userId },
      include: { streamKeys: { where: { isRevoked: false }, orderBy: { createdAt: "desc" }, take: 1 } },
    });
    if (!creatorProfile) throw new NotFoundError("Creator profile not found. Open the stream setup first.");

    await streamLifecycle.clearPublishBlock(creatorProfile.id);
    if (creatorProfile.isLive) return this.getCreatorStatus(userId);

    const activeKey = creatorProfile.streamKeys[0];
    if (!activeKey) throw new ConflictError("No stream key yet. Generate one in the dashboard first.");

    const ingestPath = ingestPathForKey(decryptStreamKey(activeKey.encryptedKey, env.JWT_SECRET));
    let receiving = false;
    try {
      receiving = (await listMediaMtxPaths()).some((p) => p.name === ingestPath && p.ready);
    } catch {
      throw new ConflictError("Media server is unreachable. Try again in a moment.");
    }
    if (!receiving) {
      throw new ConflictError("No video signal yet. Start streaming in OBS and you'll go live automatically.");
    }

    // Check if already live
    const existingLive = await prisma.stream.findFirst({
      where: { creatorProfileId: creatorProfile.id, status: "LIVE" },
      orderBy: { createdAt: "desc" },
    });

    if (existingLive) {
      await prisma.creatorProfile.update({
        where: { id: creatorProfile.id },
        data: { isLive: true },
      });
      return this.getCreatorStatus(userId);
    }

    // Reuse OFFLINE/STARTING stream or create a new one
    let stream = await prisma.stream.findFirst({
      where: { creatorProfileId: creatorProfile.id, status: { in: ["OFFLINE", "STARTING"] } },
      orderBy: { createdAt: "desc" },
    });

    if (!stream) {
      stream = await prisma.stream.create({
        data: {
          creatorProfileId: creatorProfile.id,
          title: creatorProfile.streamTitle || "Live Stream",
          description: creatorProfile.streamDescription ?? undefined,
          status: "LIVE",
          startedAt: new Date(),
        },
      });
    } else {
      stream = await prisma.stream.update({
        where: { id: stream.id },
        data: { status: "LIVE", startedAt: new Date() },
      });
    }

    // Create a new StreamSession
    await prisma.streamSession.create({
      data: { streamId: stream.id, startedAt: new Date() },
    });

    await prisma.creatorProfile.update({
      where: { id: creatorProfile.id },
      data: { isLive: true },
    });

    console.log(`🔴 [Dashboard] Creator @${userId} went live (Stream ID: ${stream.id})`);
    return this.getCreatorStatus(userId);
  }

  /**
   * End the live stream: marks it ENDED and records duration.
   */
  async endStream(userId: string): Promise<CreatorStatusResponse> {
    const creatorProfile = await prisma.creatorProfile.findUnique({ where: { userId } });
    if (!creatorProfile) throw new NotFoundError("Creator profile not found");

    const liveStream = await prisma.stream.findFirst({
      where: { creatorProfileId: creatorProfile.id, status: "LIVE" },
      orderBy: { createdAt: "desc" },
      include: { sessions: { orderBy: { startedAt: "desc" }, take: 1 } },
    });

    if (liveStream) {
      const now = new Date();
      const session = liveStream.sessions[0];
      const durationSeconds = session
        ? Math.round((now.getTime() - session.startedAt.getTime()) / 1000)
        : 0;

      await prisma.$transaction([
        prisma.stream.update({
          where: { id: liveStream.id },
          data: { status: "ENDED", endedAt: now, durationSeconds },
        }),
        ...(session
          ? [
              prisma.streamSession.update({
                where: { id: session.id },
                data: { endedAt: now, durationSeconds },
              }),
            ]
          : []),
        prisma.creatorProfile.update({
          where: { id: creatorProfile.id },
          data: { isLive: false },
        }),
      ]);

      console.log(`⬛ [Dashboard] Creator @${userId} ended stream (Duration: ${durationSeconds}s)`);
    } else {
      await prisma.creatorProfile.update({
        where: { id: creatorProfile.id },
        data: { isLive: false },
      });
    }

    return this.getCreatorStatus(userId);
  }

  /**
   * Returns the current live status and active stream info for a creator.
   */
  async getCreatorStatus(userId: string): Promise<CreatorStatusResponse> {
    const creatorProfile = await prisma.creatorProfile.findUnique({
      where: { userId },
      include: {
        streamKeys: {
          where: { isRevoked: false },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });

    if (!creatorProfile) {
      return { isLive: false };
    }

    const activeStream = await prisma.stream.findFirst({
      where: {
        creatorProfileId: creatorProfile.id,
        status: { in: ["LIVE", "STARTING", "OFFLINE"] },
      },
      orderBy: { updatedAt: "desc" },
    });

    let hlsUrl: string | undefined;
    if (creatorProfile.streamKeys?.[0]) {
      try {
        const decryptedKey = decryptStreamKey(creatorProfile.streamKeys[0].encryptedKey, env.JWT_SECRET);
        const hlsBase = env.HLS_SERVER_URL.replace(/\/$/, "");
        hlsUrl = `${hlsBase}/${decryptedKey}/index.m3u8`;
      } catch (err) {
        console.error("Error decrypting stream key for creator preview:", err);
      }
    }

    const currentViewers = creatorProfile.isLive ? await this.getLiveViewerCount("room:main") : 0;

    // Update peak viewers if current viewers exceed recorded peak
    let peakViewers = activeStream?.peakViewers ?? 0;
    if (creatorProfile.isLive && activeStream && currentViewers > peakViewers) {
      peakViewers = currentViewers;
      await prisma.stream.update({
        where: { id: activeStream.id },
        data: { peakViewers },
      });
    }

    return {
      isLive: creatorProfile.isLive,
      activeStreamId: activeStream?.id,
      streamTitle: creatorProfile.streamTitle,
      streamDescription: creatorProfile.streamDescription ?? undefined,
      thumbnailUrl: activeStream?.thumbnailUrl ?? undefined,
      streamCategory: activeStream?.streamCategory,
      startedAt: activeStream?.startedAt ?? undefined,
      viewerCount: currentViewers,
      totalViews: activeStream?.totalViews ?? 0,
      peakViewers,
      hlsUrl,
      serverUrl: env.RTMP_SERVER_URL,
    };
  }

  /**
   * Helper: fetches live viewer count from WebSocket gateway.
   */
  async getLiveViewerCount(roomId = "room:main"): Promise<number> {
    try {
      const res = await fetch(`http://localhost:8080/viewers?room=${encodeURIComponent(roomId)}`, {
        signal: AbortSignal.timeout(1000),
      });
      if (res.ok) {
        const json = (await res.json()) as any;
        if (typeof json?.viewers === "number") return json.viewers;
      }
    } catch {
      // WS server query fallback
    }
    return 0;
  }

  /**
   * Record a stream view and update user watch history.
   */
  async recordStreamView(streamId?: string, userId?: string, durationSeconds?: number): Promise<{
    success: boolean;
    streamId: string;
    totalViews: number;
    watchDurationSeconds?: number;
  }> {
    let targetStream = null;

    if (streamId && streamId !== "active") {
      targetStream = await prisma.stream.findUnique({ where: { id: streamId } });
    }

    if (!targetStream) {
      // Find currently live stream or latest stream
      targetStream = await prisma.stream.findFirst({
        where: { status: "LIVE" },
        orderBy: { updatedAt: "desc" },
      });

      if (!targetStream) {
        targetStream = await prisma.stream.findFirst({
          orderBy: { updatedAt: "desc" },
        });
      }
    }

    if (!targetStream) {
      return { success: false, streamId: "", totalViews: 0 };
    }

    // Increment total views on the stream
    const updatedStream = await prisma.stream.update({
      where: { id: targetStream.id },
      data: { totalViews: { increment: 1 } },
    });

    let watchDuration = 0;
    // If logged in, record / heartbeat watch history
    if (userId) {
      const history = await prisma.watchHistory.upsert({
        where: {
          userId_streamId: {
            userId,
            streamId: targetStream.id,
          },
        },
        create: {
          userId,
          streamId: targetStream.id,
          watchDurationSeconds: durationSeconds || 15,
          lastWatchedAt: new Date(),
        },
        update: {
          watchDurationSeconds: { increment: durationSeconds || 15 },
          lastWatchedAt: new Date(),
        },
      });
      watchDuration = history.watchDurationSeconds;
    }

    return {
      success: true,
      streamId: targetStream.id,
      totalViews: updatedStream.totalViews,
      watchDurationSeconds: watchDuration,
    };
  }

  /**
   * Fetch authenticated user's stream watch history.
   */
  async getUserWatchHistory(userId: string) {
    const history = await prisma.watchHistory.findMany({
      where: { userId },
      include: {
        stream: {
          include: {
            creatorProfile: {
              include: {
                user: {
                  include: { profile: true },
                },
              },
            },
          },
        },
      },
      orderBy: { lastWatchedAt: "desc" },
      take: 50,
    });

    return history.map((item) => ({
      id: item.id,
      streamId: item.streamId,
      streamTitle: item.stream.title,
      streamDescription: item.stream.description,
      thumbnailUrl: item.stream.thumbnailUrl,
      streamCategory: item.stream.streamCategory,
      streamStatus: item.stream.status,
      streamStartedAt: item.stream.startedAt,
      streamEndedAt: item.stream.endedAt,
      totalViews: item.stream.totalViews,
      watchDurationSeconds: item.watchDurationSeconds,
      lastWatchedAt: item.lastWatchedAt,
      creator: {
        id: item.stream.creatorProfile.userId,
        username: item.stream.creatorProfile.user.username,
        displayName:
          item.stream.creatorProfile.user.profile?.displayName ||
          item.stream.creatorProfile.user.username,
        avatarUrl: item.stream.creatorProfile.user.profile?.avatarUrl ?? undefined,
      },
    }));
  }

  /**
   * Clear all watch history for a user.
   */
  async clearUserWatchHistory(userId: string) {
    await prisma.watchHistory.deleteMany({ where: { userId } });
    return { success: true, message: "Watch history cleared successfully" };
  }

  /**
   * Remove a single item from watch history.
   */
  async deleteWatchHistoryItem(userId: string, historyId: string) {
    await prisma.watchHistory.deleteMany({ where: { id: historyId, userId } });
    return { success: true, message: "Watch history item removed" };
  }

  /**
   * Public endpoint for audience / viewers.
   * If isLive is false, hlsUrl is strictly null so the audience cannot view private encoder tests.
   */
  async getPublicStreamStatus(username?: string): Promise<PublicStreamStatusResponse> {
    let creatorProfile = null;

    if (username) {
      const user = await prisma.user.findUnique({
        where: { username },
        include: {
          creatorProfile: {
            include: {
              streamKeys: {
                where: { isRevoked: false },
                orderBy: { createdAt: "desc" },
                take: 1,
              },
              user: {
                include: { profile: true },
              },
            },
          },
        },
      });
      creatorProfile = user?.creatorProfile ?? null;
    } else {
      // Find a currently live creator first
      creatorProfile = await prisma.creatorProfile.findFirst({
        where: { isLive: true },
        include: {
          streamKeys: {
            where: { isRevoked: false },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
          user: {
            include: { profile: true },
          },
        },
        orderBy: { updatedAt: "desc" },
      });

      // If no one is live, fall back to any creator profile
      if (!creatorProfile) {
        creatorProfile = await prisma.creatorProfile.findFirst({
          include: {
            streamKeys: {
              where: { isRevoked: false },
              orderBy: { createdAt: "desc" },
              take: 1,
            },
            user: {
              include: { profile: true },
            },
          },
          orderBy: { updatedAt: "desc" },
        });
      }
    }

    if (!creatorProfile) {
      return {
        isLive: false,
        streamTitle: "SpawniX Live Broadcast",
        viewerCount: 0,
        totalViews: 0,
        peakViewers: 0,
        hlsUrl: null,
        creator: null,
      };
    }

    const isLive = creatorProfile.isLive;

    const activeStream = await prisma.stream.findFirst({
      where: {
        creatorProfileId: creatorProfile.id,
        status: isLive ? "LIVE" : { in: ["OFFLINE", "STARTING", "ENDED"] },
      },
      orderBy: { updatedAt: "desc" },
    });

    let hlsUrl: string | null = null;
    // CRITICAL: Only provide hlsUrl if isLive is true!
    if (isLive && creatorProfile.streamKeys?.[0]) {
      try {
        const decryptedKey = decryptStreamKey(creatorProfile.streamKeys[0].encryptedKey, env.JWT_SECRET);
        const hlsBase = env.HLS_SERVER_URL.replace(/\/$/, "");
        hlsUrl = `${hlsBase}/${decryptedKey}/index.m3u8`;
      } catch (err) {
        console.error("Error decrypting stream key for public audience view:", err);
      }
    }

    const currentViewers = isLive ? await this.getLiveViewerCount("room:main") : 0;
    let peakViewers = activeStream?.peakViewers ?? 0;
    if (isLive && activeStream && currentViewers > peakViewers) {
      peakViewers = currentViewers;
      await prisma.stream.update({
        where: { id: activeStream.id },
        data: { peakViewers },
      });
    }

    return {
      isLive,
      streamId: activeStream?.id,
      streamTitle: activeStream?.title || creatorProfile.streamTitle || "Live Broadcast",
      streamDescription: activeStream?.description ?? creatorProfile.streamDescription ?? undefined,
      thumbnailUrl: activeStream?.thumbnailUrl ?? undefined,
      streamCategory: activeStream?.streamCategory,
      startedAt: isLive ? (activeStream?.startedAt ?? undefined) : undefined,
      viewerCount: currentViewers,
      totalViews: activeStream?.totalViews ?? 0,
      peakViewers,
      hlsUrl,
      creator: {
        id: creatorProfile.userId,
        username: creatorProfile.user.username,
        displayName: creatorProfile.user.profile?.displayName || creatorProfile.user.username,
        avatarUrl: creatorProfile.user.profile?.avatarUrl ?? undefined,
      },
    };
  }
}

export const streamService = new StreamService();
