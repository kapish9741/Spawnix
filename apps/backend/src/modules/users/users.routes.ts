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

usersRouter.get("/", (req, res, next) => {
  usersController.listUsers(req, res, next);
});

usersRouter.get("/:username", (req, res, next) => {
  usersController.getUserByUsername(req, res, next);
});

usersRouter.patch("/me", requireAuth, (req, res, next) => {
  usersController.updateProfile(req, res, next);
});
