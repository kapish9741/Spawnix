import { prisma } from "@repo/db";
import {
  determineEligibleProfiles,
  StreamQualityProfile,
  TranscodingStatus,
  TranscodingEventPayload,
} from "@repo/common";
import { getTranscoderSettings } from "./transcoder.config";
import { probeSourceStream } from "./transcoder.probe";
import { TranscodingJob } from "./transcoder.process";
import { redisBus } from "../../lib/redis";
import { channelRoomForStream } from "../../lib/rooms";

export class TranscoderService {
  private activeJobs = new Map<string, TranscodingJob>();
  private isShuttingDown = false;

  constructor() {
    this.registerProcessTerminationHandlers();
  }

  /** Terminates every FFmpeg job. Safe to call more than once. */
  async stopAll(): Promise<void> {
    if (this.isShuttingDown) return;
    this.isShuttingDown = true;
    console.log(`🧹 [Transcoder] Server shutting down, terminating ${this.activeJobs.size} active transcoding jobs...`);
    const stopPromises = Array.from(this.activeJobs.values()).map((job) =>
      job.stop().catch((err) => console.warn(`Error stopping job ${job.streamId}:`, err))
    );
    await Promise.all(stopPromises);
  }

  private registerProcessTerminationHandlers(): void {
    // The standalone worker has no other shutdown path; the API awaits stopAll() itself.
    process.once("SIGTERM", () => void this.stopAll());
    process.once("SIGINT", () => void this.stopAll());
  }

  /**
   * Publishes real-time transcoding events to connected WebSocket clients via Redis.
   */
  private async broadcastEvent(
    eventType: string,
    payload: TranscodingEventPayload
  ): Promise<void> {
    const event = {
      type: eventType,
      payload,
    };
    try {
      const roomId = await channelRoomForStream(payload.streamId);
      if (roomId) await redisBus.publish({ roomId, event });
    } catch (err) {
      console.warn(`[Transcoder] Failed to broadcast ${eventType}:`, err);
    }
  }

  /**
   * Starts a production live transcoding job for an incoming stream.
   * Transcoding happens ONCE per live stream (not per viewer).
   */
  async startTranscoding(
    streamId: string,
    streamKey: string,
    options?: {
      sourceWidth?: number;
      sourceHeight?: number;
      sourceFps?: number;
    }
  ): Promise<{
    job: TranscodingJob;
    availableQualities: string[];
    masterPlaylistUrl: string;
  }> {
    // Check if an existing job is already running or ready
    const existing = this.activeJobs.get(streamId);
    if (existing && (existing.status === "RUNNING" || existing.status === "READY")) {
      const qualities = existing.profiles.map((p) => p.name);
      return {
        job: existing,
        availableQualities: qualities,
        masterPlaylistUrl: `${getTranscoderSettings().publicBaseUrl}/${encodeURIComponent(streamId)}/master.m3u8`,
      };
    }

    const settings = getTranscoderSettings();
    const rtmpUrl = `${settings.rtmpBaseUrl}/${streamKey}`;
    const masterPlaylistUrl = `${settings.publicBaseUrl}/${encodeURIComponent(streamId)}/master.m3u8`;

    // 1. Probe incoming stream to discover true resolution & fps (No Upscaling Rule)
    let sourceWidth = options?.sourceWidth;
    let sourceHeight = options?.sourceHeight;
    let sourceFps = options?.sourceFps || 60;
    let videoCodec = "h264";
    let audioCodec = "aac";
    let bitrate: number | undefined;

    if (!sourceWidth || !sourceHeight) {
      console.log(`🔍 [Transcoder] Probing incoming RTMP stream for "${streamId}"...`);
      const probed = await probeSourceStream(rtmpUrl, 3500);
      sourceWidth = probed.width;
      sourceHeight = probed.height;
      sourceFps = probed.fps;
      videoCodec = probed.videoCodec;
      audioCodec = probed.audioCodec || "aac";
      bitrate = probed.bitrate;
    }

    // 2. Select eligible quality profiles (strictly enforces no-upscaling)
    const eligibleProfiles = determineEligibleProfiles(sourceWidth, sourceHeight, sourceFps);
    const availableQualities = eligibleProfiles.map((p) => p.name);

    console.log(
      `📊 [Transcoder] Stream "${streamId}" source: ${sourceWidth}x${sourceHeight} @ ${sourceFps}fps (${videoCodec}/${audioCodec}). Eligible profiles: [${availableQualities.join(", ")}]`
    );

    // 3. Create TranscodingJob
    const job = new TranscodingJob({
      streamId,
      rtmpUrl,
      profiles: eligibleProfiles,
      events: {
        onStatusChange: (j, newStatus) => {
          this.handleJobStatusChange(j, newStatus, availableQualities, masterPlaylistUrl);
        },
        onReady: (j) => {
          this.handleJobReady(j, availableQualities, masterPlaylistUrl);
        },
        onExit: (j, code) => {
          this.handleJobExit(j, code);
        },
      },
    });

    this.activeJobs.set(streamId, job);

    // 4. Update Database record with transcoding metadata
    try {
      await prisma.stream.update({
        where: { id: streamId },
        data: {
          transcodingStatus: "STARTING",
          availableQualities,
          sourceWidth,
          sourceHeight,
          sourceFps,
          sourceVideoCodec: videoCodec,
          sourceAudioCodec: audioCodec,
          sourceBitrate: bitrate,
          masterPlaylistUrl,
        },
      });
    } catch (dbErr) {
      console.warn(`[Transcoder] DB update notice for stream ${streamId}:`, dbErr);
    }

    // Broadcast TRANSCODING_STARTED event
    await this.broadcastEvent("TRANSCODING_STARTED", {
      streamId,
      status: "STARTING",
      availableQualities,
      masterPlaylistUrl,
      sourceWidth,
      sourceHeight,
      sourceFps,
      timestamp: Date.now(),
    });

    // 5. Start FFmpeg process asynchronously
    job.start().catch((err) => {
      console.error(`[Transcoder] Failed to start transcoding for ${streamId}:`, err);
    });

    return {
      job,
      availableQualities,
      masterPlaylistUrl,
    };
  }

