import { prisma, PredictionStatus, PredictionOption, PointTransactionType } from "@repo/db";
import {
  AppError,
  ValidationError,
  NotFoundError,
  AuthorizationError,
  ConflictError,
} from "@repo/backend-common";
import type { PredictionDto, PredictionEntryDto } from "@repo/common";
import { redisBus } from "../../lib/redis";
import { channelRoomForStream } from "../../lib/rooms";
import { notificationService } from "../notifications/notification.service";

export class PredictionService {
  private async publishToStream(streamId: string, event: object): Promise<void> {
    const roomId = await channelRoomForStream(streamId);
    if (roomId) await redisBus.publish({ roomId, event });
  }

  /**
   * Get virtual points balance for a user.
   */
  async getUserPoints(userId: string): Promise<number> {
    const profile = await prisma.profile.findUnique({
      where: { userId },
    });
    return profile?.virtualPoints ?? 5000;
  }

  /**
   * Fetch the currently active prediction for a stream.
   */
  async getActivePrediction(streamId: string, userId?: string): Promise<PredictionDto | null> {
    const prediction = await prisma.prediction.findFirst({
      where: {
        streamId,
        status: { in: [PredictionStatus.OPEN, PredictionStatus.LOCKED] },
      },
      orderBy: { createdAt: "desc" },
      include: userId
        ? {
            entries: {
              where: { userId },
            },
          }
        : undefined,
    });

    if (!prediction) {
      // Check if there is a recently resolved prediction within the last 15 minutes
      const recentResolved = await prisma.prediction.findFirst({
        where: {
          streamId,
          status: PredictionStatus.RESOLVED,
        },
        orderBy: { resolvedAt: "desc" },
        include: userId
          ? {
              entries: {
                where: { userId },
              },
            }
          : undefined,
      });

      if (recentResolved && recentResolved.resolvedAt) {
        const diffMs = Date.now() - recentResolved.resolvedAt.getTime();
        if (diffMs < 15 * 60 * 1000) {
          return this.formatPredictionDto(recentResolved, userId);
        }
      }
      return null;
    }

    return this.formatPredictionDto(prediction, userId);
  }

  /**
   * Creator creates a new Yes/No prediction on their stream.
   */
  async createPrediction(
    creatorUserId: string,
    streamId: string,
    question: string
  ): Promise<PredictionDto> {
    const trimmedQuestion = question?.trim();
    if (!trimmedQuestion || trimmedQuestion.length < 5) {
      throw new ValidationError("Prediction question must be at least 5 characters long");
    }

    // Verify creator owns the stream, or resolve/create active stream for creator
    let stream = await prisma.stream.findUnique({
      where: { id: streamId },
      include: { creatorProfile: true },
    });

    if (!stream) {
      let creatorProfile = await prisma.creatorProfile.findUnique({
        where: { userId: creatorUserId },
      });
      if (!creatorProfile) {
        creatorProfile = await prisma.creatorProfile.create({
          data: { userId: creatorUserId, streamTitle: "Live Stream" },
        });
      }
      stream = await prisma.stream.findFirst({
        where: { creatorProfileId: creatorProfile.id },
        orderBy: { createdAt: "desc" },
        include: { creatorProfile: true },
      });
      if (!stream) {
        stream = await prisma.stream.create({
          data: {
            creatorProfileId: creatorProfile.id,
            title: creatorProfile.streamTitle || "Live Stream",
            status: "LIVE",
          },
          include: { creatorProfile: true },
        });
      }
    }

    if (stream.creatorProfile.userId !== creatorUserId) {
      throw new AuthorizationError("Only the stream creator can create predictions");
    }

    // Check if an OPEN or LOCKED prediction already exists for this stream
    const existingActive = await prisma.prediction.findFirst({
      where: {
        streamId: stream.id,
        status: { in: [PredictionStatus.OPEN, PredictionStatus.LOCKED] },
      },
    });

    if (existingActive) {
      throw new ConflictError(
        "An active prediction is already running for this stream. Lock and resolve it before creating a new one."
      );
    }

    const prediction = await prisma.prediction.create({
      data: {
        streamId: stream.id,
        creatorId: creatorUserId,
        question: trimmedQuestion,
        status: PredictionStatus.OPEN,
      },
    });


    const dto = this.formatPredictionDto(prediction);

    // Broadcast PREDICTION_CREATED over Redis bus to all viewers in the stream room and main room
    const eventPayload = {
      type: "prediction.created",
      payload: dto,
    };

    await Promise.all([
      this.publishToStream(streamId, eventPayload),
    ]);

    return dto;
  }

