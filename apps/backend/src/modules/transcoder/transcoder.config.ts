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

export function getTranscoderSettings(): TranscoderSettings {
  return {
    ffmpegPath: resolveBinary("ffmpeg", env.FFMPEG_PATH),
    ffprobePath: resolveBinary("ffprobe", env.FFPROBE_PATH),
    streamsDir: path.resolve(env.STREAMS_DIR),
    rtmpBaseUrl: env.RTMP_SERVER_URL.replace(/\/$/, ""),
    segmentDuration: env.HLS_SEGMENT_DURATION,
    listSize: env.HLS_LIST_SIZE,
    publicBaseUrl: env.PUBLIC_STREAM_BASE_URL.replace(/\/$/, ""),
  };
}

/**
 * Storage Driver Interface.
 * Allows seamless future migration from Local Filesystem to S3 / Object Storage + CDN.
 */
export interface IStorageDriver {
  ensureStreamDir(streamId: string): Promise<string>;
  getStreamDir(streamId: string): string;
  writeMasterPlaylist(streamId: string, content: string): Promise<string>;
  hasMasterPlaylist(streamId: string): Promise<boolean>;
  getFilePath(streamId: string, relativePath: string): string;
  fileExists(streamId: string, relativePath: string): Promise<boolean>;
  readFile(streamId: string, relativePath: string): Promise<Buffer | null>;
  cleanupStream(streamId: string): Promise<void>;
}

export class LocalStorageDriver implements IStorageDriver {
  private baseDir: string;

  constructor(baseDir?: string) {
    this.baseDir = baseDir || getTranscoderSettings().streamsDir;
  }

  getStreamDir(streamId: string): string {
    // Sanitize streamId to prevent directory traversal
    const safeId = streamId.replace(/[^a-zA-Z0-9_-]/g, "");
    return path.join(this.baseDir, safeId);
  }

  async ensureStreamDir(streamId: string): Promise<string> {
    const dir = this.getStreamDir(streamId);
    await fs.mkdir(dir, { recursive: true });
    return dir;
  }

  async writeMasterPlaylist(streamId: string, content: string): Promise<string> {
    const dir = await this.ensureStreamDir(streamId);
    const filePath = path.join(dir, "master.m3u8");
    await fs.writeFile(filePath, content, "utf8");
    return filePath;
  }

  async hasMasterPlaylist(streamId: string): Promise<boolean> {
    const filePath = path.join(this.getStreamDir(streamId), "master.m3u8");
    try {
      await fs.access(filePath);
      return true;
    } catch {
      return false;
    }
  }

  getFilePath(streamId: string, relativePath: string): string {
    const streamDir = this.getStreamDir(streamId);
    // Prevent directory traversal attacks
    const normalized = path.normalize(relativePath).replace(/^(\.\.[\/\\])+/, "");
    const safePath = path.join(streamDir, normalized);
    if (!safePath.startsWith(streamDir)) {
      throw new Error("Invalid path traversal detected");
    }
    return safePath;
  }

  async fileExists(streamId: string, relativePath: string): Promise<boolean> {
    try {
      const p = this.getFilePath(streamId, relativePath);
      await fs.access(p);
      return true;
    } catch {
      return false;
    }
  }

  async readFile(streamId: string, relativePath: string): Promise<Buffer | null> {
    try {
      const p = this.getFilePath(streamId, relativePath);
      return await fs.readFile(p);
    } catch {
      return null;
    }
  }

  async cleanupStream(streamId: string): Promise<void> {
    const dir = this.getStreamDir(streamId);
    try {
      await fs.rm(dir, { recursive: true, force: true });
    } catch (err) {
      console.warn(`[StorageDriver] Failed to clean up stream directory ${dir}:`, err);
    }
  }
}

export const storageDriver = new LocalStorageDriver();
