import { prisma, type StreamDestination } from "@repo/db";
import { NotFoundError, ValidationError } from "@repo/backend-common";
import {
  DESTINATION_PLATFORM_INFO,
  DESTINATION_PLATFORMS,
  DESTINATION_STREAM_KEY_PATTERN,
  validateDestinationIngestUrl,
  type DestinationPlatform,
  type DestinationState,
  type StreamDestinationDto,
} from "@repo/common";
import { env } from "../../config/env";
import { decryptStreamKey, encryptStreamKey } from "../stream/stream.crypto";
import { forwarderService, type ForwardTarget } from "./forwarder.service";
import type { DestinationUpdateInput } from "./studio.schema";

function destinationSecret(): string {
  if (env.DESTINATION_SECRET) return env.DESTINATION_SECRET;
  if (env.NODE_ENV === "production") {
    throw new Error("DESTINATION_SECRET must be set in production");
  }
  return env.JWT_SECRET;
}

function idleState(dest: StreamDestination): DestinationState {
  if (!dest.enabled) return "DISABLED";
  // A forwarder that gave up stays FAILED until retried or the next broadcast.
  return dest.lastState === "FAILED" ? "FAILED" : "READY";
}

export function toDestinationDto(platform: DestinationPlatform, dest: StreamDestination | null): StreamDestinationDto {
  if (!dest) {
    return {
      id: null,
      platform,
      connectionType: "MANUAL_RTMP",
      configured: false,
      enabled: false,
      ingestUrl: null,
      keyLast4: null,
      chatChannel: null,
      status: { destinationId: "", platform, state: "NOT_CONFIGURED" },
      updatedAt: null,
    };
  }
  const runtime = forwarderService.runtimeStatus(dest.id);
  return {
    id: dest.id,
    platform,
    connectionType: "MANUAL_RTMP",
    configured: true,
    enabled: dest.enabled,
    ingestUrl: dest.ingestUrl,
    keyLast4: dest.keyLast4,
    chatChannel: dest.chatChannel,
    status: runtime ?? {
      destinationId: dest.id,
      platform,
      state: idleState(dest),
      error: dest.lastError,
    },
    updatedAt: dest.updatedAt.toISOString(),
  };
}

/** Builds the outbound target. The returned URL contains the secret key. */
export function buildForwardTarget(dest: StreamDestination): ForwardTarget {
  const key = decryptStreamKey(dest.encryptedStreamKey, destinationSecret());
  const outputUrl = `${dest.ingestUrl.replace(/\/+$/, "")}/${key}`;
  return { destinationId: dest.id, platform: dest.platform, outputUrl, secrets: [key, outputUrl] };
}

export class DestinationsService {
  private async creatorProfileId(userId: string): Promise<string> {
    const profile = await prisma.creatorProfile.upsert({
      where: { userId },
      create: { userId, streamTitle: "Live Stream" },
      update: {},
      select: { id: true },
    });
    return profile.id;
  }

  async list(userId: string): Promise<StreamDestinationDto[]> {
    const creatorProfileId = await this.creatorProfileId(userId);
    const rows = await prisma.streamDestination.findMany({ where: { creatorProfileId } });
    return DESTINATION_PLATFORMS.map((p) => toDestinationDto(p, rows.find((r) => r.platform === p) ?? null));
  }

  async upsert(userId: string, platform: DestinationPlatform, input: DestinationUpdateInput): Promise<StreamDestination> {
    const creatorProfileId = await this.creatorProfileId(userId);
    const existing = await prisma.streamDestination.findUnique({
      where: { creatorProfileId_platform: { creatorProfileId, platform } },
    });

    const ingestUrl = input.ingestUrl ?? existing?.ingestUrl ?? DESTINATION_PLATFORM_INFO[platform].defaultIngestUrl;
    const urlError = validateDestinationIngestUrl(platform, ingestUrl);
    if (urlError) throw new ValidationError(urlError);

    if (input.streamKey !== undefined && !DESTINATION_STREAM_KEY_PATTERN.test(input.streamKey)) {
      throw new ValidationError("Stream key format looks wrong. Copy it again from the platform dashboard.");
    }
    if (!existing && !input.streamKey) {
      throw new ValidationError("A stream key is required to add this destination");
    }
    if (!existing) {
      const count = await prisma.streamDestination.count({ where: { creatorProfileId } });
      if (count >= env.MAX_DESTINATIONS_PER_CREATOR) {
        throw new ValidationError(`You can add up to ${env.MAX_DESTINATIONS_PER_CREATOR} destinations`);
      }
    }

    const keyFields = input.streamKey
      ? { encryptedStreamKey: encryptStreamKey(input.streamKey, destinationSecret()), keyLast4: input.streamKey.slice(-4) }
      : {};
    const chatChannel = input.chatChannel === undefined ? undefined : input.chatChannel || null;

    if (existing) {
      return prisma.streamDestination.update({
        where: { id: existing.id },
        data: {
          ingestUrl,
          ...keyFields,
          ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
          ...(chatChannel !== undefined ? { chatChannel } : {}),
          // New credentials or toggling clears a stale failure.
          ...(input.streamKey || input.enabled !== undefined ? { lastState: "READY", lastError: null } : {}),
        },
      });
    }

    return prisma.streamDestination.create({
      data: {
        creatorProfileId,
        platform,
        ingestUrl,
        encryptedStreamKey: keyFields.encryptedStreamKey!,
        keyLast4: keyFields.keyLast4!,
        enabled: input.enabled ?? true,
        chatChannel: chatChannel ?? null,
      },
    });
  }

  async remove(userId: string, platform: DestinationPlatform): Promise<StreamDestination> {
    const creatorProfileId = await this.creatorProfileId(userId);
    const existing = await prisma.streamDestination.findUnique({
      where: { creatorProfileId_platform: { creatorProfileId, platform } },
    });
    if (!existing) throw new NotFoundError("Destination not found");
    await forwarderService.stop(existing.id);
    await prisma.streamDestination.delete({ where: { id: existing.id } });
    return existing;
  }

  async findOwned(userId: string, platform: DestinationPlatform): Promise<StreamDestination> {
    const creatorProfileId = await this.creatorProfileId(userId);
    const dest = await prisma.streamDestination.findUnique({
      where: { creatorProfileId_platform: { creatorProfileId, platform } },
    });
    if (!dest) throw new NotFoundError("Destination not found");
    return dest;
  }
}

export const destinationsService = new DestinationsService();
