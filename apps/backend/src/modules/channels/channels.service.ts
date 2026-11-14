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

export class ChannelsService {
  private async findChannelUser(username: string): Promise<UserWithProfile> {
    const user = await prisma.user.findUnique({
      where: { username: username.toLowerCase() },
      select: userWithProfile,
    });
    if (!user || user.status === "BANNED") throw new NotFoundError("Channel not found");
    return user;
  }

  async getChannel(username: string, viewer?: Actor): Promise<ChannelDto> {
    const user = await this.findChannelUser(username);
    const viewerId = viewer?.id;

    const [creatorProfile, followerCount, follow, viewerCanModerate] = await Promise.all([
      prisma.creatorProfile.findUnique({ where: { userId: user.id }, select: { id: true, isLive: true } }),
      prisma.follow.count({ where: { creatorId: user.id } }),
      viewerId
        ? prisma.follow.findUnique({
            where: { followerId_creatorId: { followerId: viewerId, creatorId: user.id } },
            select: { id: true },
          })
        : Promise.resolve(null),
      viewer ? moderationService.canModerate(viewer, user.id) : Promise.resolve(false),
    ]);

    const roomId = channelRoomId(user.id);
    let stream: ChannelLiveStreamDto | null = null;
    let lastStreamedAt: string | null = null;

    if (creatorProfile?.isLive) {
      const live = await prisma.stream.findFirst({
        where: { creatorProfileId: creatorProfile.id, status: "LIVE" },
        orderBy: { startedAt: "desc" },
      });
      if (live) stream = toLiveStreamDto(live, await redisBus.countPresence(roomId));
    } else if (creatorProfile) {
      const last = await prisma.stream.findFirst({
        where: { creatorProfileId: creatorProfile.id, status: "ENDED" },
        orderBy: { endedAt: "desc" },
        select: { endedAt: true },
      });
      lastStreamedAt = last?.endedAt?.toISOString() ?? null;
    }

    return {
      creator: toCreatorDto(user),
      roomId,
      isLive: Boolean(creatorProfile?.isLive && stream),
      followerCount,
      isFollowing: Boolean(follow),
      viewerCanModerate,
      stream,
      lastStreamedAt,
    };
  }

  /** Live channels, most watched first. */
  async listLive(limit: number): Promise<LiveChannelSummaryDto[]> {
    const streams = await prisma.stream.findMany({
      where: { status: "LIVE", creatorProfile: { isLive: true, user: { status: { not: "BANNED" } } } },
      orderBy: { startedAt: "desc" },
      take: limit,
      include: { creatorProfile: { select: { user: { select: userWithProfile } } } },
    });

    const withViewers = await Promise.all(
      streams.map(async (s) => {
        const user = s.creatorProfile.user;
        const roomId = channelRoomId(user.id);
        const viewers = await redisBus.countPresence(roomId);
        return { creator: toCreatorDto(user), roomId, stream: toLiveStreamDto(s, viewers) };
      })
    );

    return withViewers.sort((a, b) => b.stream.viewerCount - a.stream.viewerCount);
  }

  async follow(followerId: string, username: string): Promise<{ following: true; followerCount: number }> {
    const creator = await this.findChannelUser(username);
    if (creator.id === followerId) throw new ValidationError("You can't follow yourself");

    // Idempotent: repeated clicks and concurrent requests converge on one row via the unique constraint.
    const existing = await prisma.follow.findUnique({
      where: { followerId_creatorId: { followerId, creatorId: creator.id } },
      select: { id: true },
    });
    if (!existing) {
      try {
        await prisma.follow.create({ data: { followerId, creatorId: creator.id } });
        void this.emitFollowed(followerId, creator.id);
        void notificationService.notifyNewFollower(creator.id, followerId);
      } catch (err) {
        // P2002: a concurrent request created it first; that's the same end state.
        if (!(err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")) throw err;
      }
    }

    const followerCount = await prisma.follow.count({ where: { creatorId: creator.id } });
    return { following: true, followerCount };
  }

  async unfollow(followerId: string, username: string): Promise<{ following: false; followerCount: number }> {
    const creator = await this.findChannelUser(username);
    await prisma.follow.deleteMany({ where: { followerId, creatorId: creator.id } });
    const followerCount = await prisma.follow.count({ where: { creatorId: creator.id } });
    return { following: false, followerCount };
  }

  /** Channels the user follows, live ones first. */
  async listFollowing(userId: string) {
    const follows = await prisma.follow.findMany({
      where: { followerId: userId },
      orderBy: { createdAt: "desc" },
      take: 200,
      select: {
        creator: {
          select: { ...userWithProfile, creatorProfile: { select: { isLive: true } } },
        },
      },
    });

    return follows
      .filter((f) => f.creator.status !== "BANNED")
      .map((f) => ({
        creator: toCreatorDto(f.creator),
        roomId: channelRoomId(f.creator.id),
        isLive: f.creator.creatorProfile?.isLive ?? false,
      }))
      .sort((a, b) => Number(b.isLive) - Number(a.isLive));
  }

  private async emitFollowed(followerId: string, creatorId: string): Promise<void> {
    const event: DomainEvent<{ followerId: string; creatorId: string }> = {
      id: crypto.randomUUID(),
      type: "USER_FOLLOWED",
      version: 1,
      timestamp: new Date().toISOString(),
      actorId: followerId,
      data: { followerId, creatorId },
    };
    await redisBus.publishDomainEvent(event);
  }
}

export const channelsService = new ChannelsService();
