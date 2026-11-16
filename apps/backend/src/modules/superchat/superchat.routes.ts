import { Router } from "express";
import { createAuthMiddleware } from "@repo/backend-common";
import { env } from "../../config/env";
import { superChatController } from "./superchat.controller";
import { limits } from "../../lib/rate-limit";

export const superChatRouter = Router();

const requireAuth = createAuthMiddleware({
  secret: env.JWT_SECRET,
  issuer: env.JWT_ISSUER,
  audience: env.JWT_AUDIENCE,
});

// Send a super chat
superChatRouter.post("/", requireAuth, limits.superChat, (req, res, next) => {
  superChatController.sendSuperChat(req, res, next);
});

// Get recent super chats for a room
superChatRouter.get("/:roomId", (req, res, next) => {
  superChatController.getRecentSuperChats(req, res, next);
});
