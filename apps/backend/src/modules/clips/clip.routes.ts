import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { sendSuccess, AuthenticationError } from "@repo/backend-common";
import { requireAuth } from "../../lib/auth";
import { limits } from "../../lib/rate-limit";
import { usernameParamsSchema } from "../channels/channels.schema";
import { clipService } from "./clip.service";

export const clipRouter = Router();

const idParams = z.object({ id: z.string().uuid() });
const createBody = z.object({
  streamId: z.string().uuid(),
  durationSeconds: z.number().int(),
  title: z.string().trim().max(100).optional(),
  /** Position in the recording the clip ends at; omit to clip the live edge. */
  endSeconds: z.number().min(0).optional(),
});

function userId(req: Request): string {
  if (!req.user?.sub) throw new AuthenticationError("Authentication required");
  return req.user.sub;
}

clipRouter.post("/", requireAuth, limits.write, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const body = createBody.parse(req.body);
    const clip = await clipService.create(userId(req), body.streamId, body.durationSeconds, body.title, body.endSeconds);
    return sendSuccess(res, clip, "Clip created", 201);
  } catch (error) {
    next(error);
  }
});

clipRouter.get("/", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { username } = usernameParamsSchema.parse(req.query);
    return sendSuccess(res, await clipService.listForChannel(username));
  } catch (error) {
    next(error);
  }
});

clipRouter.get("/:id", async (req: Request, res: Response, next: NextFunction) => {
  try {
    return sendSuccess(res, await clipService.view(idParams.parse(req.params).id));
  } catch (error) {
    next(error);
  }
});

clipRouter.delete("/:id", requireAuth, async (req: Request, res: Response, next: NextFunction) => {
  try {
    await clipService.remove(userId(req), idParams.parse(req.params).id);
    return sendSuccess(res, { ok: true }, "Clip deleted");
  } catch (error) {
    next(error);
  }
});
