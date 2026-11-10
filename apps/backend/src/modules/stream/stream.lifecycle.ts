import crypto from "node:crypto";
import { prisma } from "@repo/db";
import {
  channelRoomId,
  type DomainEvent,
  type StreamLifecycleEventPayload,
  type StreamLifecycleEventType,
} from "@repo/common";
import { env } from "../../config/env";
import { redisBus } from "../../lib/redis";
import { transcoderService } from "../transcoder/transcoder.service";
import { decryptStreamKey } from "./stream.crypto";
import { studioRuntime } from "../studio/studio.runtime";
import { notificationService } from "../notifications/notification.service";
import { vodService } from "../vods/vod.service";

export type StreamEndReason = "INGEST_DISCONNECTED" | "CREATOR_ENDED";

export function playbackUrlForStream(streamId: string): string {
  return `${env.PUBLIC_STREAM_BASE_URL.replace(/\/$/, "")}/${encodeURIComponent(streamId)}/master.m3u8`;
}

function publishBlockKey(creatorProfileId: string): string {
  return `spawnix:ingest:publish-block:${creatorProfileId}`;
}

/**
 * Owns the LIVE <-> ENDED transitions for a creator's channel.
 *
 * Every transition is claimed with a conditional update on CreatorProfile.isLive,
 * so concurrent callers (ingest monitor, dashboard buttons, multiple API nodes)
 * can race safely: exactly one wins, the rest become no-ops.
 */
export class StreamLifecycleService {
  /** Marks the channel live. Returns the live stream id, or null if it was already live. */
  async startLive(creatorProfileId: string): Promise<string | null> {
    const now = new Date();

    const started = await prisma.$transaction(async (tx) => {
      const claim = await tx.creatorProfile.updateMany({
        where: { id: creatorProfileId, isLive: false },
        data: { isLive: true },
      });
      if (claim.count === 0) return null;

      const creator = await tx.creatorProfile.findUniqueOrThrow({
        where: { id: creatorProfileId },
        include: { user: { select: { id: true, username: true } } },
      });

      // Reuse a draft prepared via stream setup, otherwise start fresh using the last category.
      const draft = await tx.stream.findFirst({
        where: { creatorProfileId, status: { in: ["OFFLINE", "STARTING"] } },
        orderBy: { createdAt: "desc" },
      });

      let stream;
      if (draft) {
        stream = await tx.stream.update({
          where: { id: draft.id },
          data: { status: "LIVE", startedAt: now, endedAt: null },
        });
      } else {
        const previous = await tx.stream.findFirst({
          where: { creatorProfileId },
          orderBy: { createdAt: "desc" },
          select: { streamCategory: true },
        });
        stream = await tx.stream.create({
          data: {
            creatorProfileId,
            title: creator.streamTitle || "Live Stream",
            description: creator.streamDescription,
            streamCategory: previous?.streamCategory,
            status: "LIVE",
            startedAt: now,
          },
        });
      }

      await tx.streamSession.create({ data: { streamId: stream.id, startedAt: now } });

      return { stream, creator };
    });

    if (!started) return null;
    const { stream, creator } = started;

    console.log(`🔴 [Lifecycle] @${creator.user.username} is LIVE (stream ${stream.id})`);

    await this.launchTranscoder(creatorProfileId, stream.id);

    await this.emit("STREAM_STARTED", creator.user.id, {
      streamId: stream.id,
      creatorUserId: creator.user.id,
      username: creator.user.username,
      title: stream.title,
      startedAt: now.toISOString(),
    });

    // Only reached by the caller that won the isLive claim, so followers are notified once per session.
    void notificationService.notifyFollowersLive(creator.user.id, creator.user.username, stream.title);

    return stream.id;
  }

