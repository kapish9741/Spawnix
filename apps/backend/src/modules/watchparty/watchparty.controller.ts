import type { Request, Response, NextFunction } from "express";
import { sendSuccess, AuthenticationError } from "@repo/backend-common";
import { watchPartyService } from "./watchparty.service";

export class WatchPartyController {
  async createParty(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const party = await watchPartyService.createParty(req.user.sub, req.body);
      return sendSuccess(res, party, "Watch party created");
    } catch (error) {
      next(error);
    }
  }

  async listPublicParties(req: Request, res: Response, next: NextFunction) {
    try {
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 20;
      const cursor = req.query.cursor as string | undefined;
      const result = await watchPartyService.listPublicParties(limit, cursor);
      return sendSuccess(res, result, "Fetched public watch parties");
    } catch (error) {
      next(error);
    }
  }

  async getParty(req: Request, res: Response, next: NextFunction) {
    try {
      const party = await watchPartyService.getParty(req.params.partyId);
      return sendSuccess(res, party, "Fetched watch party");
    } catch (error) {
      next(error);
    }
  }

  async getPartyByInviteCode(req: Request, res: Response, next: NextFunction) {
    try {
      const party = await watchPartyService.getPartyByInviteCode(req.params.inviteCode);
      return sendSuccess(res, party, "Fetched watch party");
    } catch (error) {
      next(error);
    }
  }

  async joinParty(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const party = await watchPartyService.joinParty(req.params.partyId, req.user.sub, req.body?.inviteCode);
      return sendSuccess(res, party, "Joined watch party");
    } catch (error) {
      next(error);
    }
  }

  async leaveParty(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      await watchPartyService.leaveParty(req.params.partyId, req.user.sub);
      return sendSuccess(res, { left: true }, "Left watch party");
    } catch (error) {
      next(error);
    }
  }

  async endParty(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      await watchPartyService.endParty(req.params.partyId, req.user.sub);
      return sendSuccess(res, { ended: true }, "Watch party ended");
    } catch (error) {
      next(error);
    }
  }

  async updateMuteState(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const { isMuted } = req.body;
      await watchPartyService.updateMuteState(req.params.partyId, req.user.sub, Boolean(isMuted));
      return sendSuccess(res, { isMuted: Boolean(isMuted) }, "Mute state updated");
    } catch (error) {
      next(error);
    }
  }

  async getMyParties(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const parties = await watchPartyService.getMyParties(req.user.sub);
      return sendSuccess(res, parties, "Fetched your active watch parties");
    } catch (error) {
      next(error);
    }
  }

  async updateStream(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.sub) throw new AuthenticationError("Authentication required");
      const { streamId } = req.body;
      const updated = await watchPartyService.updatePartyStream(req.params.partyId, req.user.sub, streamId || null);
      return sendSuccess(res, updated, "Watch party stream updated");
    } catch (error) {
      next(error);
    }
  }
}

export const watchPartyController = new WatchPartyController();
