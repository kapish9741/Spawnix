import { Router } from "express";
import { createAuthMiddleware } from "@repo/backend-common";
import { env } from "../../config/env";
import { xpController } from "./xp.controller";

export const xpRouter = Router();

const requireAuth = createAuthMiddleware({
  secret: env.JWT_SECRET,
  issuer: env.JWT_ISSUER,
  audience: env.JWT_AUDIENCE,
});

xpRouter.get("/me", requireAuth, (req, res, next) => {
  xpController.getMyLevelInfo(req, res, next);
});

xpRouter.get("/leaderboard/top", (req, res, next) => {
  xpController.getTop3(req, res, next);
});

xpRouter.get("/leaderboard/me", requireAuth, (req, res, next) => {
  xpController.getMyRank(req, res, next);
});

xpRouter.get("/leaderboard", (req, res, next) => {
  xpController.getPaginatedLeaderboard(req, res, next);
});

xpRouter.get("/users/:userId", (req, res, next) => {
  xpController.getUserLevelInfo(req, res, next);
});

