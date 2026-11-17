import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { sendSuccess, AuthenticationError } from "@repo/backend-common";
import { notificationService } from "./notification.service";

const listQuery = z.object({ cursor: z.string().uuid().optional() });
const markReadBody = z.object({ ids: z.array(z.string().uuid()).max(100).optional() });

function requireUserId(req: Request): string {
  if (!req.user?.sub) throw new AuthenticationError("Authentication required");
  return req.user.sub;
}

export class NotificationController {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const { cursor } = listQuery.parse(req.query);
      return sendSuccess(res, await notificationService.list(requireUserId(req), cursor));
    } catch (error) {
      next(error);
    }
  }

  async unreadCount(req: Request, res: Response, next: NextFunction) {
    try {
      return sendSuccess(res, { unreadCount: await notificationService.unreadCount(requireUserId(req)) });
    } catch (error) {
      next(error);
    }
  }

  async markRead(req: Request, res: Response, next: NextFunction) {
    try {
      const { ids } = markReadBody.parse(req.body ?? {});
      return sendSuccess(res, { unreadCount: await notificationService.markRead(requireUserId(req), ids) });
    } catch (error) {
      next(error);
    }
  }
}

export const notificationController = new NotificationController();
