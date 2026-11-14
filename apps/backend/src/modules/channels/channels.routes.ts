import { Router } from "express";
import { optionalAuth, requireAuth } from "../../lib/auth";
import { channelsController } from "./channels.controller";

export const channelsRouter = Router();

// Static paths first so they aren't captured by /:username.
channelsRouter.get("/live", (req, res, next) => channelsController.listLive(req, res, next));
channelsRouter.get("/following", requireAuth, (req, res, next) => channelsController.listFollowing(req, res, next));

channelsRouter.get("/:username", optionalAuth, (req, res, next) => channelsController.getChannel(req, res, next));
channelsRouter.post("/:username/follow", requireAuth, (req, res, next) => channelsController.follow(req, res, next));
channelsRouter.delete("/:username/follow", requireAuth, (req, res, next) => channelsController.unfollow(req, res, next));
