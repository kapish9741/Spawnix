-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('USER', 'CREATOR', 'MODERATOR', 'ADMIN');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'BANNED');

-- CreateEnum
CREATE TYPE "StreamStatus" AS ENUM ('OFFLINE', 'STARTING', 'LIVE', 'ENDING', 'ENDED', 'ERROR');

-- CreateEnum
CREATE TYPE "StreamCategory" AS ENUM ('GAMING', 'ASMR', 'IRL', 'MUSIC', 'SPORTS', 'CREATIVE', 'TALK', 'EDUCATION', 'COOKING', 'TRAVEL', 'TECH', 'JUST_CHATTING');

-- CreateEnum
CREATE TYPE "XpAction" AS ENUM ('WATCH_TIME', 'CHAT_MESSAGE', 'BONUS');

-- CreateEnum
CREATE TYPE "PointTransactionType" AS ENUM ('INITIAL_GRANT', 'PREDICTION_STAKE', 'PREDICTION_WIN', 'PREDICTION_REFUND');

-- CreateEnum
CREATE TYPE "PredictionStatus" AS ENUM ('OPEN', 'LOCKED', 'RESOLVED', 'CANCELED');

-- CreateEnum
CREATE TYPE "PredictionOption" AS ENUM ('YES', 'NO');

-- CreateEnum
CREATE TYPE "WatchPartyStatus" AS ENUM ('ACTIVE', 'ENDED');

-- CreateEnum
CREATE TYPE "DestinationPlatform" AS ENUM ('YOUTUBE', 'TWITCH', 'KICK');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'USER',
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