  private async handleJobStatusChange(
    job: TranscodingJob,
    status: TranscodingStatus,
    qualities: string[],
    masterPlaylistUrl: string
  ): Promise<void> {
    try {
      await prisma.stream.update({
        where: { id: job.streamId },
        data: { transcodingStatus: status },
      });
    } catch {}

    if (status === "FAILED") {
      await this.broadcastEvent("TRANSCODING_FAILED", {
        streamId: job.streamId,
        status: "FAILED",
        availableQualities: qualities,
        timestamp: Date.now(),
      });
    }
  }

  private async handleJobReady(
    job: TranscodingJob,
    qualities: string[],
    masterPlaylistUrl: string
  ): Promise<void> {
    try {
      await prisma.stream.update({
        where: { id: job.streamId },
        data: {
          transcodingStatus: "READY",
          masterPlaylistUrl,
          availableQualities: qualities,
        },
      });
    } catch {}

    await this.broadcastEvent("TRANSCODING_READY", {
      streamId: job.streamId,
      status: "READY",
      availableQualities: qualities,
      masterPlaylistUrl,
      timestamp: Date.now(),
    });

    await this.broadcastEvent("STREAM_QUALITY_UPDATED", {
      streamId: job.streamId,
      status: "READY",
      availableQualities: qualities,
      masterPlaylistUrl,
      timestamp: Date.now(),
    });
  }

  private async handleJobExit(job: TranscodingJob, _code: number | null): Promise<void> {
    if (job.status === "STOPPED" || job.status === "FAILED") {
      this.activeJobs.delete(job.streamId);
      try {
        await prisma.stream.update({
          where: { id: job.streamId },
          data: { transcodingStatus: job.status },
        });
      } catch {}

      await this.broadcastEvent("TRANSCODING_STOPPED", {
        streamId: job.streamId,
        status: job.status,
        availableQualities: job.profiles.map((p) => p.name),
        timestamp: Date.now(),
      });
    }
  }

  /**
   * Stops an active transcoding job and cleans up child processes.
   */
  async stopTranscoding(streamId: string): Promise<void> {
    const job = this.activeJobs.get(streamId);
    if (job) {
      await job.stop();
      this.activeJobs.delete(streamId);
    }

    try {
      await prisma.stream.update({
        where: { id: streamId },
        data: { transcodingStatus: "STOPPED" },
      });
    } catch {}

    await this.broadcastEvent("TRANSCODING_STOPPED", {
      streamId,
      status: "STOPPED",
      availableQualities: [],
      timestamp: Date.now(),
    });
  }

  /**
   * Retrieves active job status for a given streamId.
   */
  getJob(streamId: string): TranscodingJob | undefined {
    return this.activeJobs.get(streamId);
  }

  /**
   * Returns all active jobs for monitoring and status inspection.
   */
  getAllJobs(): Array<{
    streamId: string;
    pid?: number;
    status: TranscodingStatus;
    startTime?: Date;
    profiles: string[];
    retryCount: number;
  }> {
    return Array.from(this.activeJobs.values()).map((j) => ({
      streamId: j.streamId,
      pid: j.pid,
      status: j.status,
      startTime: j.startTime,
      profiles: j.profiles.map((p) => p.name),
      retryCount: j.retryCount,
    }));
  }
}

export const transcoderService = new TranscoderService();
