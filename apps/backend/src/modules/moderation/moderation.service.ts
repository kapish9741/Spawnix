import { prisma } from "@repo/db";
import { AuthorizationError, NotFoundError, ValidationError } from "@repo/backend-common";
import { channelRoomId, type Role } from "@repo/common";
import { redisBus } from "../../lib/redis";

export interface Actor {
  id: string;
  role: Role;
}

const userCard = {
  id: true,
  username: true,
  profile: { select: { displayName: true, avatarUrl: true } },
} as const;

function toUserSummary(u: { id: string; username: string; profile: { displayName: string | null; avatarUrl: string | null } | null }) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.profile?.displayName || u.username,
    avatarUrl: u.profile?.avatarUrl ?? null,
  };
}

const isStaff = (actor: Actor) => actor.role === "moderator" || actor.role === "admin";

export class ModerationService {
  private async channelOwner(username: string) {
    const owner = await prisma.user.findUnique({ where: { username: username.toLowerCase() }, select: { id: true } });
    if (!owner) throw new NotFoundError("Channel not found");
    return owner.id;
  }

  async canModerate(actor: Actor, channelOwnerId: string): Promise<boolean> {
    if (isStaff(actor) || actor.id === channelOwnerId) return true;
    const row = await prisma.channelModerator.findUnique({
      where: { channelOwnerId_userId: { channelOwnerId, userId: actor.id } },
      select: { id: true },
    });
    return row !== null;
  }

  private async requireModerator(actor: Actor, channelOwnerId: string) {
    if (!(await this.canModerate(actor, channelOwnerId))) {
      throw new AuthorizationError("You don't moderate this channel");
    }
  }

  /** Moderators, active bans/timeouts, and the recent audit log for a channel's chat. */
  async getState(actor: Actor, username: string) {
    const ownerId = await this.channelOwner(username);
    await this.requireModerator(actor, ownerId);
    const roomId = channelRoomId(ownerId);
    const now = new Date();

    const [moderators, restrictions, log] = await Promise.all([
      prisma.channelModerator.findMany({
        where: { channelOwnerId: ownerId },
        orderBy: { createdAt: "asc" },
        select: { createdAt: true, user: { select: userCard } },
      }),
      prisma.chatRestriction.findMany({
        where: { roomId, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        orderBy: { createdAt: "desc" },
        select: { type: true, expiresAt: true, reason: true, createdAt: true, user: { select: userCard } },
      }),
      prisma.moderationAction.findMany({
        where: { roomId },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          action: true,
          reason: true,
          durationSeconds: true,
          createdAt: true,
          moderator: { select: userCard },
          targetUser: { select: userCard },
        },
      }),
    ]);

    return {
      roomId,
      isOwner: actor.id === ownerId,
      moderators: moderators.map((m) => ({ ...toUserSummary(m.user), addedAt: m.createdAt.toISOString() })),
      restrictions: restrictions.map((r) => ({
        user: toUserSummary(r.user),
        type: r.type,
        reason: r.reason,
        expiresAt: r.expiresAt?.toISOString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
      log: log.map((a) => ({
        id: a.id,
        action: a.action,
        // DELETE_MESSAGE stores the message id in `reason`; don't surface it as a reason.
        reason: a.action === "DELETE_MESSAGE" ? null : a.reason,
        durationSeconds: a.durationSeconds,
        createdAt: a.createdAt.toISOString(),
        moderator: toUserSummary(a.moderator),
        target: toUserSummary(a.targetUser),
      })),
    };
  }

  /** Channel owner appoints a moderator. */
  async addModerator(actor: Actor, targetUsername: string) {
    const target = await prisma.user.findUnique({
      where: { username: targetUsername.trim().toLowerCase() },
      select: { id: true, status: true },
    });
    if (!target || target.status === "BANNED") throw new NotFoundError("User not found");
    if (target.id === actor.id) throw new ValidationError("You already moderate your own channel");

    await prisma.$transaction([
      prisma.channelModerator.upsert({
        where: { channelOwnerId_userId: { channelOwnerId: actor.id, userId: target.id } },
        create: { channelOwnerId: actor.id, userId: target.id },
        update: {},
      }),
      prisma.moderationAction.create({
        data: { moderatorId: actor.id, targetUserId: target.id, roomId: channelRoomId(actor.id), action: "ADD_MODERATOR" },
      }),
    ]);
    await this.publishModeratorChange(actor.id, target.id, true);
  }

  async removeModerator(actor: Actor, targetUserId: string) {
    const removed = await prisma.channelModerator.deleteMany({ where: { channelOwnerId: actor.id, userId: targetUserId } });
    if (removed.count === 0) throw new NotFoundError("That user isn't a moderator of your channel");
    await prisma.moderationAction.create({
      data: { moderatorId: actor.id, targetUserId, roomId: channelRoomId(actor.id), action: "REMOVE_MODERATOR" },
    });
    await this.publishModeratorChange(actor.id, targetUserId, false);
  }

  /** Lift a ban/timeout from the studio (the chat UI does the same over the socket). */
  async liftRestriction(actor: Actor, username: string, targetUserId: string) {
    const ownerId = await this.channelOwner(username);
    await this.requireModerator(actor, ownerId);
    const roomId = channelRoomId(ownerId);
    const removed = await prisma.chatRestriction.deleteMany({ where: { roomId, userId: targetUserId } });
    if (removed.count === 0) throw new NotFoundError("That user isn't banned or timed out here");
    await prisma.moderationAction.create({
      data: { moderatorId: actor.id, targetUserId, roomId, action: "UNBAN" },
    });
    // WS nodes update their enforcement caches from this event.
    await redisBus.publish({
      roomId,
      event: { type: "chat.user_unbanned", payload: { userId: targetUserId, moderatorId: actor.id, createdAt: Date.now() } },
    });
  }

  private async publishModeratorChange(ownerId: string, userId: string, isModerator: boolean) {
    await redisBus.publish({
      roomId: channelRoomId(ownerId),
      event: { type: "chat.moderators_updated", payload: { userId, isModerator } },
    });
  }
}

export const moderationService = new ModerationService();
