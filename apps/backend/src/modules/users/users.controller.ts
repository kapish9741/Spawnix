import type { Request, Response, NextFunction } from "express";
import { sendSuccess, AuthenticationError } from "@repo/backend-common";
import { usersService } from "./users.service";

export class UsersController {
  async listUsers(req: Request, res: Response, next: NextFunction) {
    try {
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const cursor = req.query.cursor as string | undefined;
      const users = await usersService.listUsers(limit, cursor);
      return sendSuccess(res, users, "Fetched users successfully");
    } catch (error) {
      next(error);
    }
  }

  async getUserByUsername(req: Request, res: Response, next: NextFunction) {
    try {
      const { username } = req.params;
      const user = await usersService.getUserByUsername(username);
      return sendSuccess(res, user, "Fetched user profile successfully");
    } catch (error) {
      next(error);
    }
  }

  async getMyProfile(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) {
        throw new AuthenticationError("Authentication required");
      }
      const user = await usersService.getUserById(req.user.sub);
      return sendSuccess(res, user, "Fetched user profile successfully");
    } catch (error) {
      next(error);
    }
  }

  async updateProfile(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) {
        throw new AuthenticationError("Authentication required");
      }
      const updated = await usersService.updateProfile(req.user.sub, req.body);
      return sendSuccess(res, updated, "Profile updated successfully");
    } catch (error) {
      next(error);
    }
  }
}

export const usersController = new UsersController();
