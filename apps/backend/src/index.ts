import express, { Request, Response } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { APP_NAME, ApiResponse, UserProfile } from "@repo/common";
import { requestLogger, errorHandler, sendSuccess } from "@repo/backend-common";
import { prisma } from "@repo/db";
import { env } from "./config/env";
import { healthRouter } from "./modules/health/health.routes";
import { v1Router } from "./routes/v1";
import { limits } from "./lib/rate-limit";
import { ingestMonitor } from "./modules/stream/stream.ingest-monitor";
import { transcoderService } from "./modules/transcoder/transcoder.service";
import { startLeaderboardBackground, stopLeaderboardBackground } from "./lib/leaderboard";

const app = express();
app.set("trust proxy", env.TRUST_PROXY);
app.disable("x-powered-by");

// JSON API + HLS files: no HTML is served, so CSP adds nothing, but the media must stay
// loadable from the web app's origin.
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: "cross-origin" } }));

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || env.allowedCorsOrigins.includes(origin) || env.NODE_ENV === "development") {
        return callback(null, true);
      }
      return callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  })
);

app.use(cookieParser());
app.use(express.json({ limit: "100kb" }));
app.use(requestLogger);

// Liveness & Readiness Probes
app.use("/", healthRouter);

// Legacy endpoint for existing frontend (@repo/frontend-common hook compatibility)
app.get("/api/health", (_req: Request, res: Response<ApiResponse>) => {
  return sendSuccess(res, { status: "OK", service: `${APP_NAME} Express API` }, "Server running healthy");
});

// Legacy users endpoint
app.get("/api/users", async (_req: Request, res: Response<ApiResponse<UserProfile[]>>) => {
  try {
    const users = await prisma.user.findMany({
      include: { profile: true },
      take: 20,
    }).catch(() => []);

    const formattedUsers: UserProfile[] = users.map((u) => ({
      id: u.id,
      email: u.email,
      username: u.username,
      displayName: u.profile?.displayName || u.username,
      role: u.role.toLowerCase() as UserProfile["role"],
      avatarUrl: u.profile?.avatarUrl,
      bannerUrl: u.profile?.bannerUrl,
      bio: u.profile?.bio,
      createdAt: u.createdAt,
    }));

    return sendSuccess(res, formattedUsers, "Fetched users successfully");
  } catch (error) {
    console.error("Failed to fetch users:", error);
    return res.status(500).json({
      success: false,
      error: "Failed to fetch users",
    });
  }
});

// Modular v1 API Routes
app.use("/api/v1", limits.global, v1Router);

// High-Performance ABR HLS Stream Delivery: /streams/:streamId/* (serves master.m3u8, variants & segments)
import { handleHlsFileRequest } from "./modules/transcoder/transcoder.routes";
app.get("/streams/:streamId*", handleHlsFileRequest);

// Centralized error handler
app.use(errorHandler);

app.listen(env.PORT, env.HOST, () => {
  console.log(`🚀 [${APP_NAME} Backend] Server listening at http://${env.HOST}:${env.PORT}`);
  if (env.INGEST_MONITOR_ENABLED) ingestMonitor.start();
  void startLeaderboardBackground();
});

// Stop studio media jobs (meters, multistream forwarders, chat adapters) on shutdown.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    void Promise.allSettled([ingestMonitor.stop(), transcoderService.stopAll(), stopLeaderboardBackground()]).finally(() =>
      process.exit(0)
    );
  });
}

export default app;
