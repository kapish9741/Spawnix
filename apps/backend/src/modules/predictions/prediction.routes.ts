
import { Router } from "express";
import { createAuthMiddleware } from "@repo/backend-common";
import { env } from "../../config/env";
import { predictionController } from "./prediction.controller";
import { limits } from "../../lib/rate-limit";

export const predictionRouter = Router();

const requireAuth = createAuthMiddleware({
  secret: env.JWT_SECRET,
  issuer: env.JWT_ISSUER,
  audience: env.JWT_AUDIENCE,
});

// Allow optional token decoding for fetching predictions so user's own entry is included
const optionalAuth = (req: any, res: any, next: any) => {
  if (req.headers.authorization) {
    return requireAuth(req, res, (err) => {
      // Ignore auth error for public read, just continue
      next();
    });
  }
  next();
};

// Virtual points balance
predictionRouter.get("/balance", requireAuth, (req, res, next) => {
  predictionController.getUserPoints(req, res, next);
});

// Active prediction on a stream
predictionRouter.get("/streams/:streamId/active", optionalAuth, (req, res, next) => {
  predictionController.getActivePrediction(req, res, next);
});

// Creator creates prediction on stream
predictionRouter.post("/streams/:streamId", requireAuth, (req, res, next) => {
  predictionController.createPrediction(req, res, next);
});

// Viewer enters prediction with stake
predictionRouter.post("/:predictionId/enter", requireAuth, limits.predictionEnter, (req, res, next) => {
  predictionController.enterPrediction(req, res, next);
});

// Creator locks prediction
predictionRouter.post("/:predictionId/lock", requireAuth, (req, res, next) => {
  predictionController.lockPrediction(req, res, next);
});

// Creator resolves prediction with winning option
predictionRouter.post("/:predictionId/resolve", requireAuth, (req, res, next) => {
  predictionController.resolvePrediction(req, res, next);
});
