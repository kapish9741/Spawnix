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

