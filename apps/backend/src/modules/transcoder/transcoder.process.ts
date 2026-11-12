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

export class TranscodingJob {
  readonly streamId: string;
  readonly rtmpUrl: string;
  readonly profiles: StreamQualityProfile[];
  readonly segmentDuration: number;
  readonly listSize: number;
  readonly maxRetries: number;

  status: TranscodingStatus = "OFFLINE";
  pid?: number;
  startTime?: Date;
  outputDir: string;
  masterPlaylistPath: string;
  retryCount = 0;
  recentStderr: string[] = [];
  lastError?: string;

  private childProcess: ChildProcess | null = null;
  private isIntentionalStop = false;
  private retryTimeout: NodeJS.Timeout | null = null;
  private readyCheckInterval: NodeJS.Timeout | null = null;
  private events: TranscodingJobEvents;

  constructor(options: TranscodingJobOptions) {
    this.streamId = validateStreamId(options.streamId);
    this.rtmpUrl = validateStreamUrl(options.rtmpUrl);
    this.profiles = options.profiles;
    this.segmentDuration = options.segmentDuration || getTranscoderSettings().segmentDuration;
    this.listSize = options.listSize || getTranscoderSettings().listSize;
    this.maxRetries = options.maxRetries !== undefined ? options.maxRetries : 3;
    this.events = options.events || {};

    this.outputDir = storageDriver.getStreamDir(this.streamId);
    this.masterPlaylistPath = path.join(this.outputDir, "master.m3u8");
  }

  private setStatus(newStatus: TranscodingStatus) {
    if (this.status !== newStatus) {
      this.status = newStatus;
      this.events.onStatusChange?.(this, newStatus);
    }
  }

  /**
   * Generates the multi-output FFmpeg command argument array safely.
   * NEVER uses shell string execution.
   */
  buildFfmpegArgs(): string[] {
    const args: string[] = [
      "-y",
      "-nostdin",
      "-hide_banner",
      "-loglevel", "warning",
      // Low-latency RTMP ingest parameters
      "-fflags", "+nobuffer+genpts",
      "-flags", "low_delay",
      "-i", this.rtmpUrl,
    ];

    const numProfiles = this.profiles.length;
    if (numProfiles === 0) {
      throw new Error("Cannot transcode with 0 profiles");
    }

    // Build filter_complex split for video streams
    // e.g. [0:v]split=3[v1][v2][v3]; [v1]scale=1280:720[v1out]; [v2]scale=854:480[v2out]; [v3]scale=640:360[v3out]
    const splitLabels: string[] = [];
    const filterChains: string[] = [];

    for (let i = 0; i < numProfiles; i++) {
      splitLabels.push(`[v${i}]`);
    }

    filterChains.push(`[0:v]split=${numProfiles}${splitLabels.join("")}`);

    for (let i = 0; i < numProfiles; i++) {
      const p = this.profiles[i];
      // Scale ensuring even dimensions and aspect ratio preservation
      filterChains.push(
        `[v${i}]scale=w=${p.width}:h=${p.height}:force_original_aspect_ratio=decrease,pad=${p.width}:${p.height}:(ow-iw)/2:(oh-ih)/2[v${i}out]`
      );
    }

    args.push("-filter_complex", filterChains.join("; "));

    // Map each scaled video variant and audio track to its respective HLS output
    for (let i = 0; i < numProfiles; i++) {
      const p = this.profiles[i];
      const variantDir = path.join(this.outputDir, p.name);
      const segmentPattern = path.join(variantDir, "segment_%03d.ts");
      const variantPlaylist = path.join(variantDir, "index.m3u8");

      const gopSize = Math.max(30, Math.round(p.fps * this.segmentDuration));

      args.push(
        "-map", `[v${i}out]`,
        "-map", "0:a:0?",
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-tune", "zerolatency",
        "-b:v", p.videoBitrate,
        "-maxrate", p.maxrate,
        "-bufsize", p.bufsize,
        "-r", String(p.fps),
        "-g", String(gopSize),
        "-keyint_min", String(gopSize),
        "-sc_threshold", "0",
        "-c:a", "aac",
        "-b:a", p.audioBitrate,
        "-ac", "2",
        "-ar", "44100",
        "-f", "hls",
        "-hls_time", String(this.segmentDuration),
        "-hls_list_size", String(this.listSize),
        "-hls_flags", "delete_segments+append_list",
        "-hls_segment_filename", segmentPattern,
        variantPlaylist
      );
    }

    if (env.VOD_RECORDING_ENABLED) args.push(...this.buildVodOutputArgs());

    return args;
  }

