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

