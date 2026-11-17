import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { sendSuccess, AuthenticationError } from "@repo/backend-common";
import { requireAuth } from "../../lib/auth";
import { usernameParamsSchema } from "../channels/channels.schema";
import { vodService } from "./vod.service";

export const vodRouter = Router();

const idParams = z.object({ id: z.string().uuid() });

vodRouter.get("/", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { username } = usernameParamsSchema.parse(req.query);
    return sendSuccess(res, await vodService.listForChannel(username));
  } catch (error) {
    next(error);
  }
});

vodRouter.get("/:id", async (req: Request, res: Response, next: NextFunction) => {
  try {
    return sendSuccess(res, await vodService.get(idParams.parse(req.params).id));
  } catch (error) {
    next(error);
  }
});

vodRouter.delete("/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user?.sub) throw new AuthenticationError("Authentication required");
    await vodService.remove(req.user.sub, idParams.parse(req.params).id);
    return sendSuccess(res, { ok: true }, "Video deleted");
  } catch (error) {
    next(error);
  }
});
