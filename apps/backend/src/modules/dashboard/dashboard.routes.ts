import { Router } from "express";
import { createAuthMiddleware } from "@repo/backend-common";
import { env } from "../../config/env";
import { dashboardController } from "./dashboard.controller";

export const dashboardRouter = Router();

const requireAuth = createAuthMiddleware({
  secret: env.JWT_SECRET,
  issuer: env.JWT_ISSUER,
  audience: env.JWT_AUDIENCE,
});

dashboardRouter.get("/stats", requireAuth, (req, res, next) => {
  dashboardController.getStats(req, res, next);
});

dashboardRouter.get("/past-streams", requireAuth, (req, res, next) => {
  dashboardController.getPastStreams(req, res, next);
});

dashboardRouter.get("/past-streams/:id", requireAuth, (req, res, next) => {
  dashboardController.getPastStreamById(req, res, next);
});

dashboardRouter.patch("/past-streams/:id", requireAuth, (req, res, next) => {
  dashboardController.updatePastStream(req, res, next);
});

dashboardRouter.get("/analytics", requireAuth, (req, res, next) => {
  dashboardController.getAnalytics(req, res, next);
});

dashboardRouter.get("/scheduled", requireAuth, (req, res, next) => {
  dashboardController.getScheduled(req, res, next);
});

dashboardRouter.post("/schedule", requireAuth, (req, res, next) => {
  dashboardController.scheduleStream(req, res, next);
});

dashboardRouter.delete("/scheduled/:id", requireAuth, (req, res, next) => {
  dashboardController.cancelScheduled(req, res, next);
});

