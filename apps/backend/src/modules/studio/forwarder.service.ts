import { prisma } from "@repo/db";
import {
  studioRoomId,
  type DestinationPlatform,
  type DestinationState,
  type DestinationStatusPayload,
} from "@repo/common";
import { env } from "../../config/env";
import { redisBus } from "../../lib/redis";
import { ManagedProcess, type ManagedProcessState } from "../../lib/managed-process";
import { getTranscoderSettings } from "../transcoder/transcoder.config";

/**
 * Outbound multistream router: relays the creator's single OBS ingest to external
 * platforms with `-c copy` (no re-encode), one supervised FFmpeg per destination.
 * Destinations fail and retry independently; nothing here can end the SpawniX stream.
 */

export interface ForwardTarget {
  destinationId: string;
  platform: DestinationPlatform;
  /** Full RTMP(S) URL including the destination key. Secret: never log or return. */
  outputUrl: string;
  secrets: string[];
}

export function buildForwarderArgs(inputUrl: string, outputUrl: string): string[] {
  return [
    "-nostdin",
    "-hide_banner",
    "-loglevel", "error",
    "-rw_timeout", "15000000", // 15s socket timeout -> surfaces dead connections as exits
    "-i", inputUrl,
    "-map", "0:v:0",
    "-map", "0:a:0?",
    "-c", "copy",
    "-f", "flv",
    "-flvflags", "no_duration_filesize",
    "-progress", "pipe:1",
    "-nostats",
    outputUrl,
  ];
}