  /** Ends the channel's live stream. Returns the ended stream id, or null if it was not live. */
  async endLive(creatorProfileId: string, reason: StreamEndReason): Promise<string | null> {
    const now = new Date();

    const ended = await prisma.$transaction(async (tx) => {
      const claim = await tx.creatorProfile.updateMany({
        where: { id: creatorProfileId, isLive: true },
        data: { isLive: false },
      });
      if (claim.count === 0) return null;

      const creator = await tx.creatorProfile.findUniqueOrThrow({
        where: { id: creatorProfileId },
        include: { user: { select: { id: true, username: true } } },
      });

      // Normally exactly one; close any strays left LIVE by older code paths too.
      const liveStreams = await tx.stream.findMany({
        where: { creatorProfileId, status: "LIVE" },
        include: { sessions: { where: { endedAt: null } } },
        orderBy: { startedAt: "desc" },
      });

      for (const s of liveStreams) {
        const durationSeconds = s.startedAt
          ? Math.max(0, Math.round((now.getTime() - s.startedAt.getTime()) / 1000))
          : 0;
        await tx.stream.update({
          where: { id: s.id },
          data: { status: "ENDED", endedAt: now, durationSeconds },
        });
        for (const session of s.sessions) {
          await tx.streamSession.update({
            where: { id: session.id },
            data: {
              endedAt: now,
              peakViewers: s.peakViewers,
              durationSeconds: Math.max(0, Math.round((now.getTime() - session.startedAt.getTime()) / 1000)),
            },
          });
        }
      }

      return { creator, primary: liveStreams[0] ?? null };
    });

    if (!ended) return null;
    const { creator, primary } = ended;

    console.log(`⬛ [Lifecycle] @${creator.user.username} went offline (${reason})`);

    if (primary) {
      // Stop studio jobs immediately if they run here; the leader's next tick covers other nodes.
      void studioRuntime.stopStream(primary.id);
      // Once FFmpeg has flushed the recording, publish it as a VOD.
      void transcoderService
        .stopTranscoding(primary.id)
        .catch((err) => {
          console.warn(`[Lifecycle] Failed to stop transcoder for ${primary.id}:`, err);
        })
        .then(() => vodService.finalizeStream(primary.id));
    }

    await this.emit("STREAM_ENDED", creator.user.id, {
      streamId: primary?.id ?? "",
      creatorUserId: creator.user.id,
      username: creator.user.username,
      title: primary?.title ?? creator.streamTitle,
      startedAt: primary?.startedAt?.toISOString(),
      endedAt: now.toISOString(),
      durationSeconds: primary?.startedAt
        ? Math.round((now.getTime() - primary.startedAt.getTime()) / 1000)
        : 0,
    });

    return primary?.id ?? null;
  }

  /** Temporarily refuse OBS publishes so auto-reconnect doesn't resurrect a stream the creator ended. */
  async blockPublishing(creatorProfileId: string): Promise<void> {
    if (env.MANUAL_END_PUBLISH_BLOCK_SECONDS <= 0) return;
    await redisBus.set(publishBlockKey(creatorProfileId), "1", env.MANUAL_END_PUBLISH_BLOCK_SECONDS);
  }

  async clearPublishBlock(creatorProfileId: string): Promise<void> {
    await redisBus.del(publishBlockKey(creatorProfileId));
  }

  async isPublishingBlocked(creatorProfileId: string): Promise<boolean> {
    return (await redisBus.get(publishBlockKey(creatorProfileId))) !== null;
  }

  private async launchTranscoder(creatorProfileId: string, streamId: string): Promise<void> {
    const key = await prisma.streamKey.findFirst({
      where: { creatorProfileId, isRevoked: false },
      orderBy: { createdAt: "desc" },
    });
    if (!key) return;
    try {
      const rawKey = decryptStreamKey(key.encryptedKey, env.JWT_SECRET);
      void transcoderService.startTranscoding(streamId, rawKey).catch((err) => {
        console.warn(`[Lifecycle] Transcoder failed to start for ${streamId}:`, err);
      });
    } catch (err) {
      console.warn(`[Lifecycle] Could not decrypt stream key for ${streamId}:`, err);
    }
  }

  private async emit(
    type: StreamLifecycleEventType,
    creatorUserId: string,
    payload: StreamLifecycleEventPayload
  ): Promise<void> {
    const event: DomainEvent<StreamLifecycleEventPayload> = {
      id: crypto.randomUUID(),
      type,
      version: 1,
      timestamp: new Date().toISOString(),
      actorId: creatorUserId,
      data: payload,
    };

    await Promise.all([
      redisBus.publishDomainEvent(event),
      // Realtime fan-out to everyone watching the channel.
      redisBus.publish({
        roomId: channelRoomId(creatorUserId),
        event: { type: type === "STREAM_STARTED" ? "stream.started" : "stream.ended", payload },
      }),
    ]);
  }
}

export const streamLifecycle = new StreamLifecycleService();
