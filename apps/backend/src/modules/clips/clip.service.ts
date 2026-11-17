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

