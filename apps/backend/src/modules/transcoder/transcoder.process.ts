import { spawn, ChildProcess } from "node:child_process";
import path from "node:path";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import {
  StreamQualityProfile,
  TranscodingStatus,
  generateMasterPlaylist,
  MasterPlaylistVariant,
} from "@repo/common";
import { getTranscoderSettings, storageDriver } from "./transcoder.config";
import { env } from "../../config/env";

/** Recording lives next to the live variants: <streamDir>/vod/index.m3u8 (served by the HLS route). */
export const VOD_DIR_NAME = "vod";
export const VOD_PLAYLIST = `${VOD_DIR_NAME}/index.m3u8`;
import { validateStreamUrl } from "./transcoder.probe";

export interface TranscodingJobEvents {
  onStatusChange?: (job: TranscodingJob, newStatus: TranscodingStatus) => void;
  onReady?: (job: TranscodingJob) => void;
  onError?: (job: TranscodingJob, error: Error) => void;
  onExit?: (job: TranscodingJob, code: number | null) => void;
}

export interface TranscodingJobOptions {
  streamId: string;
  rtmpUrl: string;
  profiles: StreamQualityProfile[];
  segmentDuration?: number;
  listSize?: number;
  maxRetries?: number;
  events?: TranscodingJobEvents;
}

export function validateStreamId(id: string): string {
  if (!id || typeof id !== "string" || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    throw new Error(`Invalid stream ID: ${id}`);
  }
  return id;
}

