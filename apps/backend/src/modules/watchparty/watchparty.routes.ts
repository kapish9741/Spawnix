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

// Join a party
watchPartyRouter.post("/:partyId/join", requireAuth, (req, res, next) => {
  watchPartyController.joinParty(req, res, next);
});

// Leave a party
watchPartyRouter.post("/:partyId/leave", requireAuth, (req, res, next) => {
  watchPartyController.leaveParty(req, res, next);
});

// End a party (host only)
watchPartyRouter.post("/:partyId/end", requireAuth, (req, res, next) => {
  watchPartyController.endParty(req, res, next);
});

// Update mute state
watchPartyRouter.patch("/:partyId/mute", requireAuth, (req, res, next) => {
  watchPartyController.updateMuteState(req, res, next);
});

// Update party stream (host only)
watchPartyRouter.patch("/:partyId/stream", requireAuth, (req, res, next) => {
  watchPartyController.updateStream(req, res, next);
});
