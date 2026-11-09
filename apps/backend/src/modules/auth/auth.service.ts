import { prisma, UserRole } from "@repo/db";
import {
  ConflictError,
  AuthenticationError,
  hashPassword,
  verifyPassword,
  signJwt,
  verifyJwt,
  TokenClaims,
} from "@repo/backend-common";
import type { AuthSession, AuthTokens, UserProfile } from "@repo/common";
import { env } from "../../config/env";
import { xpEngine } from "../../lib/xp";
import type { RegisterInput, LoginInput } from "./auth.schema";

export class AuthService {
  private formatUserProfile(user: {
    id: string;
    email: string;
    username: string;
    role: UserRole;
    profile?: {
      displayName: string;
      avatarUrl: string | null;
      bannerUrl: string | null;
      bio: string | null;
      xp?: number | null;
      level?: number | null;
      virtualPoints?: number | null;
    } | null;
    createdAt: Date;
  }): UserProfile {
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

  private async generateTokens(user: {
    id: string;
    email: string;
    username: string;
    role: UserRole;
  }): Promise<AuthTokens> {
    const claims: TokenClaims = {
      sub: user.id,
      email: user.email,
      username: user.username,
      role: user.role.toLowerCase() as UserProfile["role"],
    };

    const accessToken = await signJwt(
      claims,
      env.JWT_SECRET,
      env.JWT_ACCESS_EXPIRATION_SECONDS,
      env.JWT_ISSUER,
      env.JWT_AUDIENCE
    );

    const refreshToken = await signJwt(
      claims,
      env.JWT_REFRESH_SECRET,
      env.JWT_REFRESH_EXPIRATION_SECONDS,
      env.JWT_ISSUER,
      env.JWT_AUDIENCE
    );

    return {
      accessToken,
      refreshToken,
      expiresIn: env.JWT_ACCESS_EXPIRATION_SECONDS,
    };
  }

  async register(input: RegisterInput): Promise<AuthSession> {
    const existing = await prisma.user.findFirst({
      where: {
        OR: [{ email: input.email }, { username: input.username }],
      },
    });

    if (existing) {
      if (existing.email === input.email) {
        throw new ConflictError("An account with this email already exists");
      }
      throw new ConflictError("This username is already taken");
    }

    const passwordHash = await hashPassword(input.password);
    const displayName = input.displayName || input.username;

    const user = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          email: input.email,
          username: input.username,
          passwordHash,
          role: UserRole.USER,
        },
      });

      await tx.profile.create({
        data: {
          userId: createdUser.id,
          displayName,
        },
      });

      return tx.user.findUniqueOrThrow({
        where: { id: createdUser.id },
        include: { profile: true },
      });
    });

    // Join the leaderboard at 0 XP so the first award needs no seeding round trip.
    await xpEngine.ensureMember(user.id, 0).catch(() => {});

    const tokens = await this.generateTokens(user);

    return {
      user: this.formatUserProfile(user),
      tokens,
    };
  }

  async login(input: LoginInput): Promise<AuthSession> {
    const isEmail = input.login.includes("@");
    const user = await prisma.user.findFirst({
      where: isEmail
        ? { email: input.login.toLowerCase() }
        : { username: input.login.toLowerCase() },
      include: { profile: true },
    });

    if (!user) {
      throw new AuthenticationError("Invalid login credentials");
    }

    if (user.status === "BANNED") {
      throw new AuthenticationError("This account has been banned");
    }

    const passwordValid = await verifyPassword(input.password, user.passwordHash);
    if (!passwordValid) {
      throw new AuthenticationError("Invalid login credentials");
    }

    const tokens = await this.generateTokens(user);

    return {
      user: this.formatUserProfile(user),
      tokens,
    };
  }

  async refresh(refreshToken: string): Promise<AuthTokens> {
    let claims: TokenClaims;
    try {
      claims = await verifyJwt(
        refreshToken,
        env.JWT_REFRESH_SECRET,
        env.JWT_ISSUER,
        env.JWT_AUDIENCE
      );
    } catch {
      throw new AuthenticationError("Invalid or expired refresh token");
    }

    const user = await prisma.user.findUnique({
      where: { id: claims.sub },
    });

    if (!user || user.status === "BANNED") {
      throw new AuthenticationError("User session no longer valid");
    }

    return this.generateTokens(user);
  }

  async getCurrentUser(userId: string): Promise<UserProfile> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });

    if (!user) {
      throw new AuthenticationError("User not found");
    }

    return this.formatUserProfile(user);
  }
}

export const authService = new AuthService();
