import type { Request, Response, NextFunction } from "express";
import { prisma } from "@repo/db";
import { AuthenticationError, sendSuccess } from "@repo/backend-common";
import {
  DEFAULT_EFFECT_SETTINGS,

  type ChatSourceStatusPayload,
  type EffectSettings,
  type StudioAudioMonitorStatusPayload,
} from "@repo/common";
import { redisBus } from "../../lib/redis";
import { destinationsService, toDestinationDto } from "./destinations.service";
import { loadStudioStatus } from "./studio-status.store";
import { retryRequestKey } from "./studio.runtime";
import { destinationUpdateSchema, effectSettingsSchema, platformParamsSchema } from "./studio.schema";

function userId(req: Request): string {
  if (!req.user?.sub) throw new AuthenticationError("Authentication required");
  return req.user.sub;
}

async function loadEffects(uid: string): Promise<EffectSettings> {
  const profile = await prisma.creatorProfile.findUnique({ where: { userId: uid }, select: { effectSettings: true } });
  const parsed = effectSettingsSchema.safeParse(profile?.effectSettings);
  return parsed.success ? (parsed.data as EffectSettings) : DEFAULT_EFFECT_SETTINGS;
}

export class StudioController {
  /** Snapshot for a studio client: everything the realtime events would have told it so far. */
  async getState(req: Request, res: Response, next: NextFunction) {
    try {
      const uid = userId(req);
      const [destinations, audio, effects, ...chat] = await Promise.all([
        destinationsService.list(uid),
        loadStudioStatus<StudioAudioMonitorStatusPayload>(uid, "audio"),
        loadEffects(uid),
        ...(["youtube", "twitch", "kick"] as const).map((p) => loadStudioStatus<ChatSourceStatusPayload>(uid, `chat:${p}`)),
      ]);
      return sendSuccess(res, {
        destinations,
        audioMonitor: audio,
        chatSources: chat.filter((c): c is ChatSourceStatusPayload => c !== null),
        effects,
      });
    } catch (error) {
      next(error);
    }
  }

  async listDestinations(req: Request, res: Response, next: NextFunction) {
    try {
      return sendSuccess(res, await destinationsService.list(userId(req)));
    } catch (error) {
      next(error);
    }
  }

  async upsertDestination(req: Request, res: Response, next: NextFunction) {
    try {
      const { platform } = platformParamsSchema.parse(req.params);
      const input = destinationUpdateSchema.parse(req.body ?? {});
      const saved = await destinationsService.upsert(userId(req), platform, input);
      return sendSuccess(res, toDestinationDto(platform, saved), "Destination saved");
    } catch (error) {
      next(error);
    }
  }

  async deleteDestination(req: Request, res: Response, next: NextFunction) {
    try {
      const { platform } = platformParamsSchema.parse(req.params);
      await destinationsService.remove(userId(req), platform);
      return sendSuccess(res, toDestinationDto(platform, null), "Destination removed");
    } catch (error) {
      next(error);
    }
  }

  /** Asks the media leader to restart this destination's forwarder on its next tick. */
  async retryDestination(req: Request, res: Response, next: NextFunction) {
    try {
      const { platform } = platformParamsSchema.parse(req.params);
      const dest = await destinationsService.findOwned(userId(req), platform);
      await redisBus.set(retryRequestKey(dest.id), "1", 60);
      const updated = await prisma.streamDestination.update({
        where: { id: dest.id },
        data: { lastState: "READY", lastError: null },
      });
      return sendSuccess(res, toDestinationDto(platform, updated), "Retry requested");
    } catch (error) {
      next(error);
    }
  }

  async getEffects(req: Request, res: Response, next: NextFunction) {
    try {
      return sendSuccess(res, await loadEffects(userId(req)));
    } catch (error) {
      next(error);
    }
  }

  async saveEffects(req: Request, res: Response, next: NextFunction) {
    try {
      const uid = userId(req);
      const settings = effectSettingsSchema.parse(req.body);
      await prisma.creatorProfile.upsert({
        where: { userId: uid },
        create: { userId: uid, streamTitle: "Live Stream", effectSettings: settings },
        update: { effectSettings: settings },
      });
      return sendSuccess(res, settings, "Effect preferences saved");
    } catch (error) {
      next(error);
    }
  }
}

export const studioController = new StudioController();
