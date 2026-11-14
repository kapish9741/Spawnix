import type { Request, Response, NextFunction } from "express";
import { sendSuccess, AuthenticationError } from "@repo/backend-common";
import { dashboardService } from "./dashboard.service";

export class DashboardController {
  /**
   * GET /api/v1/dashboard/stats
   */
  async getStats(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const stats = await dashboardService.getDashboardStats(req.user.sub);
      return sendSuccess(res, stats, "Dashboard stats fetched");
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/v1/dashboard/past-streams
   */
  async getPastStreams(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const cursor = req.query.cursor as string | undefined;
      const limit = Math.min(Number(req.query.limit) || 10, 50);
      const result = await dashboardService.getPastStreams(req.user.sub, cursor, limit);
      return sendSuccess(res, result, "Past streams fetched");
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/v1/dashboard/scheduled
   */
  async getScheduled(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const items = await dashboardService.getScheduledStreams(req.user.sub);
      return sendSuccess(res, items, "Scheduled streams fetched");
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/v1/dashboard/schedule
   */
  async scheduleStream(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const { title, description, thumbnailUrl, streamCategory, scheduledAt } = req.body;
      if (!title || !scheduledAt) {
        return res.status(400).json({ success: false, error: "title and scheduledAt are required" });
      }
      const result = await dashboardService.scheduleStream(req.user.sub, {
        title,
        description,
        thumbnailUrl,
        streamCategory,
        scheduledAt,
      });
      return sendSuccess(res, result, "Stream scheduled successfully");
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /api/v1/dashboard/scheduled/:id
   */
  async cancelScheduled(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      await dashboardService.cancelScheduledStream(req.user.sub, req.params.id);
      return sendSuccess(res, null, "Scheduled stream cancelled");
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/v1/dashboard/past-streams/:id
   */
  async getPastStreamById(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const details = await dashboardService.getPastStreamById(req.user.sub, req.params.id);
      return sendSuccess(res, details, "Past stream details fetched");
    } catch (error) {
      next(error);
    }
  }

  /**
   * PATCH /api/v1/dashboard/past-streams/:id
   */
  async updatePastStream(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const { title, description, thumbnailUrl, streamCategory, tags } = req.body;
      const updated = await dashboardService.updatePastStream(req.user.sub, req.params.id, {
        title,
        description,
        thumbnailUrl,
        streamCategory,
        tags,
      });
      return sendSuccess(res, updated, "Stream metadata updated");
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/v1/dashboard/analytics
   */
  async getAnalytics(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const range = (req.query.range as string) || "30d";
      const analytics = await dashboardService.getChannelAnalytics(req.user.sub, range);
      return sendSuccess(res, analytics, "Channel analytics fetched");
    } catch (error) {
      next(error);
    }
  }
}

export const dashboardController = new DashboardController();
