import { Router } from "express";
import { createAuthMiddleware } from "@repo/backend-common";
import { env } from "../../config/env";
import { usersController } from "./users.controller";

export const usersRouter = Router();

const requireAuth = createAuthMiddleware({
  secret: env.JWT_SECRET,
  issuer: env.JWT_ISSUER,
  audience: env.JWT_AUDIENCE,
});

// Get current user profile (PART 9: GET /api/v1/users/me/profile)
usersRouter.get("/me/profile", requireAuth, (req, res, next) => {
  usersController.getMyProfile(req, res, next);
});

// Update current user profile (PART 9: PATCH /api/v1/users/me/profile)
usersRouter.patch("/me/profile", requireAuth, (req, res, next) => {
  usersController.updateProfile(req, res, next);
});

// Legacy /me alias
usersRouter.get("/me", requireAuth, (req, res, next) => {
  usersController.getMyProfile(req, res, next);
});
usersRouter.patch("/me", requireAuth, (req, res, next) => {
  usersController.updateProfile(req, res, next);
});

usersRouter.get("/", (req, res, next) => {
  usersController.listUsers(req, res, next);
});

usersRouter.get("/:username", (req, res, next) => {
  usersController.getUserByUsername(req, res, next);
});
