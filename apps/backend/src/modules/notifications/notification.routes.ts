import { Router } from "express";
import { requireAuth } from "../../lib/auth";
import { notificationController } from "./notification.controller";

export const notificationRouter = Router();

notificationRouter.get("/", requireAuth, (req, res, next) => notificationController.list(req, res, next));
notificationRouter.get("/unread-count", requireAuth, (req, res, next) => notificationController.unreadCount(req, res, next));
notificationRouter.post("/read", requireAuth, (req, res, next) => notificationController.markRead(req, res, next));
