import { Router } from "express";
import { authRouter } from "../modules/auth/auth.routes";
import { usersRouter } from "../modules/users/users.routes";
import { streamRouter } from "../modules/stream/stream.routes";
import { channelsRouter } from "../modules/channels/channels.routes";
import { studioRouter } from "../modules/studio/studio.routes";
import { dashboardRouter } from "../modules/dashboard/dashboard.routes";
import { xpRouter } from "../modules/xp/xp.routes";
import { xpController } from "../modules/xp/xp.controller";
import { predictionRouter } from "../modules/predictions/prediction.routes";
import { superChatRouter } from "../modules/superchat/superchat.routes";
import { watchPartyRouter } from "../modules/watchparty/watchparty.routes";
import { transcoderRouter } from "../modules/transcoder/transcoder.routes";
import { moderationRouter } from "../modules/moderation/moderation.routes";
import { notificationRouter } from "../modules/notifications/notification.routes";
import { vodRouter } from "../modules/vods/vod.routes";
import { clipRouter } from "../modules/clips/clip.routes";
import { requireAuth } from "../lib/auth";

export const v1Router = Router();

v1Router.use("/auth", authRouter);
v1Router.use("/users", usersRouter);
v1Router.use("/stream", streamRouter);
v1Router.use("/channels", channelsRouter);
v1Router.use("/studio", studioRouter);
v1Router.use("/transcoder", transcoderRouter);
v1Router.use("/dashboard", dashboardRouter);
v1Router.use("/xp", xpRouter);
v1Router.use("/predictions", predictionRouter);
v1Router.use("/super-chats", superChatRouter);
v1Router.use("/watch-parties", watchPartyRouter);
v1Router.use("/moderation", moderationRouter);
v1Router.use("/notifications", notificationRouter);
v1Router.use("/vods", vodRouter);
v1Router.use("/clips", clipRouter);

// Direct /leaderboard routes (in addition to /xp/leaderboard)
v1Router.get("/leaderboard/top", (req, res, next) => {
  xpController.getTop3(req, res, next);
});
v1Router.get("/leaderboard/me", requireAuth, (req, res, next) => {
  xpController.getMyRank(req, res, next);
});
v1Router.get("/leaderboard", (req, res, next) => {
  xpController.getPaginatedLeaderboard(req, res, next);
});

