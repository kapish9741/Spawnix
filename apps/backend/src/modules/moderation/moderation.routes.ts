import { Router } from "express";
import { requireAuth } from "../../lib/auth";
import { moderationController } from "./moderation.controller";

export const moderationRouter = Router();

// The caller's own channel: appoint/remove moderators (owner only).
moderationRouter.post("/moderators", requireAuth, (req, res, next) => moderationController.addModerator(req, res, next));
moderationRouter.delete("/moderators/:userId", requireAuth, (req, res, next) => moderationController.removeModerator(req, res, next));

// Any channel the caller moderates.
moderationRouter.get("/channels/:username", requireAuth, (req, res, next) => moderationController.getState(req, res, next));
moderationRouter.delete("/channels/:username/restrictions/:userId", requireAuth, (req, res, next) =>
  moderationController.liftRestriction(req, res, next)
);
