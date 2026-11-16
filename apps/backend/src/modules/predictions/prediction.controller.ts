import type { Request, Response, NextFunction } from "express";
import { sendSuccess, AuthenticationError, ValidationError } from "@repo/backend-common";
import { predictionService } from "./prediction.service";

export class PredictionController {
  async getUserPoints(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) {
        throw new AuthenticationError("Authentication required");
      }
      const points = await predictionService.getUserPoints(req.user.sub);
      return sendSuccess(res, { points, virtualPoints: points }, "Fetched user points balance successfully");

    } catch (error) {
      next(error);
    }
  }

  async getActivePrediction(req: Request, res: Response, next: NextFunction) {
    try {
      const { streamId } = req.params;
      const prediction = await predictionService.getActivePrediction(streamId, req.user?.sub);
      return sendSuccess(res, prediction, "Fetched active prediction successfully");
    } catch (error) {
      next(error);
    }
  }

  async createPrediction(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) {
        throw new AuthenticationError("Authentication required");
      }
      const { streamId } = req.params;
      const { question } = req.body;
      if (!question) {
        throw new ValidationError("Prediction question is required");
      }
      const created = await predictionService.createPrediction(req.user.sub, streamId, question);
      return sendSuccess(res, created, "Prediction created successfully", 201);
    } catch (error) {
      next(error);
    }
  }

  async enterPrediction(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) {
        throw new AuthenticationError("Authentication required");
      }
      const { predictionId } = req.params;
      const { option, stake } = req.body;
      const result = await predictionService.enterPrediction(req.user.sub, predictionId, option, stake);
      return sendSuccess(res, result, "Successfully entered prediction");
    } catch (error) {
      next(error);
    }
  }

  async lockPrediction(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) {
        throw new AuthenticationError("Authentication required");
      }
      const { predictionId } = req.params;
      const locked = await predictionService.lockPrediction(req.user.sub, predictionId);
      return sendSuccess(res, locked, "Prediction locked successfully");
    } catch (error) {
      next(error);
    }
  }

  async resolvePrediction(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) {
        throw new AuthenticationError("Authentication required");
      }
      const { predictionId } = req.params;
      const { winningOption } = req.body;
      const resolved = await predictionService.resolvePrediction(req.user.sub, predictionId, winningOption);
      return sendSuccess(res, resolved, "Prediction resolved successfully");
    } catch (error) {
      next(error);
    }
  }
}

export const predictionController = new PredictionController();
