import { prisma, Prisma } from "@repo/db";
import {
  formatSuperChatAmount,
  type NotificationDto,
  type NotificationPageDto,
  type NotificationType,
  type SuperChatDto,
} from "@repo/common";

const PAGE_SIZE = 20;
const FANOUT_BATCH = 1000;

interface NewNotification {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  href?: string | null;
}

function toDto(n: { id: string; type: string; title: string; message: string; read: boolean; data: Prisma.JsonValue; createdAt: Date }): NotificationDto {
  const data = (n.data ?? {}) as { href?: unknown };
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    message: n.message,
    read: n.read,
    href: typeof data.href === "string" ? data.href : null,
    createdAt: n.createdAt.toISOString(),
  };
}

/**
 * In-app notifications. Producers call these from code paths that already run exactly once per
 * event (lifecycle claims, settlement transactions), so there's no cross-node de-duplication.
 * Failures are logged, never thrown: a notification must not break the action that caused it.
 */
export class NotificationService {
  private async createMany(rows: NewNotification[]): Promise<void> {
    if (rows.length === 0) return;
    try {
      await prisma.notification.createMany({
        data: rows.map((r) => ({
          userId: r.userId,
          type: r.type,
          title: r.title,
          message: r.message,
          data: r.href ? { href: r.href } : undefined,
        })),
      });
    } catch (err) {
      console.warn("[Notifications] Failed to create notifications:", err);
    }
  }

  /** Tell every follower the channel went live. Paged so huge follower counts don't load at once. */
  async notifyFollowersLive(creatorUserId: string, username: string, streamTitle: string): Promise<void> {
    try {
      const creator = await prisma.profile.findUnique({ where: { userId: creatorUserId }, select: { displayName: true } });
      const name = creator?.displayName || username;
      let cursor: string | undefined;
      for (;;) {
        const page = await prisma.follow.findMany({
          where: { creatorId: creatorUserId },
          select: { id: true, followerId: true },
          orderBy: { id: "asc" },
          take: FANOUT_BATCH,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        });
        await this.createMany(
          page.map((f) => ({
            userId: f.followerId,
            type: "STREAM_LIVE",
            title: `${name} is live`,
            message: streamTitle || "Started streaming",
            href: `/${username}`,
          }))
        );
        if (page.length < FANOUT_BATCH) break;
        cursor = page[page.length - 1]!.id;
      }
    } catch (err) {
      console.warn("[Notifications] Live fan-out failed:", err);
    }
  }

  async notifySuperChat(creatorUserId: string, sc: SuperChatDto): Promise<void> {
    await this.createMany([
      {
        userId: creatorUserId,
        type: "SUPER_CHAT_RECEIVED",
        title: `${sc.displayName} sent a Super Chat (${formatSuperChatAmount(sc.amount, sc.currency)})`,
        message: sc.message,
        href: "/studio/live",
      },
    ]);
  }

  async notifyNewFollower(creatorUserId: string, followerId: string): Promise<void> {
    const follower = await prisma.user
      .findUnique({ where: { id: followerId }, select: { username: true, profile: { select: { displayName: true } } } })
      .catch(() => null);
    if (!follower) return;
    await this.createMany([
      {
        userId: creatorUserId,
        type: "NEW_FOLLOWER",
        title: `${follower.profile?.displayName || follower.username} followed you`,
        message: `@${follower.username} is now following your channel`,
        href: `/${follower.username}`,
      },
    ]);
  }

  async notifyPredictionResolved(
    question: string,
    entries: Array<{ userId: string; won: boolean; stake: number; payout: number }>,
    channelUsername?: string | null
  ): Promise<void> {
    await this.createMany(
      entries.map((e) => ({
        userId: e.userId,
        type: "PREDICTION_RESOLVED",
        title: e.won ? `You won ${e.payout.toLocaleString()} points` : `Prediction lost (${e.stake.toLocaleString()} points)`,
        message: question,
        href: channelUsername ? `/${channelUsername}` : null,
      }))
    );
  }

  async list(userId: string, cursor?: string): Promise<NotificationPageDto> {
    const [rows, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: PAGE_SIZE + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      }),
      this.unreadCount(userId),
    ]);
    const hasMore = rows.length > PAGE_SIZE;
    const items = rows.slice(0, PAGE_SIZE).map(toDto);
    return { items, unreadCount, nextCursor: hasMore ? items[items.length - 1]!.id : null };
  }

  unreadCount(userId: string): Promise<number> {
    return prisma.notification.count({ where: { userId, read: false } });
  }

  /** Marks the given notifications read, or all of them when ids is omitted. */
  async markRead(userId: string, ids?: string[]): Promise<number> {
    await prisma.notification.updateMany({
      where: { userId, read: false, ...(ids ? { id: { in: ids } } : {}) },
      data: { read: true },
    });
    return this.unreadCount(userId);
  }
}

export const notificationService = new NotificationService();
