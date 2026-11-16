import { prisma, PointTransactionType } from "@repo/db";
import { ValidationError, NotFoundError } from "@repo/backend-common";
import {
  parseChannelRoomId,
  SUPER_CHAT_CURRENCY,
  SUPER_CHAT_MAX_POINTS,
  SUPER_CHAT_MIN_POINTS,
  type SuperChatDto,
} from "@repo/common";
import { redisBus } from "../../lib/redis";
import { notificationService } from "../notifications/notification.service";

/** Starting balance for users whose profile row doesn't exist yet (matches predictions). */
const DEFAULT_POINTS = 5000;

export class SuperChatService {
  async sendSuperChat(
    userId: string,
    roomId: string,
    amount: number,
    message: string
  ): Promise<SuperChatDto & { remainingPoints: number }> {
    // roomId is client-supplied and fanned out over the bus: only real channel rooms are valid targets.
    const creatorUserId = parseChannelRoomId(roomId);
    if (!creatorUserId) {
      throw new ValidationError("Invalid channel room");
    }
    if (creatorUserId === userId) {
      throw new ValidationError("You can't Super Chat your own channel");
    }

    const validAmount = typeof amount === "number" ? Math.floor(amount) : NaN;
    if (!validAmount || validAmount < SUPER_CHAT_MIN_POINTS) {
      throw new ValidationError(`Super Chat minimum is ${SUPER_CHAT_MIN_POINTS} points`);
    }

    if (validAmount > SUPER_CHAT_MAX_POINTS) {
      throw new ValidationError(`Super Chat maximum is ${SUPER_CHAT_MAX_POINTS.toLocaleString()} points`);
    }

    const trimmedMsg = (message || "").trim();
    if (!trimmedMsg) {
      throw new ValidationError("Super Chat message cannot be empty");
    }

    if (trimmedMsg.length > 300) {
      throw new ValidationError("Super Chat message cannot exceed 300 characters");
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });

    if (!user) {
      throw new NotFoundError("User not found");
    }

    const currency = SUPER_CHAT_CURRENCY;
    const insufficient = (balance: number) =>
      new ValidationError(`Not enough points. You have ${balance.toLocaleString()}, this Super Chat costs ${validAmount.toLocaleString()}.`);

    // Charge the points and record the super chat atomically. The balance condition is checked
    // under the row lock, so concurrent sends can't spend the same points twice.
    const { superChat, remainingPoints } = await prisma.$transaction(async (tx) => {
      let balance: number;
      if (user.profile) {
        const charged = await tx.profile.updateMany({
          where: { userId, virtualPoints: { gte: validAmount } },
          data: { virtualPoints: { decrement: validAmount } },
        });
        const after = await tx.profile.findUniqueOrThrow({ where: { userId }, select: { virtualPoints: true } });
        if (charged.count === 0) throw insufficient(after.virtualPoints);
        balance = after.virtualPoints;
      } else {
        if (DEFAULT_POINTS < validAmount) throw insufficient(DEFAULT_POINTS);
        balance = DEFAULT_POINTS - validAmount;
        await tx.profile.create({ data: { userId, displayName: user.username, virtualPoints: balance } });
      }

      const created = await tx.superChat.create({
        data: { userId, roomId, amount: validAmount, currency, message: trimmedMsg, status: "PAID" },
      });

      await tx.pointTransaction.create({
        data: {
          userId,
          amount: -validAmount,
          type: PointTransactionType.SUPER_CHAT,
          referenceId: created.id,
          balanceAfter: balance,
        },
      });

      // Also persist as a ChatMessage with SUPER_CHAT type
      await tx.chatMessage.create({
        data: { roomId, userId, message: trimmedMsg, type: "SUPER_CHAT", superChatId: created.id },
      });

      return { superChat: created, remainingPoints: balance };
    });

    const dto: SuperChatDto = {
      id: superChat.id,
      roomId,
      userId: user.id,
      username: user.username,
      displayName: user.profile?.displayName || user.username,
      avatarUrl: user.profile?.avatarUrl,
      userLevel: user.profile?.level ?? 1,
      amount: validAmount,
      currency,
      message: trimmedMsg,
      createdAt: superChat.createdAt.toISOString(),
    };

    await redisBus.publish({ roomId, event: { type: "superchat.message", payload: dto } });
    void notificationService.notifySuperChat(creatorUserId, dto);

    return { ...dto, remainingPoints };
  }

  async getRecentSuperChats(roomId: string, limit = 20): Promise<SuperChatDto[]> {
    const superChats = await prisma.superChat.findMany({
      where: { roomId },
      orderBy: { createdAt: "desc" },
      take: Math.min(limit, 50),
      include: {
        user: {
          include: { profile: true },
        },
      },
    });

    return superChats.map((sc) => ({
      id: sc.id,
      roomId: sc.roomId,
      userId: sc.userId,
      username: sc.user.username,
      displayName: sc.user.profile?.displayName || sc.user.username,
      avatarUrl: sc.user.profile?.avatarUrl,
      userLevel: sc.user.profile?.level ?? 1,
      amount: sc.amount,
      currency: sc.currency,
      message: sc.message,
      createdAt: sc.createdAt.toISOString(),
    }));
  }
}

export const superChatService = new SuperChatService();
