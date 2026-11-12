import {
  studioRoomId,
  type StudioAudioLevelsPayload,
  type StudioAudioMonitorStatusPayload,
} from "@repo/common";
import { env } from "../../config/env";
import { redisBus } from "../../lib/redis";
import { ManagedProcess } from "../../lib/managed-process";
import { getTranscoderSettings } from "../transcoder/transcoder.config";
import { saveStudioStatus } from "./studio-status.store";

/**
 * Measures the *mixed* program audio of a live ingest.
 *
 * An RTMP stream carries one already-mixed audio track, so this can only ever report
 * "Stream Output" levels. Per-source levels (mic, game, desktop) come from the OBS
 * bridge in the creator's browser, never from here.
 *
 * Runs an audio-only FFmpeg reader (no video decode) next to the transcoder rather
 * than inside it, so a meter failure can never take down HLS output.
 */

const WINDOW_SAMPLES = 4800; // 100 ms at 48 kHz
const PUBLISH_INTERVAL_MS = 200;

export function buildAudioMeterArgs(inputUrl: string): string[] {
  return [
    "-nostdin",
    "-hide_banner",
    "-loglevel", "error",
    "-fflags", "+nobuffer",
    "-i", inputUrl,
    "-vn", "-sn", "-dn",
    "-map", "0:a:0",
    "-af",
    [
      "aresample=48000",
      `asetnsamples=n=${WINDOW_SAMPLES}:p=0`,
      "astats=metadata=1:reset=1:measure_perchannel=none:measure_overall=Peak_level+RMS_level",
      // direct=1: without it AVIO buffers ~32 KB and a live ingest's levels never arrive promptly.
      "ametadata=mode=print:file=/dev/stdout:direct=1",
    ].join(","),
    "-f", "null", "-",
  ];
}

/** Parses one astats metadata line. Returns dBFS, null for digital silence, undefined if not a level line. */
export function parseLevelLine(line: string): { key: "peak" | "rms"; db: number | null } | undefined {
  const match = /^lavfi\.astats\.Overall\.(Peak_level|RMS_level)=(.+)$/.exec(line.trim());
  if (!match) return undefined;
  const raw = match[2];
  const db = raw === "-inf" ? null : Number.parseFloat(raw);
  if (db !== null && !Number.isFinite(db)) return undefined;
  return { key: match[1] === "Peak_level" ? "peak" : "rms", db };
}

class AudioMeterJob {
  private readonly process: ManagedProcess;
  private windowPeak: number | null = null;
  private lastRms: number | null = null;
  private haveSample = false;
  private publishTimer: NodeJS.Timeout | null = null;
  private noAudioTrack = false;

  constructor(
    readonly streamId: string,
    private readonly creatorUserId: string,
    rtmpUrl: string,
    streamKey: string
  ) {
    this.process = new ManagedProcess({
      label: `AudioMeter ${streamId}`,
      command: getTranscoderSettings().ffmpegPath,
      args: buildAudioMeterArgs(rtmpUrl),
      maxAttempts: 6,
      baseBackoffMs: 1000,
      maxBackoffMs: 15000,
      healthyAfterMs: 30000,
      redact: [streamKey, rtmpUrl],
      onStdoutLine: (line) => this.onLine(line),
      onStateChange: (state, detail) => this.onState(state, detail),
    });
  }

  start() {
    this.process.start();
    this.publishTimer = setInterval(() => void this.flush(), PUBLISH_INTERVAL_MS);
  }

  async stop() {
    if (this.publishTimer) clearInterval(this.publishTimer);
    this.publishTimer = null;
    await this.process.stop();
  }

  private onLine(line: string) {
    const level = parseLevelLine(line);
    if (!level) return;
    this.haveSample = true;
    if (level.key === "rms") {
      this.lastRms = level.db;
    } else if (level.db !== null && (this.windowPeak === null || level.db > this.windowPeak)) {
      this.windowPeak = level.db;
    }
  }

  private async flush() {
    if (!this.haveSample) return;
    const payload: StudioAudioLevelsPayload = {
      streamId: this.streamId,
      source: "stream_output",
      rmsDb: this.lastRms,
      peakDb: this.windowPeak,
      measuredAt: Date.now(),
    };
    this.haveSample = false;
    this.windowPeak = null;
    await redisBus.publish({
      roomId: studioRoomId(this.creatorUserId),
      event: { type: "studio.audio_levels", payload },
    });
  }

  private onState(state: string, detail?: string) {
    // "matches no streams": the ingest has video only. Retrying won't help.
    const stderr = this.process.recentStderr().join("\n");
    if (state !== "RUNNING" && /matches no streams|does not contain any stream/i.test(stderr)) {
      this.noAudioTrack = true;
      void this.process.stop();
      void this.publishStatus("NO_AUDIO_TRACK", "The incoming stream has no audio track.");
      return;
    }
    if (this.noAudioTrack) return;

    const map: Record<string, StudioAudioMonitorStatusPayload["state"]> = {
      STARTING: "STARTING",
      RETRYING: "STARTING",
      RUNNING: "MONITORING",
      STOPPED: "STOPPED",
      FAILED: "FAILED",
    };
    void this.publishStatus(map[state] ?? "STARTING", state === "FAILED" ? detail : undefined);
  }

  async publishStatus(state: StudioAudioMonitorStatusPayload["state"], message?: string) {
    const payload: StudioAudioMonitorStatusPayload = { streamId: this.streamId, state, message };
    await saveStudioStatus(this.creatorUserId, "audio", payload);
    await redisBus.publish({
      roomId: studioRoomId(this.creatorUserId),
      event: { type: "studio.audio_monitor_status", payload },
    });
  }
}

export class AudioMeterService {
  private readonly jobs = new Map<string, AudioMeterJob>();

  /** Idempotent: a second call for the same stream is a no-op. */
  start(streamId: string, creatorUserId: string, streamKey: string): void {
    if (this.jobs.has(streamId)) return;
    if (this.jobs.size >= env.MAX_AUDIO_METERS) {
      console.warn(`[AudioMeter] limit of ${env.MAX_AUDIO_METERS} reached; not metering ${streamId}`);
      return;
    }
    const rtmpUrl = `${getTranscoderSettings().rtmpBaseUrl}/${streamKey}`;
    const job = new AudioMeterJob(streamId, creatorUserId, rtmpUrl, streamKey);
    this.jobs.set(streamId, job);
    job.start();
  }

  async stop(streamId: string): Promise<void> {
    const job = this.jobs.get(streamId);
    if (!job) return;
    this.jobs.delete(streamId);
    await job.stop();
  }

  async stopAll(): Promise<void> {
    await Promise.all(Array.from(this.jobs.keys()).map((id) => this.stop(id)));
  }

  isMetering(streamId: string): boolean {
    return this.jobs.has(streamId);
  }
}

export const audioMeterService = new AudioMeterService();
