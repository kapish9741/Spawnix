import fs from "node:fs/promises";
import path from "node:path";
import { prisma, Prisma } from "@repo/db";
import { AuthorizationError, NotFoundError } from "@repo/backend-common";
import type { VodDto } from "@repo/common";
import { env } from "../../config/env";
import { storageDriver } from "../transcoder/transcoder.config";
import { VOD_DIR_NAME, VOD_PLAYLIST } from "../transcoder/transcoder.process";
import { readVodPlaylist } from "./vod.playlist";

const vodInclude = {
  stream: { select: { streamCategory: true, thumbnailUrl: true } },
  creatorProfile: {
    select: { user: { select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } } } },
  },
} satisfies Prisma.VodInclude;

type VodRow = Prisma.VodGetPayload<{ include: typeof vodInclude }>;

export function publicMediaUrl(storageKey: string): string {
  return `${env.PUBLIC_STREAM_BASE_URL.replace(/\/$/, "")}/${storageKey}`;
}

function toDto(v: VodRow): VodDto {
  const u = v.creatorProfile.user;
  return {
    id: v.id,
    streamId: v.streamId,
    title: v.title,
    durationSeconds: v.duration,
    playbackUrl: publicMediaUrl(v.storageKey),
    thumbnailUrl: v.thumbnailKey ?? v.stream?.thumbnailUrl ?? null,
    streamCategory: v.stream?.streamCategory ?? null,
    createdAt: v.createdAt.toISOString(),
    creator: {
      id: u.id,
      username: u.username,
      displayName: u.profile?.displayName || u.username,
      avatarUrl: u.profile?.avatarUrl ?? null,
    },
  };
}

export class VodService {
  /**
   * Called once a stream has ended: turns its recording into a VOD. Idempotent per stream,
   * and a no-op when nothing was recorded (recording disabled, or the stream never got video).
   */
  async finalizeStream(streamId: string): Promise<void> {
    try {
      const stream = await prisma.stream.findUnique({
        where: { id: streamId },
        select: { id: true, title: true, description: true, creatorProfileId: true, status: true },
      });
      if (!stream || stream.status !== "ENDED") return;

      const recorded = await readVodPlaylist(streamId);
      if (!recorded || recorded.playlist.segments.length === 0) return;

      const existing = await prisma.vod.findFirst({ where: { streamId }, select: { id: true } });
      const duration = Math.round(recorded.playlist.totalDuration);
      if (existing) {
        await prisma.vod.update({ where: { id: existing.id }, data: { duration } });
        return;
      }
      await prisma.vod.create({
        data: {
          streamId,
          creatorProfileId: stream.creatorProfileId,
          title: stream.title,
          description: stream.description,
          duration,
          storageKey: `${streamId}/${VOD_PLAYLIST}`,
        },
      });
      console.log(`📼 [VOD] Saved ${duration}s recording for stream ${streamId}`);
    } catch (err) {
      console.warn(`[VOD] Failed to finalize recording for ${streamId}:`, err);
    }
  }

  async listForChannel(username: string): Promise<VodDto[]> {
    const vods = await prisma.vod.findMany({
      where: { visibility: "PUBLIC", creatorProfile: { user: { username: username.toLowerCase(), status: { not: "BANNED" } } } },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: vodInclude,
    });
    return vods.map(toDto);
  }

  async get(id: string): Promise<VodDto> {
    const vod = await prisma.vod.findUnique({ where: { id }, include: vodInclude });
    if (!vod || vod.visibility !== "PUBLIC") throw new NotFoundError("Video not found");
    return toDto(vod);
  }

  /** Owner deletes a VOD and its recording. Clips are separate files and stay. */
  async remove(userId: string, id: string): Promise<void> {
    const vod = await prisma.vod.findUnique({ where: { id }, include: vodInclude });
    if (!vod) throw new NotFoundError("Video not found");
    if (vod.creatorProfile.user.id !== userId) throw new AuthorizationError("Only the channel owner can delete this video");
    await prisma.vod.delete({ where: { id } });
    if (vod.streamId) {
      const dir = path.join(storageDriver.getStreamDir(vod.streamId), VOD_DIR_NAME);
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

export const vodService = new VodService();
