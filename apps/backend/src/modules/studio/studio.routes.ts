import { Router } from "express";
import { requireAuth } from "../../lib/auth";
import { studioController } from "./studio.controller";

/** Creator-owned Live Studio resources. Every route is scoped to req.user. */
export const studioRouter = Router();

studioRouter.use(requireAuth);

studioRouter.get("/state", (req, res, next) => studioController.getState(req, res, next));

studioRouter.get("/destinations", (req, res, next) => studioController.listDestinations(req, res, next));
studioRouter.put("/destinations/:platform", (req, res, next) => studioController.upsertDestination(req, res, next));
studioRouter.delete("/destinations/:platform", (req, res, next) => studioController.deleteDestination(req, res, next));
studioRouter.post("/destinations/:platform/retry", (req, res, next) => studioController.retryDestination(req, res, next));

studioRouter.get("/effects", (req, res, next) => studioController.getEffects(req, res, next));
studioRouter.put("/effects", (req, res, next) => studioController.saveEffects(req, res, next));