  /**
   * Extra output that records the source as-is (stream copy) into an ever-growing EVENT playlist.
   * append_list lets a restarted FFmpeg continue the same recording (it marks a discontinuity);
   * omit_endlist leaves closing the playlist to whoever serves it once the stream has ended.
   */
  private buildVodOutputArgs(): string[] {
    const vodDir = path.join(this.outputDir, VOD_DIR_NAME);
    return [
      "-map", "0:v:0",
      "-map", "0:a:0?",
      "-c", "copy",
      "-f", "hls",
      "-hls_time", String(env.VOD_SEGMENT_SECONDS),
      "-hls_list_size", "0",
      "-hls_playlist_type", "event",
      "-hls_flags", "append_list+omit_endlist+independent_segments",
      "-hls_segment_filename", path.join(vodDir, "seg_%05d.ts"),
      path.join(vodDir, "index.m3u8"),
    ];
  }

  /**
   * Prepares filesystem directories and writes the HLS Master Playlist.
   */
  async prepareDirectoriesAndMasterPlaylist(): Promise<void> {
    await fs.mkdir(this.outputDir, { recursive: true });
    if (env.VOD_RECORDING_ENABLED) await fs.mkdir(path.join(this.outputDir, VOD_DIR_NAME), { recursive: true });

    const masterVariants: MasterPlaylistVariant[] = [];
    for (const p of this.profiles) {
      const variantDir = path.join(this.outputDir, p.name);
      await fs.mkdir(variantDir, { recursive: true });
      masterVariants.push({
        profile: p,
        relativeUri: `${p.name}/index.m3u8`,
      });
    }

    const masterContent = generateMasterPlaylist(masterVariants);
    await fs.writeFile(this.masterPlaylistPath, masterContent, "utf8");
  }

  /**
   * Spawns the FFmpeg transcoding process.
   */
  async start(): Promise<void> {
    if (this.childProcess && !this.childProcess.killed) {
      return;
    }

    this.isIntentionalStop = false;
    this.setStatus("STARTING");

    await this.prepareDirectoriesAndMasterPlaylist();

    const settings = getTranscoderSettings();
    const args = this.buildFfmpegArgs();

    console.log(
      `🎬 [Transcoder] Spawning FFmpeg for stream "${this.streamId}" (${this.profiles.map((p) => p.name).join(", ")}): ${settings.ffmpegPath}`
    );

    this.childProcess = spawn(settings.ffmpegPath, args, {
      stdio: ["ignore", "pipe", "pipe"],
    });

    this.pid = this.childProcess.pid;
    this.startTime = new Date();
    this.setStatus("RUNNING");

    // Capture stderr for live error tracking
    this.childProcess.stderr?.on("data", (chunk: Buffer) => {
      const text = chunk.toString("utf8").trim();
      if (text) {
        this.recentStderr.push(text);
        if (this.recentStderr.length > 50) {
          this.recentStderr.shift();
        }
      }
    });

    this.childProcess.on("error", (err: Error) => {
      console.error(`❌ [Transcoder] Failed to spawn FFmpeg for stream "${this.streamId}":`, err.message);
      this.events.onError?.(this, err);
      this.handleProcessExit(-1);
    });

    this.childProcess.on("close", (code: number | null) => {
      this.handleProcessExit(code);
    });

    // Monitor for initial segment generation to declare stream READY
    this.waitForInitialSegments();
  }

