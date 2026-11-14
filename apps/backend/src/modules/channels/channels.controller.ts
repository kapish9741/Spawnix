import type { Request, Response, NextFunction } from "express";
import { sendSuccess, AuthenticationError } from "@repo/backend-common";
import { channelsService } from "./channels.service";
import { liveListQuerySchema, usernameParamsSchema } from "./channels.schema";

function requireUserId(req: Request): string {
  if (!req.user?.sub) throw new AuthenticationError("Authentication required");
  return req.user.sub;
}

export class ChannelsController {
  async listLive(req: Request, res: Response, next: NextFunction) {
    try {
      const { limit } = liveListQuerySchema.parse(req.query);
      return sendSuccess(res, await channelsService.listLive(limit));
    } catch (error) {
      next(error);
    }
  }

  async listFollowing(req: Request, res: Response, next: NextFunction) {
    try {
      return sendSuccess(res, await channelsService.listFollowing(requireUserId(req)));
    } catch (error) {
      next(error);
    }
  }

  async getChannel(req: Request, res: Response, next: NextFunction) {
    try {
      const { username } = usernameParamsSchema.parse(req.params);
      const viewer = req.user?.sub ? { id: req.user.sub, role: req.user.role } : undefined;
      return sendSuccess(res, await channelsService.getChannel(username, viewer));
    } catch (error) {
      next(error);
    }
  }

  async follow(req: Request, res: Response, next: NextFunction) {
    try {
      const { username } = usernameParamsSchema.parse(req.params);
      return sendSuccess(res, await channelsService.follow(requireUserId(req), username));
    } catch (error) {
      next(error);
    }
  }

  async unfollow(req: Request, res: Response, next: NextFunction) {
    try {
      const { username } = usernameParamsSchema.parse(req.params);
      return sendSuccess(res, await channelsService.unfollow(requireUserId(req), username));
    } catch (error) {
      next(error);
    }
  }
}

export const channelsController = new ChannelsController();
