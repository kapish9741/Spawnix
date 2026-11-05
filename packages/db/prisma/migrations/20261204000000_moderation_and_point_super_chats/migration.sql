-- AlterEnum
ALTER TYPE "PointTransactionType" ADD VALUE 'SUPER_CHAT';

-- AlterTable
ALTER TABLE "moderation_actions" ADD COLUMN     "roomId" TEXT;

-- AlterTable
ALTER TABLE "super_chats" ALTER COLUMN "currency" SET DEFAULT 'PTS',
ALTER COLUMN "status" SET DEFAULT 'PAID';

-- CreateTable
CREATE TABLE "channel_moderators" (
    "id" TEXT NOT NULL,
    "channelOwnerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "channel_moderators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_restrictions" (
    "id" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3),
    "reason" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_restrictions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "channel_moderators_userId_idx" ON "channel_moderators"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "channel_moderators_channelOwnerId_userId_key" ON "channel_moderators"("channelOwnerId", "userId");