  /**
   * Viewer enters a prediction by staking virtual points on YES or NO.
   */
  async enterPrediction(
    userId: string,
    predictionId: string,
    option: PredictionOption,
    stake: number
  ): Promise<{ entry: PredictionEntryDto; prediction: PredictionDto; remainingPoints: number }> {
    const validStake = Math.floor(stake);
    if (!validStake || validStake <= 0) {
      throw new ValidationError("Stake amount must be a positive integer");
    }

    if (validStake > 50000) {
      throw new ValidationError("Maximum stake amount is 50,000 points");
    }

    if (option !== PredictionOption.YES && option !== PredictionOption.NO) {
      throw new ValidationError("Invalid option. Must be YES or NO");
    }

    // Execute atomic transaction for balance check, deduction, and entry creation
    const result = await prisma.$transaction(async (tx) => {
      // 1. Fetch prediction and lock record logically
      const prediction = await tx.prediction.findUnique({
        where: { id: predictionId },
      });

      if (!prediction) {
        throw new NotFoundError("Prediction not found");
      }

      if (prediction.status !== PredictionStatus.OPEN) {
        throw new ConflictError(
          prediction.status === PredictionStatus.LOCKED
            ? "This prediction is locked. No more entries are accepted."
            : "This prediction has already ended."
        );
      }

      // 2. Check if user already entered this prediction
      const existingEntry = await tx.predictionEntry.findUnique({
        where: {
          predictionId_userId: {
            predictionId,
            userId,
          },
        },
      });

      if (existingEntry) {
        throw new ConflictError("You have already entered this prediction. One entry per user is allowed.");
      }

      // 3. Fetch user profile and verify sufficient virtual points
      const profile = await tx.profile.findUnique({
        where: { userId },
      });

      const currentBalance = profile?.virtualPoints ?? 5000;
      const insufficient = (balance: number) =>
        new ValidationError(
          `Insufficient points balance. You have ${balance} points, but staked ${validStake} points.`
        );
      if (currentBalance < validStake) {
        throw insufficient(currentBalance);
      }

      // 4. Atomically deduct stake from user points. The balance condition is re-checked
      //    under the row lock, so concurrent stakes can't spend the same points twice.
      let newBalance: number;
      if (profile) {
        const deducted = await tx.profile.updateMany({
          where: { userId, virtualPoints: { gte: validStake } },
          data: { virtualPoints: { decrement: validStake } },
        });
        const after = await tx.profile.findUniqueOrThrow({ where: { userId }, select: { virtualPoints: true } });
        if (deducted.count === 0) {
          throw insufficient(after.virtualPoints);
        }
        newBalance = after.virtualPoints;
      } else {
        newBalance = currentBalance - validStake;
        const user = await tx.user.findUnique({ where: { id: userId } });
        await tx.profile.create({
          data: {
            userId,
            displayName: user?.username || "User",
            virtualPoints: newBalance,
          },
        });
      }

      // 5. Create audit log for points deduction
      await tx.pointTransaction.create({
        data: {
          userId,
          amount: -validStake,
          type: PointTransactionType.PREDICTION_STAKE,
          referenceId: predictionId,
          balanceAfter: newBalance,
        },
      });

      // 6. Create prediction entry
      const createdEntry = await tx.predictionEntry.create({
        data: {
          predictionId,
          userId,
          option,
          stake: validStake,
        },
      });

      // 7. Increment prediction participation totals, only if it is still open
      //    (it may have been locked since step 1).
      const incremented = await tx.prediction.updateMany({
        where: { id: predictionId, status: PredictionStatus.OPEN },
        data: {
          totalYesPoints: option === PredictionOption.YES ? { increment: validStake } : undefined,
          totalNoPoints: option === PredictionOption.NO ? { increment: validStake } : undefined,
          totalEntries: { increment: 1 },
        },
      });
      if (incremented.count === 0) {
        throw new ConflictError("This prediction is locked. No more entries are accepted.");
      }
      const updatedPrediction = await tx.prediction.findUniqueOrThrow({ where: { id: predictionId } });

      return {
        entry: createdEntry,
        prediction: updatedPrediction,
        remainingPoints: newBalance,
      };
    });

    const predictionDto = this.formatPredictionDto(result.prediction, userId);
    const entryDto: PredictionEntryDto = {
      id: result.entry.id,
      predictionId: result.entry.predictionId,
      userId: result.entry.userId,
      option: result.entry.option as PredictionOption,
      stake: result.entry.stake,
      payout: result.entry.payout,
      createdAt: result.entry.createdAt.toISOString(),
    };

    // Broadcast updated prediction participation over Redis bus
    const eventPayload = {
      type: "prediction.entry_added",
      payload: {
        predictionId,
        streamId: result.prediction.streamId,
        option,
        stake: validStake,
        totalYesPoints: result.prediction.totalYesPoints,
        totalNoPoints: result.prediction.totalNoPoints,
        totalEntries: result.prediction.totalEntries,
      },
    };

    await Promise.all([
      this.publishToStream(result.prediction.streamId, eventPayload),
    ]);

    return {
      entry: entryDto,
      prediction: predictionDto,
      remainingPoints: result.remainingPoints,
    };
  }


