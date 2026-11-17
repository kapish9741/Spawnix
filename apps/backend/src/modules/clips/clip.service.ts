import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { prisma, Prisma } from "@repo/db";
import { AuthorizationError, NotFoundError, RateLimitError, ValidationError } from "@repo/backend-common";
import { CLIP_DURATIONS, type ClipDto } from "@repo/common";
import { env } from "../../config/env";
import { redisBus } from "../../lib/redis";
import { getTranscoderSettings, storageDriver } from "../transcoder/transcoder.config";
import { VOD_DIR_NAME } from "../transcoder/transcoder.process";
import { readVodPlaylist } from "../vods/vod.playlist";
import { publicMediaUrl } from "../vods/vod.service";

const CLIP_COOLDOWN_MS = 20_000;
const RENDER_TIMEOUT_MS = 60_000;

const userCard = { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } } as const;
const clipInclude = {
  createdByUser: { select: userCard },
  creatorProfile: { select: { user: { select: userCard } } },
} satisfies Prisma.ClipInclude;
type ClipRow = Prisma.ClipGetPayload<{ include: typeof clipInclude }>;

function summary(u: { id: string; username: string; profile: { displayName: string | null; avatarUrl: string | null } | null }) {
  return { id: u.id, username: u.username, displayName: u.profile?.displayName || u.username, avatarUrl: u.profile?.avatarUrl ?? null };
}

function toDto(c: ClipRow): ClipDto {
  return {
    id: c.id,
    title: c.title,
    durationSeconds: Math.round(c.duration),
    videoUrl: publicMediaUrl(c.storageKey),
    views: c.views,
    createdAt: c.createdAt.toISOString(),
    streamId: c.streamId,
    creator: summary(c.creatorProfile.user),
    clippedBy: summary(c.createdByUser),
  };
}

/** Joins whole TS segments into an MP4 without re-encoding. */
function renderClip(segmentPaths: string[], outFile: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      getTranscoderSettings().ffmpegPath,
      [
        "-y", "-nostdin", "-hide_banner", "-loglevel", "error",
        "-i", `concat:${segmentPaths.join("|")}`,
        "-c", "copy",
        "-bsf:a", "aac_adtstoasc",
        "-movflags", "+faststart",
        outFile,
      ],
      { stdio: ["ignore", "ignore", "pipe"] }
    );
    let stderr = "";
    proc.stderr?.on("data", (d: Buffer) => (stderr = (stderr + d.toString()).slice(-2000)));
    const timer = setTimeout(() => proc.kill("SIGKILL"), RENDER_TIMEOUT_MS);
    proc.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with ${code}: ${stderr.trim()}`));
    });
  });
}

export class ClipService {
  private activeJobs = 0;

  /**
   * Clips the `durationSeconds` ending at `endSeconds` of the stream's recording
   * (default: the live edge). Works while live and on an ended stream's VOD.
   */
  async create(userId: string, streamId: string, durationSeconds: number, title?: string, endSeconds?: number): Promise<ClipDto> {
    if (!(CLIP_DURATIONS as readonly number[]).includes(durationSeconds)) {
      throw new ValidationError(`Clip length must be one of ${CLIP_DURATIONS.join(", ")} seconds`);
    }

    const stream = await prisma.stream.findUnique({
      where: { id: streamId },
      select: { id: true, title: true, status: true, creatorProfileId: true },
    });
    if (!stream || (stream.status !== "LIVE" && stream.status !== "ENDED")) throw new NotFoundError("Stream not found");

    // One clip per user per cooldown, across nodes. If Redis is down, allow it (the per-route limiter still applies).
    const gotSlot = await redisBus.setIfAbsent(`spawnix:clip:cooldown:${userId}`, "1", CLIP_COOLDOWN_MS).catch(() => true);
    if (!gotSlot) throw new RateLimitError("You just made a clip. Try again in a few seconds.");

    const recorded = await readVodPlaylist(streamId);
    if (!recorded || recorded.playlist.segments.length === 0) {
      throw new ValidationError("This stream isn't being recorded yet, so it can't be clipped");
    }

    const { segments, totalDuration } = recorded.playlist;
    const end = Math.min(endSeconds ?? totalDuration, totalDuration);
    const start = Math.max(0, end - durationSeconds);
    // Whole segments overlapping [start, end]; a clip can run up to one segment longer than asked.
    const picked = segments.filter((s) => s.start + s.duration > start && s.start < end);
    if (picked.length === 0) throw new ValidationError("Nothing to clip at that point");

    if (this.activeJobs >= env.MAX_CLIP_JOBS) throw new RateLimitError("Clipping is busy right now. Try again shortly.");
    this.activeJobs++;

    const clipId = crypto.randomUUID();
    const streamDir = storageDriver.getStreamDir(streamId);
    const storageKey = `${streamId}/clips/${clipId}.mp4`;
    const outFile = storageDriver.getFilePath(streamId, `clips/${clipId}.mp4`);
    try {
      await fs.mkdir(path.dirname(outFile), { recursive: true });
      // Segment URIs come from our own playlist; resolve them strictly inside the recording dir.
      const vodDir = path.join(streamDir, VOD_DIR_NAME);
      const segmentPaths = picked.map((s) => {
        const p = path.resolve(vodDir, s.uri);
        if (!p.startsWith(vodDir + path.sep) || p.includes("|")) throw new Error(`Unexpected segment path ${s.uri}`);
        return p;
      });
      await renderClip(segmentPaths, outFile);
    } catch (err) {
      await fs.rm(outFile, { force: true }).catch(() => {});
      console.warn(`[Clips] Render failed for stream ${streamId}:`, err);
      throw new ValidationError("Couldn't create that clip. Please try again.");
    } finally {
      this.activeJobs--;
    }

    const clipStart = picked[0]!.start;
    const clipEnd = picked[picked.length - 1]!.start + picked[picked.length - 1]!.duration;
    const clip = await prisma.clip.create({
      data: {
        id: clipId,
        streamId,
        creatorProfileId: stream.creatorProfileId,
        creatorUserId: userId,
        title: title?.trim() || stream.title,
        startTime: clipStart,
        endTime: clipEnd,
        duration: clipEnd - clipStart,
        storageKey,
      },
      include: clipInclude,
    });
    return toDto(clip);
  }

  async listForChannel(username: string): Promise<ClipDto[]> {
    const clips = await prisma.clip.findMany({
      where: { creatorProfile: { user: { username: username.toLowerCase(), status: { not: "BANNED" } } } },
      orderBy: [{ views: "desc" }, { createdAt: "desc" }],
      take: 50,
      include: clipInclude,
    });
    return clips.map(toDto);
  }

  /** Fetching a clip to watch it counts as a view. */
  async view(id: string): Promise<ClipDto> {
    try {
      const clip = await prisma.clip.update({ where: { id }, data: { views: { increment: 1 } }, include: clipInclude });
      return toDto(clip);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") throw new NotFoundError("Clip not found");
      throw err;
    }
  }

  /** The clipper or the channel owner can delete a clip. */
  async remove(userId: string, id: string): Promise<void> {
    const clip = await prisma.clip.findUnique({ where: { id }, include: clipInclude });
    if (!clip) throw new NotFoundError("Clip not found");
    if (clip.creatorUserId !== userId && clip.creatorProfile.user.id !== userId) {
      throw new AuthorizationError("You can't delete this clip");
    }
    await prisma.clip.delete({ where: { id } });
    if (clip.streamId) {
      await fs.rm(storageDriver.getFilePath(clip.streamId, `clips/${clip.id}.mp4`), { force: true }).catch(() => {});
    }
  }
}

export const clipService = new ClipService();
