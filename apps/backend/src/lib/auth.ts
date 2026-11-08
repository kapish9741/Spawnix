import type { Request, Response, NextFunction } from "express";
import { createAuthMiddleware, verifyJwt } from "@repo/backend-common";
import { env } from "../config/env";

export const requireAuth = createAuthMiddleware({
  secret: env.JWT_SECRET,
  issuer: env.JWT_ISSUER,
  audience: env.JWT_AUDIENCE,
});

/** Attaches req.user when a valid Bearer token is present; anonymous otherwise. */
export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token) {
      try {
        req.user = await verifyJwt(token, env.JWT_SECRET, env.JWT_ISSUER, env.JWT_AUDIENCE);
      } catch {
        // Invalid/expired tokens are treated as anonymous on optional routes.
      }
    }
  }
  next();
}
