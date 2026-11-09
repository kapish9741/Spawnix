import { Router } from "express";
import { validateBody, createAuthMiddleware } from "@repo/backend-common";
import { env } from "../../config/env";
import { RegisterSchema, LoginSchema, RefreshTokenSchema } from "./auth.schema";
import { authController } from "./auth.controller";
import { limits } from "../../lib/rate-limit";

export const authRouter = Router();

const requireAuth = createAuthMiddleware({
  secret: env.JWT_SECRET,
  issuer: env.JWT_ISSUER,
  audience: env.JWT_AUDIENCE,
});

authRouter.post("/register", limits.register, validateBody(RegisterSchema), (req, res, next) => {
  authController.register(req, res, next);
});

authRouter.post("/login", limits.login, validateBody(LoginSchema), (req, res, next) => {
  authController.login(req, res, next);
});

authRouter.post("/refresh", limits.refresh, validateBody(RefreshTokenSchema), (req, res, next) => {
  authController.refresh(req, res, next);
});

authRouter.post("/logout", (req, res, next) => {
  authController.logout(req, res, next);
});

authRouter.get("/me", requireAuth, (req, res, next) => {
  authController.me(req, res, next);
});
