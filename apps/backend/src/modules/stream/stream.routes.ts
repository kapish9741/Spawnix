import { Router } from "express";
import { createAuthMiddleware, verifyJwt } from "@repo/backend-common";
import { env } from "../../config/env";
import { streamController } from "./stream.controller";

export const streamRouter = Router();

const requireAuth = createAuthMiddleware({
  secret: env.JWT_SECRET,
  issuer: env.JWT_ISSUER,
  audience: env.JWT_AUDIENCE,
});

// Creator Stream Key & Config endpoints
streamRouter.get("/config", requireAuth, (req, res, next) => {
  streamController.getConfig(req, res, next);
});

streamRouter.post("/key/regenerate", requireAuth, (req, res, next) => {
  streamController.regenerateKey(req, res, next);
});

// Creator Dashboard Stream Control endpoints
streamRouter.post("/setup", requireAuth, (req, res, next) => {
  streamController.setup(req, res, next);
});

streamRouter.post("/go-live", requireAuth, (req, res, next) => {
  streamController.goLive(req, res, next);
});

streamRouter.post("/end", requireAuth, (req, res, next) => {
  streamController.endStream(req, res, next);
});

streamRouter.get("/status", requireAuth, (req, res, next) => {
  streamController.getStatus(req, res, next);
});

// Public endpoint for audience / viewers (no auth required)
streamRouter.get("/public/status", (req, res, next) => {
  streamController.getPublicStatus(req, res, next);
});

// Audience View Tracking & Watch History
const optionalAuth = async (req: any, _res: any, next: any) => {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      try {
        const claims = await verifyJwt(token, env.JWT_SECRET, env.JWT_ISSUER, env.JWT_AUDIENCE);
        req.user = claims;
      } catch {
        // Ignore expired or invalid tokens for optional auth
      }
    }
  }
  next();
};

streamRouter.post("/watch", optionalAuth, (req, res, next) => {
  streamController.recordView(req, res, next);
});

streamRouter.get("/watch-history", requireAuth, (req, res, next) => {
  streamController.getWatchHistory(req, res, next);
});

streamRouter.delete("/watch-history", requireAuth, (req, res, next) => {
  streamController.clearWatchHistory(req, res, next);
});

streamRouter.delete("/watch-history/:id", requireAuth, (req, res, next) => {
  streamController.deleteWatchHistoryItem(req, res, next);
});

// MediaMTX external authentication webhook (called by MediaMTX daemon)
streamRouter.post("/auth", (req, res, next) => {
  streamController.authenticate(req, res, next);
});

