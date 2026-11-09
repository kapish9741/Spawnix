import { prisma } from "@repo/db";
import { leaderboard } from "../../lib/leaderboard";
import { NotFoundError, ValidationError } from "@repo/backend-common";
import type { UserProfile } from "@repo/common";

const DISPLAY_NAME_MIN = 3;
const DISPLAY_NAME_MAX = 24;
const BIO_MAX = 300;
const AVATAR_URL_MAX = 512;
const BANNER_URL_MAX = 512;

export class UsersService {
  async listUsers(limit = 20, cursor?: string): Promise<UserProfile[]> {
    const users = await prisma.user.findMany({
      take: Math.min(limit, 50),
      skip: cursor ? 1 : 0,
      cursor: cursor ? { id: cursor } : undefined,
      orderBy: { createdAt: "desc" },
      include: { profile: true },
    });

    return users.map((u) => ({
      id: u.id,
      email: u.email,
      username: u.username,
      displayName: u.profile?.displayName || u.username,
      role: u.role.toLowerCase() as UserProfile["role"],
      avatarUrl: u.profile?.avatarUrl,
      bannerUrl: u.profile?.bannerUrl,
      bio: u.profile?.bio,
      xp: u.profile?.xp ?? 0,
      level: u.profile?.level ?? 1,
      virtualPoints: u.profile?.virtualPoints ?? 5000,
      createdAt: u.createdAt,
    }));
  }

  async getUserByUsername(username: string): Promise<UserProfile> {
    const user = await prisma.user.findUnique({
      where: { username: username.toLowerCase() },
      include: { profile: true },
    });

    if (!user) {
      throw new NotFoundError(`User @${username} not found`);
    }

    return {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.profile?.displayName || user.username,
      role: user.role.toLowerCase() as UserProfile["role"],
      avatarUrl: user.profile?.avatarUrl,
      bannerUrl: user.profile?.bannerUrl,
      bio: user.profile?.bio,
      xp: user.profile?.xp ?? 0,
      level: user.profile?.level ?? 1,
      virtualPoints: user.profile?.virtualPoints ?? 5000,
      createdAt: user.createdAt,
    };
  }

  async getUserById(userId: string): Promise<UserProfile> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });

    if (!user) {
      throw new NotFoundError("User not found");
    }

    return {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.profile?.displayName || user.username,
      role: user.role.toLowerCase() as UserProfile["role"],
      avatarUrl: user.profile?.avatarUrl,
      bannerUrl: user.profile?.bannerUrl,
      bio: user.profile?.bio,
      xp: user.profile?.xp ?? 0,
      level: user.profile?.level ?? 1,
      virtualPoints: user.profile?.virtualPoints ?? 5000,
      createdAt: user.createdAt,
    };
  }

  async updateProfile(
    userId: string,
    data: {
      displayName?: string;
      bio?: string;
      avatarUrl?: string;
      bannerUrl?: string;
    }
  ): Promise<UserProfile> {
    const updated = await prisma.profile.upsert({
      where: { userId },
      update: {
        ...(data.displayName ? { displayName: data.displayName } : {}),
        ...(data.bio !== undefined ? { bio: data.bio } : {}),
        ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl } : {}),
        ...(data.bannerUrl !== undefined ? { bannerUrl: data.bannerUrl } : {}),
      },
      create: {
        userId,
        displayName: data.displayName || "User",
        bio: data.bio,
        avatarUrl: data.avatarUrl,
        bannerUrl: data.bannerUrl,
      },
      include: { user: true },
    });

    return {
      id: updated.user.id,
      email: updated.user.email,
      username: updated.user.username,
      displayName: updated.displayName,
      role: updated.user.role.toLowerCase() as UserProfile["role"],
      avatarUrl: updated.avatarUrl,
      bannerUrl: updated.bannerUrl,
      bio: updated.bio,
      createdAt: updated.user.createdAt,
    };
  }
}

export const usersService = new UsersService();