  /**
   * Periodically checks if the first variant segments are written so we can transition to READY.
   */
  private waitForInitialSegments(): void {
    if (this.readyCheckInterval) {
      clearInterval(this.readyCheckInterval);
    }

    let checks = 0;
    this.readyCheckInterval = setInterval(async () => {
      checks++;
      if (this.status !== "RUNNING") {
        if (this.readyCheckInterval) clearInterval(this.readyCheckInterval);
        return;
      }

      // Check if at least one variant has its index.m3u8 written
      const firstVariantPath = path.join(
        this.outputDir,
        this.profiles[0]?.name || "720p",
        "index.m3u8"
      );

      if (existsSync(firstVariantPath) && existsSync(this.masterPlaylistPath)) {
        if (this.readyCheckInterval) {
          clearInterval(this.readyCheckInterval);
          this.readyCheckInterval = null;
        }
        console.log(`✅ [Transcoder] Stream "${this.streamId}" is READY with HLS variants`);
        this.setStatus("READY");
        this.events.onReady?.(this);
      } else if (checks > 30) {
        // Stop checking after 30 seconds
        if (this.readyCheckInterval) {
          clearInterval(this.readyCheckInterval);
          this.readyCheckInterval = null;
        }
      }
    }, 1000);
  }

  /**
   * Handles child process termination, controlled restarts, and backoff.
   */
  private handleProcessExit(code: number | null): void {
    if (this.readyCheckInterval) {
      clearInterval(this.readyCheckInterval);
      this.readyCheckInterval = null;
    }

    this.pid = undefined;
    this.childProcess = null;

    if (this.isIntentionalStop) {
      this.setStatus("STOPPED");
      this.events.onExit?.(this, code);
      return;
    }

    console.warn(
      `⚠️ [Transcoder] FFmpeg exited with code ${code} for stream "${this.streamId}". Recent stderr:`,
      this.recentStderr.slice(-3).join("\n")
    );

    // Attempt backoff retry if under maxRetries
    if (this.retryCount < this.maxRetries) {
      this.retryCount++;
      const delayMs = Math.min(1000 * Math.pow(2, this.retryCount), 8000);
      console.log(
        `🔄 [Transcoder] Scheduling retry ${this.retryCount}/${this.maxRetries} in ${delayMs}ms for stream "${this.streamId}"`
      );

      this.setStatus("STARTING");
      this.retryTimeout = setTimeout(() => {
        if (!this.isIntentionalStop) {
          this.start().catch((err) => {
            console.error(`[Transcoder] Retry start failed for "${this.streamId}":`, err);
          });
        }
      }, delayMs);
    } else {
      console.error(
        `🚨 [Transcoder] Stream "${this.streamId}" failed after ${this.maxRetries} retries.`
      );
      this.setStatus("FAILED");
      this.events.onExit?.(this, code);
    }
  }

  /**
   * Stops the FFmpeg process gracefully, avoiding zombie processes.
   */
  async stop(): Promise<void> {
    this.isIntentionalStop = true;
    if (this.retryTimeout) {
      clearTimeout(this.retryTimeout);
      this.retryTimeout = null;
    }
    if (this.readyCheckInterval) {
      clearInterval(this.readyCheckInterval);
      this.readyCheckInterval = null;
    }

    if (!this.childProcess || this.childProcess.killed) {
      this.setStatus("STOPPED");
      return;
    }

    this.setStatus("STOPPING");
    const proc = this.childProcess;

    return new Promise<void>((resolve) => {
      let resolved = false;
      const done = () => {
        if (!resolved) {
          resolved = true;
          this.setStatus("STOPPED");
          resolve();
        }
      };

      proc.once("close", done);

      // Send SIGINT first to let FFmpeg finalize HLS trailers
      try {
        proc.kill("SIGINT");
      } catch {
        // process may have already exited
      }

      // If still not closed after 3s, send SIGTERM then SIGKILL
      setTimeout(() => {
        if (!resolved && proc && !proc.killed) {
          try {
            proc.kill("SIGTERM");
          } catch {}
          setTimeout(() => {
            if (!resolved && proc && !proc.killed) {
              try {
                proc.kill("SIGKILL");
              } catch {}
            }
            done();
          }, 1500);
        } else {
          done();
        }
      }, 3000);
    });
  }

  /**
   * Cleans up all generated HLS segments and playlists for this stream.
   */
  async cleanup(): Promise<void> {
    await this.stop();
    await storageDriver.cleanupStream(this.streamId);
  }
}
