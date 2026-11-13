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

/** Parses `-progress` key=value lines we care about. */
export function parseProgressLine(line: string): { bitrateKbps?: number; bytes?: number } | null {
  const eq = line.indexOf("=");
  if (eq <= 0) return null;
  const key = line.slice(0, eq).trim();
  const value = line.slice(eq + 1).trim();
  if (key === "bitrate") {
    const kbps = Number.parseFloat(value); // "2512.3kbits/s" or "N/A"
    return Number.isFinite(kbps) ? { bitrateKbps: Math.round(kbps) } : null;
  }
  if (key === "total_size") {
    const bytes = Number.parseInt(value, 10);
    return Number.isFinite(bytes) ? { bytes } : null;
  }
  return null;
}

function toDestinationState(state: ManagedProcessState, sawProgress: boolean): DestinationState {
  switch (state) {
    case "STARTING":
      return "CONNECTING";
    case "RUNNING":
      return sawProgress ? "LIVE" : "CONNECTING";
    case "RETRYING":
      return "RECONNECTING";
    case "FAILED":
      return "FAILED";
    case "STOPPED":
      return "STOPPED";
  }
}

class ForwarderJob {
  readonly process: ManagedProcess;
  status: DestinationStatusPayload;
  private sawProgress = false;
  private lastBroadcast = 0;

  constructor(
    readonly streamId: string,
    readonly creatorUserId: string,
    readonly target: ForwardTarget,
    inputUrl: string,
    private readonly onChange: (job: ForwarderJob, persist: boolean) => void
  ) {
    this.status = {
      destinationId: target.destinationId,
      platform: target.platform,
      state: "CONNECTING",
      attempts: 0,
      since: new Date().toISOString(),
    };
    this.process = new ManagedProcess({
      label: `Forwarder ${target.platform} ${streamId}`,
      command: getTranscoderSettings().ffmpegPath,
      args: buildForwarderArgs(inputUrl, target.outputUrl),
      maxAttempts: 6,
      baseBackoffMs: 2000,
      maxBackoffMs: 30000,
      healthyAfterMs: 60000,
      redact: target.secrets,
      onStdoutLine: (line) => this.onProgress(line),
      onStateChange: (state, detail) => this.onState(state, detail),
    });
  }

  private onProgress(line: string) {
    const parsed = parseProgressLine(line);
    if (!parsed) return;
    if (parsed.bitrateKbps !== undefined) this.status.bitrateKbps = parsed.bitrateKbps;
    if (parsed.bytes !== undefined) {
      if (!this.sawProgress && parsed.bytes > 0) {
        // First bytes accepted by the remote server: the destination is actually live.
        this.sawProgress = true;
        this.status.state = "LIVE";
        this.status.error = null;
        this.status.since = new Date().toISOString();
        this.onChange(this, true);
        return;
      }
      this.status.bytesSent = parsed.bytes;
    }
    // Metrics at most every 2s.
    if (Date.now() - this.lastBroadcast > 2000) {
      this.lastBroadcast = Date.now();
      this.onChange(this, false);
    }
  }

  private onState(state: ManagedProcessState, detail?: string) {
    if (state === "RETRYING" || state === "STARTING") this.sawProgress = false;
    const next = toDestinationState(state, this.sawProgress);
    const changed = next !== this.status.state;
    this.status.state = next;
    this.status.attempts = this.process.attempts;
    if (detail) this.status.error = detail;
    if (changed) this.status.since = new Date().toISOString();
    if (next !== "LIVE") this.status.bitrateKbps = null;
    this.onChange(this, changed);
  }
}

export class ForwarderService {
  private readonly jobs = new Map<string, ForwarderJob>(); // by destinationId

  /** Idempotent per destination: an existing job for the same stream is kept. */
  async start(streamId: string, creatorUserId: string, inputUrl: string, target: ForwardTarget): Promise<void> {
    const existing = this.jobs.get(target.destinationId);
    if (existing && existing.streamId === streamId && existing.process.state !== "FAILED") return;
    if (existing) await this.stop(target.destinationId);

    if (this.jobs.size >= env.MAX_FORWARDERS) {
      await this.report(creatorUserId, {
        destinationId: target.destinationId,
        platform: target.platform,
        state: "FAILED",
        error: "Multistream capacity reached on this server. Try again shortly.",
      }, true);
      return;
    }

    const job = new ForwarderJob(streamId, creatorUserId, target, inputUrl, (j, persist) =>
      void this.report(j.creatorUserId, { ...j.status }, persist)
    );
    this.jobs.set(target.destinationId, job);
    job.process.start();
  }

  async stop(destinationId: string): Promise<void> {
    const job = this.jobs.get(destinationId);
    if (!job) return;
    this.jobs.delete(destinationId);
    await job.process.stop();
  }

  async stopForStream(streamId: string): Promise<void> {
    const ids = Array.from(this.jobs.values()).filter((j) => j.streamId === streamId).map((j) => j.target.destinationId);
    await Promise.all(ids.map((id) => this.stop(id)));
  }

  async stopAll(): Promise<void> {
    await Promise.all(Array.from(this.jobs.keys()).map((id) => this.stop(id)));
  }

  /** Live runtime status, if a forwarder exists for this destination on this node. */
  runtimeStatus(destinationId: string): DestinationStatusPayload | null {
    const job = this.jobs.get(destinationId);
    return job ? { ...job.status } : null;
  }

  activeCount(): number {
    return this.jobs.size;
  }

  private async report(creatorUserId: string, status: DestinationStatusPayload, persist: boolean) {
    await redisBus.publish({
      roomId: studioRoomId(creatorUserId),
      event: { type: "studio.destination_status", payload: status },
    });
    if (!persist) return;
    try {
      await prisma.streamDestination.update({
        where: { id: status.destinationId },
        data: {
          lastState: status.state,
          lastError: status.state === "LIVE" ? null : status.error ?? undefined,
          ...(status.state === "LIVE" ? { lastLiveAt: new Date() } : {}),
        },
      });
    } catch {
      // Destination deleted mid-stream; the job is being stopped anyway.
    }
  }
}

export const forwarderService = new ForwarderService();
