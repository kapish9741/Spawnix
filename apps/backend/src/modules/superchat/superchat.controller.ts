import type { Request, Response, NextFunction } from "express";
import { sendSuccess, AuthenticationError, ValidationError } from "@repo/backend-common";
import { superChatService } from "./superchat.service";

export class SuperChatController {
  async sendSuperChat(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) {
        throw new AuthenticationError("Authentication required");
      }
      const { roomId, amount, message } = req.body;
      if (!roomId) {
        throw new ValidationError("roomId is required");
      }
      const result = await superChatService.sendSuperChat(
        req.user.sub,
        roomId,
        amount,
        message
      );
      return sendSuccess(res, result, "Super Chat sent successfully", 201);
    } catch (error) {
      next(error);
    }
  }

  async getRecentSuperChats(req: Request, res: Response, next: NextFunction) {
    try {
      const { roomId } = req.params;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const results = await superChatService.getRecentSuperChats(roomId, limit);
      return sendSuccess(res, results, "Fetched recent Super Chats successfully");
    } catch (error) {
      next(error);
    }
  }
}

export const superChatController = new SuperChatController();
