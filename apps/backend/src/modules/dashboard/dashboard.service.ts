import { prisma } from "@repo/db";
import { NotFoundError } from "@repo/backend-common";
import type { StreamCategory } from "@prisma/client";

export interface DashboardStats {
  totalStreams: number;
  totalHoursStreamed: number;
  totalViews: number;
  peakViewers: number;
  followerCount: number;
  isLive: boolean;
  streamTitle: string;
  streamCategory?: StreamCategory;
}

export interface PastStreamItem {
  id: string;
  title: string;
  description?: string;
  thumbnailUrl?: string;
  streamCategory: StreamCategory;
  status: string;
  startedAt?: Date;
  endedAt?: Date;
  durationSeconds: number;
  totalViews: number;
  peakViewers: number;
  createdAt: Date;
}

export interface ScheduledStreamInput {
  title: string;
  description?: string;
  thumbnailUrl?: string;
  streamCategory?: StreamCategory;
  scheduledAt: string; // ISO date string
}

export class DashboardService {
  /**
   * Returns aggregate creator stats for the dashboard overview cards.
   */
  async getDashboardStats(userId: string): Promise<DashboardStats> {
    const creatorProfile = await prisma.creatorProfile.findUnique({
      where: { userId },
      include: {
        streams: {
          where: { status: "ENDED" },
          select: {
            durationSeconds: true,
            totalViews: true,
            peakViewers: true,
            streamCategory: true,
          },
        },
      },
    });

    if (!creatorProfile) {
      return {
        totalStreams: 0,
        totalHoursStreamed: 0,
        totalViews: 0,
        peakViewers: 0,
        followerCount: 0,
        isLive: false,
        streamTitle: "Untitled Stream",
      };
    }

    const followerCount = await prisma.follow.count({
      where: { creatorId: userId },
    });

    const totalStreams = creatorProfile.streams.length;
    const totalHoursStreamed = parseFloat(
      (creatorProfile.streams.reduce((sum, s) => sum + s.durationSeconds, 0) / 3600).toFixed(1)
    );
    const totalViews = creatorProfile.streams.reduce((sum, s) => sum + s.totalViews, 0);
    const peakViewers = creatorProfile.streams.reduce((max, s) => Math.max(max, s.peakViewers), 0);

    return {
      totalStreams,
      totalHoursStreamed,
      totalViews,
      peakViewers,
      followerCount,
      isLive: creatorProfile.isLive,
      streamTitle: creatorProfile.streamTitle,
    };
  }

  /**
   * Returns paginated past streams for the creator history panel.
   */
  async getPastStreams(
    userId: string,
    cursor?: string,
    limit = 10
  ): Promise<{ items: PastStreamItem[]; nextCursor?: string }> {
    const creatorProfile = await prisma.creatorProfile.findUnique({ where: { userId } });
    if (!creatorProfile) return { items: [] };

    const streams = await prisma.stream.findMany({
      where: {
        creatorProfileId: creatorProfile.id,
        status: "ENDED",
      },
      orderBy: { endedAt: "desc" },
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });

    const hasMore = streams.length > limit;
    const items = streams.slice(0, limit).map((s) => ({
      id: s.id,
      title: s.title,
      description: s.description ?? undefined,
      thumbnailUrl: s.thumbnailUrl ?? undefined,
      streamCategory: s.streamCategory,
      status: s.status,
      startedAt: s.startedAt ?? undefined,
      endedAt: s.endedAt ?? undefined,
      durationSeconds: s.durationSeconds,
      totalViews: s.totalViews,
      peakViewers: s.peakViewers,
      createdAt: s.createdAt,
    }));

    return {
      items,
      nextCursor: hasMore ? items[items.length - 1]?.id : undefined,
    };
  }

  /**
   * Schedule a new upcoming stream.
   */
  async scheduleStream(userId: string, input: ScheduledStreamInput) {
    let creatorProfile = await prisma.creatorProfile.findUnique({ where: { userId } });
    if (!creatorProfile) {
      creatorProfile = await prisma.creatorProfile.create({
        data: { userId, streamTitle: input.title },
      });
    }

    return prisma.scheduledStream.create({
      data: {
        creatorProfileId: creatorProfile.id,
        title: input.title,
        description: input.description,
        thumbnailUrl: input.thumbnailUrl,
        streamCategory: input.streamCategory ?? "JUST_CHATTING",
        scheduledAt: new Date(input.scheduledAt),
      },
    });
  }

  /**
   * Get upcoming scheduled streams for the creator.
   */
  async getScheduledStreams(userId: string) {
    const creatorProfile = await prisma.creatorProfile.findUnique({ where: { userId } });
    if (!creatorProfile) return [];

    return prisma.scheduledStream.findMany({
      where: {
        creatorProfileId: creatorProfile.id,
        isCancelled: false,
        scheduledAt: { gte: new Date() },
      },
      orderBy: { scheduledAt: "asc" },
    });
  }

  /**
   * Cancel a scheduled stream.
   */
  async cancelScheduledStream(userId: string, scheduledStreamId: string) {
    const creatorProfile = await prisma.creatorProfile.findUnique({ where: { userId } });
    if (!creatorProfile) throw new NotFoundError("Creator profile not found");

    const scheduled = await prisma.scheduledStream.findFirst({
      where: { id: scheduledStreamId, creatorProfileId: creatorProfile.id },
    });
    if (!scheduled) throw new NotFoundError("Scheduled stream not found");

    return prisma.scheduledStream.update({
      where: { id: scheduledStreamId },
      data: { isCancelled: true },
    });
  }
}

export const dashboardService = new DashboardService();
