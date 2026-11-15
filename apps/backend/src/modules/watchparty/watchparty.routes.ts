import { Router } from "express";
import { createAuthMiddleware } from "@repo/backend-common";
import { env } from "../../config/env";
import { watchPartyController } from "./watchparty.controller";

export const watchPartyRouter = Router();

const requireAuth = createAuthMiddleware({
  secret: env.JWT_SECRET,
  issuer: env.JWT_ISSUER,
  audience: env.JWT_AUDIENCE,
});

// List public active watch parties
watchPartyRouter.get("/", (req, res, next) => {
  watchPartyController.listPublicParties(req, res, next);
});

// Get user's active parties
watchPartyRouter.get("/mine", requireAuth, (req, res, next) => {
  watchPartyController.getMyParties(req, res, next);
});

// Get a party by invite code
watchPartyRouter.get("/invite/:inviteCode", (req, res, next) => {
  watchPartyController.getPartyByInviteCode(req, res, next);
});

// Get a specific party
watchPartyRouter.get("/:partyId", (req, res, next) => {
  watchPartyController.getParty(req, res, next);
});

// Create a new watch party
watchPartyRouter.post("/", requireAuth, (req, res, next) => {
  watchPartyController.createParty(req, res, next);
});

