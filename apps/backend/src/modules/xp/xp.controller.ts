import type { Request, Response, NextFunction } from "express";
import { sendSuccess, AuthenticationError } from "@repo/backend-common";
import { xpService } from "./xp.service";

export class XpController {
  async getMyLevelInfo(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) {
        throw new AuthenticationError("Authentication required");
      }
      const data = await xpService.getUserLevelInfo(req.user.sub);
      return sendSuccess(res, data, "Fetched user level and XP progress successfully");
    } catch (error) {
      next(error);
    }
  }

  async getUserLevelInfo(req: Request, res: Response, next: NextFunction) {
    try {
      const { userId } = req.params;
      const data = await xpService.getUserLevelInfo(userId);
      return sendSuccess(res, data, "Fetched user level info successfully");
    } catch (error) {
      next(error);
    }
  }

  async getLeaderboard(req: Request, res: Response, next: NextFunction) {
    try {
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 25;
      const data = await xpService.getLeaderboard(limit);
      return sendSuccess(res, data, "Fetched XP leaderboard successfully");
    } catch (error) {
      next(error);
    }
  }

  async getPaginatedLeaderboard(req: Request, res: Response, next: NextFunction) {
    try {
      const cursor = req.query.cursor ? String(req.query.cursor) : undefined;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const data = await xpService.getPaginatedLeaderboard(cursor, limit);
      return sendSuccess(res, data, "Fetched paginated leaderboard successfully");
    } catch (error) {
      next(error);
    }
  }

  async getMyRank(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) {
        throw new AuthenticationError("Authentication required");
      }
      const data = await xpService.getMyRank(req.user.sub);
      return sendSuccess(res, data, "Fetched your leaderboard rank");
    } catch (error) {
      next(error);
    }
  }

  async getTop3(req: Request, res: Response, next: NextFunction) {
    try {
      const data = await xpService.getCachedTop3();
      return sendSuccess(res, data, "Fetched top 3 leaderboard successfully");
    } catch (error) {
      next(error);
    }
  }
}

export const xpController = new XpController();

