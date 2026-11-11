import type { Request, Response, NextFunction } from "express";
import { sendSuccess, AuthenticationError } from "@repo/backend-common";
import { streamService } from "./stream.service";
import type { StreamSetupInput } from "./stream.service";

export class StreamController {
  /**
   * GET /api/v1/stream/config
   * Returns RTMP server URL and active stream key for authenticated creator.
   */
  async getConfig(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) {
        throw new AuthenticationError("Authentication required");
      }

      const config = await streamService.getOrCreateStreamConfig(req.user.sub);
      return sendSuccess(res, config, "Fetched stream configuration successfully");
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/v1/stream/key/regenerate
   * Invalidate old key and generate a fresh stream key.
   */
  async regenerateKey(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) {
        throw new AuthenticationError("Authentication required");
      }

      const config = await streamService.regenerateStreamKey(req.user.sub);
      return sendSuccess(res, config, "Stream key regenerated successfully. Previous key is now revoked.");
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/v1/stream/auth
   * MediaMTX webhook called synchronously when OBS starts streaming.
   * Responds with 200 OK to allow the stream or 401 Unauthorized to reject.
   */
  async authenticate(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await streamService.authenticateMediaMTX(req.body);

      if (!result.allowed) {
        return res.status(401).json({
          success: false,
          error: result.reason || "Unauthorized RTMP stream key",
        });
      }

      // MediaMTX accepts 200 / 204
      return res.status(200).send("OK");
    } catch (error) {
      console.error("[RTMP Auth Error]:", error);
      return res.status(401).json({
        success: false,
        error: "Authentication failed",
      });
    }
  }
  /**
   * POST /api/v1/stream/setup
   * Save stream metadata: title, description, thumbnail, category.
   */
  async setup(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const { title, description, thumbnailUrl, streamCategory } = req.body;
      const input: StreamSetupInput = { title, description, thumbnailUrl, streamCategory };
      const status = await streamService.updateStreamSetup(req.user.sub, input);
      return sendSuccess(res, status, "Stream setup saved");
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/v1/stream/go-live
   * Mark the stream as LIVE (called from dashboard when creator is ready).
   */
  async goLive(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const status = await streamService.goLive(req.user.sub);
      return sendSuccess(res, status, "Stream is now LIVE");
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/v1/stream/end
   * Mark the stream as ENDED and record session duration.
   */
  async endStream(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const status = await streamService.endStream(req.user.sub);
      return sendSuccess(res, status, "Stream ended successfully");
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/v1/stream/status
   * Get current creator live status and active stream metadata.
   */
  async getStatus(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const status = await streamService.getCreatorStatus(req.user.sub);
      return sendSuccess(res, status, "Creator status fetched");
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/v1/stream/public/status
   * Public endpoint for audience / viewers to check if a creator or channel is live.
   * If not live, hlsUrl is strictly null.
   */
  async getPublicStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const username = (req.query.username as string) || undefined;
      const status = await streamService.getPublicStreamStatus(username);
      return sendSuccess(res, status, "Public stream status fetched");
    } catch (error) {
      next(error);
    }
  }

  async listStreams(req: Request, res: Response, next: NextFunction) {
    try {
      const streams = await streamService.listPublicStreams();
      return sendSuccess(res, streams, "Public streams fetched");
    } catch (error) {
      next(error);
    }
  }

  /**
   * POST /api/v1/stream/watch
   * Record a stream view and heartbeat watch duration for authenticated users.
   */
  async recordView(req: Request, res: Response, next: NextFunction) {
    try {
      const { streamId, durationSeconds } = req.body || {};
      const userId = req.user?.sub;
      const result = await streamService.recordStreamView(streamId, userId, durationSeconds);
      return sendSuccess(res, result, "Stream view recorded");
    } catch (error) {
      next(error);
    }
  }

  /**
   * GET /api/v1/stream/watch-history
   * Retrieve the current user's watch history.
   */
  async getWatchHistory(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const history = await streamService.getUserWatchHistory(req.user.sub);
      return sendSuccess(res, history, "Watch history retrieved");
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /api/v1/stream/watch-history
   * Clear all watch history items for current user.
   */
  async clearWatchHistory(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const result = await streamService.clearUserWatchHistory(req.user.sub);
      return sendSuccess(res, result, "Watch history cleared");
    } catch (error) {
      next(error);
    }
  }

  /**
   * DELETE /api/v1/stream/watch-history/:id
   * Delete a single history entry.
   */
  async deleteWatchHistoryItem(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const { id } = req.params;
      const result = await streamService.deleteWatchHistoryItem(req.user.sub, id);
      return sendSuccess(res, result, "History entry deleted");
    } catch (error) {
      next(error);
    }
  }
}

export const streamController = new StreamController();
