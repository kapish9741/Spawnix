import type { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { sendSuccess, AuthenticationError } from "@repo/backend-common";
import { usernameParamsSchema } from "../channels/channels.schema";
import { moderationService, type Actor } from "./moderation.service";

const userIdParams = z.object({ userId: z.string().uuid() });
const addModeratorBody = z.object({ username: z.string().trim().min(1).max(64) });

function actorOf(req: Request): Actor {
  if (!req.user?.sub) throw new AuthenticationError("Authentication required");
  return { id: req.user.sub, role: req.user.role };
}

export class ModerationController {
  async getState(req: Request, res: Response, next: NextFunction) {
    try {
      const { username } = usernameParamsSchema.parse(req.params);
      return sendSuccess(res, await moderationService.getState(actorOf(req), username));
    } catch (error) {
      next(error);
    }
  }

  async addModerator(req: Request, res: Response, next: NextFunction) {
    try {
      const { username } = addModeratorBody.parse(req.body);
      await moderationService.addModerator(actorOf(req), username);
      return sendSuccess(res, { ok: true }, "Moderator added", 201);
    } catch (error) {
      next(error);
    }
  }

  async removeModerator(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = userIdParams.parse(req.params);
      await moderationService.removeModerator(actorOf(req), userId);
      return sendSuccess(res, { ok: true }, "Moderator removed");
    } catch (error) {
      next(error);
    }
  }

  async liftRestriction(req: Request, res: Response, next: NextFunction) {
    try {
      const { username } = usernameParamsSchema.parse(req.params);
      const { userId } = userIdParams.parse(req.params);
      await moderationService.liftRestriction(actorOf(req), username, userId);
      return sendSuccess(res, { ok: true }, "Restriction lifted");
    } catch (error) {
      next(error);
    }
  }
}

export const moderationController = new ModerationController();
