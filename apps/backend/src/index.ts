import express, { Request, Response } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { APP_NAME, ApiResponse, UserProfile } from "@repo/common";
import { requestLogger, errorHandler, sendSuccess } from "@repo/backend-common";
import { prisma } from "@repo/db";
import { env } from "./config/env";
import { healthRouter } from "./modules/health/health.routes";
import { v1Router } from "./routes/v1";

const app = express();
app.set("trust proxy", true);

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
app.use(express.json());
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
app.use("/api/v1", v1Router);

// Centralized error handler
app.use(errorHandler);

app.listen(env.PORT, env.HOST, () => {
  console.log(`🚀 [${APP_NAME} Backend] Server listening at http://${env.HOST}:${env.PORT}`);
});

export default app;
