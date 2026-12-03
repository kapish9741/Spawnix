import crypto from "node:crypto";
import { prisma } from "@repo/db";

/** Throwaway users for integration tests on the real Postgres. Call cleanup() in after(). */
export function testUsers(prefix: string) {
  const tag = crypto.randomBytes(3).toString("hex");
  const ids: string[] = [];

  async function make(opts: { points?: number; creator?: boolean; role?: "USER" | "MODERATOR" | "ADMIN" } = {}) {
    const n = ids.length;
    const user = await prisma.user.create({
      data: {
        email: `${prefix}_${tag}_${n}@example.com`,
        username: `${prefix}_${tag}_${n}`,
        passwordHash: "x",
        role: opts.role ?? "USER",
        profile: { create: { displayName: `${prefix} ${n}`, virtualPoints: opts.points ?? 5000 } },
        ...(opts.creator ? { creatorProfile: { create: { streamTitle: "Test stream" } } } : {}),
      },
      include: { creatorProfile: true },
    });
    ids.push(user.id);
    return user;
  }

  async function liveStream(creatorProfileId: string) {
    return prisma.stream.create({ data: { creatorProfileId, title: "Test stream", status: "LIVE", startedAt: new Date() } });
  }

  async function points(userId: string) {
    return (await prisma.profile.findUniqueOrThrow({ where: { userId } })).virtualPoints;
  }

  async function cleanup() {
    if (ids.length) await prisma.user.deleteMany({ where: { id: { in: ids } } });
  }

  return { make, liveStream, points, cleanup };
}

export async function postgresAvailable(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