  /**
   * Creator locks the prediction so no more entries can be staked.
   */
  async lockPrediction(creatorUserId: string, predictionId: string): Promise<PredictionDto> {
    const prediction = await prisma.prediction.findUnique({
      where: { id: predictionId },
    });

    if (!prediction) {
      throw new NotFoundError("Prediction not found");
    }

    if (prediction.creatorId !== creatorUserId) {
      throw new AuthorizationError("Only the stream creator can lock this prediction");
    }

    if (prediction.status !== PredictionStatus.OPEN) {
      throw new ConflictError("Only OPEN predictions can be locked");
    }

    const updated = await prisma.prediction.update({
      where: { id: predictionId },
      data: {
        status: PredictionStatus.LOCKED,
        lockedAt: new Date(),
      },
    });

    const dto = this.formatPredictionDto(updated);

    const eventPayload = {
      type: "prediction.locked",
      payload: dto,
    };

    await Promise.all([
      this.publishToStream(updated.streamId, eventPayload),
    ]);

    return dto;
  }

  /**
   * Creator resolves the prediction. Winners receive 2x their original stake.
   */
  async resolvePrediction(
    creatorUserId: string,
    predictionId: string,
    winningOption: PredictionOption
  ): Promise<{ prediction: PredictionDto; totalWinners: number; totalPayout: number }> {
    if (winningOption !== PredictionOption.YES && winningOption !== PredictionOption.NO) {
      throw new ValidationError("Winning option must be YES or NO");
    }

    const prediction = await prisma.prediction.findUnique({
      where: { id: predictionId },
    });

    if (!prediction) {
      throw new NotFoundError("Prediction not found");
    }

    if (prediction.creatorId !== creatorUserId) {
      throw new AuthorizationError("Only the stream creator can resolve this prediction");
    }

    if (prediction.status === PredictionStatus.RESOLVED) {
      throw new ConflictError("This prediction has already been resolved");
    }

    if (prediction.status !== PredictionStatus.LOCKED) {
      throw new ConflictError("The prediction must be locked before it can be resolved");
    }

    // Atomic settlement
    const settlement = await prisma.$transaction(async (tx) => {
      // 1. Mark prediction resolved. Conditional on LOCKED so a concurrent resolve
      //    (which blocks on the row lock, then re-checks) settles nothing.
      const marked = await tx.prediction.updateMany({
        where: { id: predictionId, status: PredictionStatus.LOCKED },
        data: {
          status: PredictionStatus.RESOLVED,
          winningOption,
          resolvedAt: new Date(),
        },
      });
      if (marked.count === 0) {
        throw new ConflictError("This prediction has already been resolved");
      }
      const resolved = await tx.prediction.findUniqueOrThrow({ where: { id: predictionId } });

      // 2. Fetch all entries
      const entries = await tx.predictionEntry.findMany({
        where: { predictionId },
      });

      let totalWinners = 0;
      let totalPayout = 0;

      for (const entry of entries) {
        if (entry.option === winningOption) {
          // Fixed 2x rule: payout = stake * 2
          const payout = entry.stake * 2;
          totalWinners++;
          totalPayout += payout;

          // Update entry payout
          await tx.predictionEntry.update({
            where: { id: entry.id },
            data: { payout },
          });

          // Credit payout to user balance
          const updatedProfile = await tx.profile.update({
            where: { userId: entry.userId },
            data: { virtualPoints: { increment: payout } },
          });

          // Create audit transaction record
          await tx.pointTransaction.create({
            data: {
              userId: entry.userId,
              amount: payout,
              type: PointTransactionType.PREDICTION_WIN,
              referenceId: predictionId,
              balanceAfter: updatedProfile.virtualPoints,
            },
          });
        } else {
          // Losing entry
          await tx.predictionEntry.update({
            where: { id: entry.id },
            data: { payout: 0 },
          });
        }
      }

      return {
        prediction: resolved,
        totalWinners,
        totalPayout,
        outcomes: entries.map((e) => ({
          userId: e.userId,
          won: e.option === winningOption,
          stake: e.stake,
          payout: e.option === winningOption ? e.stake * 2 : 0,
        })),
      };
    });

    const dto = this.formatPredictionDto(settlement.prediction);

    void prisma.user
      .findUnique({ where: { id: prediction.creatorId }, select: { username: true } })
      .then((creator) =>
        notificationService.notifyPredictionResolved(prediction.question, settlement.outcomes, creator?.username)
      )
      .catch(() => {});

    // Broadcast PREDICTION_RESOLVED over Redis bus
    const eventPayload = {
      type: "prediction.resolved",
      payload: {
        ...dto,
        totalWinners: settlement.totalWinners,
        totalPayout: settlement.totalPayout,
      },
    };

    // Also broadcast a system chat announcement
    const chatAnnouncement = {
      type: "chat.message",
      payload: {
        id: `pred_res_${predictionId}`,
        roomId: (await channelRoomForStream(prediction.streamId)) ?? "",
        userId: "system",
        username: "SpawniX Predictions",
        message: `🎯 Prediction Resolved: "${prediction.question}" — Winner: ${winningOption}! ${settlement.totalWinners} winners received 2× points payout!`,
        isSystem: true,
        createdAt: Date.now(),
      },
    };

    await Promise.all([
      this.publishToStream(prediction.streamId, eventPayload),
      this.publishToStream(prediction.streamId, chatAnnouncement),
    ]);

    return {
      prediction: dto,
      totalWinners: settlement.totalWinners,
      totalPayout: settlement.totalPayout,
    };
  }


  private formatPredictionDto(
    prediction: any,
    requestingUserId?: string
  ): PredictionDto {
    const userEntry =
      prediction.entries && prediction.entries.length > 0
        ? prediction.entries.find((e: any) => e.userId === requestingUserId) || prediction.entries[0]
        : null;

    return {
      id: prediction.id,
      streamId: prediction.streamId,
      creatorId: prediction.creatorId,
      question: prediction.question,
      status: prediction.status as PredictionStatus,
      winningOption: prediction.winningOption as PredictionOption | null,
      totalYesPoints: prediction.totalYesPoints,
      totalNoPoints: prediction.totalNoPoints,
      totalEntries: prediction.totalEntries,
      createdAt: prediction.createdAt.toISOString(),
      lockedAt: prediction.lockedAt?.toISOString() || null,
      resolvedAt: prediction.resolvedAt?.toISOString() || null,
      userEntry: userEntry
        ? {
            id: userEntry.id,
            predictionId: userEntry.predictionId,
            userId: userEntry.userId,
            option: userEntry.option,
            stake: userEntry.stake,
            payout: userEntry.payout,
            createdAt: userEntry.createdAt.toISOString(),
          }
        : null,
    };
  }
}

export const predictionService = new PredictionService();
