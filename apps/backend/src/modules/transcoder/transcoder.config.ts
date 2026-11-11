import path from "node:path";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import { env } from "../../config/env";
import { STREAM_PROFILES, StreamQualityProfile } from "@repo/common";

export { STREAM_PROFILES, type StreamQualityProfile };

export interface TranscoderSettings {
  ffmpegPath: string;
  ffprobePath: string;
  streamsDir: string;
  rtmpBaseUrl: string;
  segmentDuration: number;
  listSize: number;
  publicBaseUrl: string;
}

/**
 * Resolves binary paths, falling back to system locations if not found on basic PATH.
 */
function resolveBinary(binaryName: string, configuredPath: string): string {
  if (configuredPath && configuredPath !== binaryName && existsSync(configuredPath)) {
    return configuredPath;
  }
  const commonPaths = [
    `/opt/homebrew/bin/${binaryName}`,
    `/usr/local/bin/${binaryName}`,
    `/usr/bin/${binaryName}`,
  ];
  for (const p of commonPaths) {
    if (existsSync(p)) {
      return p;
    }
  }
  return binaryName;
}

