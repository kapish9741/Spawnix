import crypto from "node:crypto";
import { prisma } from "@repo/db";
import { channelRoomId } from "@repo/common";
import { env } from "../../config/env";
import { redisBus } from "../../lib/redis";
import { listMediaMtxPaths, streamKeyFromPath } from "./mediamtx.client";
import { hashStreamKey } from "./stream.crypto";
import { streamLifecycle } from "./stream.lifecycle";
import { studioRuntime } from "../studio/studio.runtime";

const LEADER_KEY = "spawnix:ingest-monitor:leader";

/**
 * Reconciles what MediaMTX is actually receiving with each channel's live state.
 *
 * Polling (rather than MediaMTX runOnReady hooks) means a missed event or an API
 * restart self-heals on the next tick. Only one API node runs reconciliation at a
 * time, elected via a Redis lock; if Redis is unavailable we run locally (dev).
 */
export class IngestMonitor {
  private readonly nodeId = crypto.randomUUID();
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private isLeader = false;
  /** creatorProfileId -> first time its signal was seen missing while live. */
  private readonly missingSince = new Map<string, number>();

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => void this.tick(), env.INGEST_POLL_INTERVAL_MS);
    void this.tick();
    console.log(`📡 [IngestMonitor] Watching MediaMTX at ${env.MEDIAMTX_API_URL} every ${env.INGEST_POLL_INTERVAL_MS}ms`);
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await studioRuntime.stopAll();
  }

  private async holdLeadership(): Promise<boolean> {
    const ttl = env.INGEST_POLL_INTERVAL_MS * 3;
    try {
      this.isLeader = this.isLeader
        ? await redisBus.renewIfOwner(LEADER_KEY, this.nodeId, ttl)
        : await redisBus.setIfAbsent(LEADER_KEY, this.nodeId, ttl);
    } catch {
      // Redis down: single-node fallback so local dev still works.
      this.isLeader = true;
    }
    if (!this.isLeader) {
      this.missingSince.clear();
      // Another node owns media jobs now; release ours so nothing runs twice.
      await studioRuntime.stopAll();
    }
    return this.isLeader;
  }

  private async tick(): Promise<void> {
    if (this.running) return; // never overlap ticks
    this.running = true;
    try {
      if (!(await this.holdLeadership())) return;
      await this.reconcile();
    } catch (err) {
      console.warn("[IngestMonitor] Tick failed:", err instanceof Error ? err.message : err);
    } finally {
      this.running = false;
    }
  }

  private async reconcile(): Promise<void> {
    let paths;
    try {
      paths = await listMediaMtxPaths();
    } catch (err) {
      // Media layer unreachable: we can't tell who is live, so change nothing.
      console.warn("[IngestMonitor] MediaMTX unreachable, skipping reconcile:", err instanceof Error ? err.message : err);
      return;
    }

    const readyHashes = paths
      .filter((p) => p.ready)
      .map((p) => streamKeyFromPath(p.name))
      .filter((k): k is string => k !== null)
      .map(hashStreamKey);

    const publishingKeys = readyHashes.length
      ? await prisma.streamKey.findMany({
          where: { keyHash: { in: readyHashes }, isRevoked: false },
          select: { creatorProfileId: true },
        })
      : [];
    const publishing = new Set(publishingKeys.map((k) => k.creatorProfileId));

    const liveCreators = await prisma.creatorProfile.findMany({
      where: { isLive: true },
      select: { id: true, userId: true },
    });
    const live = new Set(liveCreators.map((c) => c.id));

    // Signal present but channel offline -> go live.
    for (const creatorProfileId of publishing) {
      this.missingSince.delete(creatorProfileId);
      if (live.has(creatorProfileId)) continue;
      if (await streamLifecycle.isPublishingBlocked(creatorProfileId)) continue;
      await streamLifecycle.startLive(creatorProfileId).catch((err) => {
        console.warn(`[IngestMonitor] startLive failed for ${creatorProfileId}:`, err);
      });
    }

    // Channel live but signal gone past the grace period -> end.
    const now = Date.now();
    for (const creatorProfileId of live) {
      if (publishing.has(creatorProfileId)) continue;
      const since = this.missingSince.get(creatorProfileId);
      if (since === undefined) {
        this.missingSince.set(creatorProfileId, now);
        continue;
      }
      if (now - since < env.INGEST_DISCONNECT_GRACE_MS) continue;
      this.missingSince.delete(creatorProfileId);
      await streamLifecycle.endLive(creatorProfileId, "INGEST_DISCONNECTED").catch((err) => {
        console.warn(`[IngestMonitor] endLive failed for ${creatorProfileId}:`, err);
      });
    }

    await this.samplePeakViewers(liveCreators.filter((c) => publishing.has(c.id)));
    await this.reconcileStudioJobs(publishing);
  }

  /** Studio media jobs run only while the channel is live AND OBS is actually publishing. */
  private async reconcileStudioJobs(publishing: Set<string>): Promise<void> {
    const streams = publishing.size
      ? await prisma.stream.findMany({
          where: { status: "LIVE", creatorProfileId: { in: Array.from(publishing) }, creatorProfile: { isLive: true } },
          select: { id: true, creatorProfileId: true, creatorProfile: { select: { userId: true } } },
        })
      : [];
    await studioRuntime.reconcile(
      streams.map((s) => ({ streamId: s.id, creatorProfileId: s.creatorProfileId, creatorUserId: s.creatorProfile.userId }))
    );
  }

  private async samplePeakViewers(creators: Array<{ id: string; userId: string }>): Promise<void> {
    for (const c of creators) {
      const viewers = await redisBus.countPresence(channelRoomId(c.userId));
      if (viewers <= 0) continue;
      await prisma.stream.updateMany({
        where: { creatorProfileId: c.id, status: "LIVE", peakViewers: { lt: viewers } },
        data: { peakViewers: viewers },
      });
    }
  }
}

export const ingestMonitor = new IngestMonitor();
