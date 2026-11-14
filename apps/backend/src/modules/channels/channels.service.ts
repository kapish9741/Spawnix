import crypto from "node:crypto";
import { prisma, Prisma } from "@repo/db";
import { NotFoundError, ValidationError } from "@repo/backend-common";
import {
  channelRoomId,
  type ChannelCreatorDto,
  type ChannelDto,
  type ChannelLiveStreamDto,
  type DomainEvent,
  type LiveChannelSummaryDto,
} from "@repo/common";
import { redisBus } from "../../lib/redis";
import { playbackUrlForStream } from "../stream/stream.lifecycle";
import { moderationService, type Actor } from "../moderation/moderation.service";
import { notificationService } from "../notifications/notification.service";

const userWithProfile = {
  id: true,
  username: true,
  status: true,
  profile: { select: { displayName: true, avatarUrl: true, bannerUrl: true, bio: true } },
} satisfies Prisma.UserSelect;

type UserWithProfile = Prisma.UserGetPayload<{ select: typeof userWithProfile }>;

type StreamRow = Prisma.StreamGetPayload<object>;

function toCreatorDto(user: UserWithProfile): ChannelCreatorDto {
  return {
    id: user.id,
    username: user.username,
    displayName: user.profile?.displayName || user.username,
    avatarUrl: user.profile?.avatarUrl ?? null,
    bannerUrl: user.profile?.bannerUrl ?? null,
    bio: user.profile?.bio ?? null,
  };
}

function toLiveStreamDto(stream: StreamRow, viewerCount: number): ChannelLiveStreamDto {
  return {
    id: stream.id,
    title: stream.title,
    description: stream.description,
    thumbnailUrl: stream.thumbnailUrl,
    streamCategory: stream.streamCategory,
    status: stream.status,
    startedAt: stream.startedAt?.toISOString() ?? null,
    viewerCount,
    playbackUrl: stream.status === "LIVE" ? playbackUrlForStream(stream.id) : null,
    transcodingStatus: stream.transcodingStatus,
    availableQualities: stream.availableQualities,
  };
}

