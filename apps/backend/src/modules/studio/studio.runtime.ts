import { prisma } from "@repo/db";
import { env } from "../../config/env";
import { redisBus } from "../../lib/redis";
import { decryptStreamKey } from "../stream/stream.crypto";
import { getTranscoderSettings } from "../transcoder/transcoder.config";
import { audioMeterService } from "./audio-meter.service";
import { forwarderService } from "./forwarder.service";
import { buildForwardTarget } from "./destinations.service";
import { externalChatHub } from "./chat/external-chat.hub";

export interface LiveStreamContext {
  streamId: string;
  creatorProfileId: string;
  creatorUserId: string;
}

export function retryRequestKey(destinationId: string): string {
  return `spawnix:studio:retry:${destinationId}`;
}

/**
 * Per-live-stream studio media jobs: audio meter, multistream forwarders, external chat.
 *
 * Driven by the ingest-monitor leader on every tick (desired-state reconciliation), so
 * jobs run on exactly one API node, survive restarts, and pick up destination changes
 * made through any node. Every operation is idempotent.
 */
export class StudioRuntime {
  /** streamId -> destination ids currently forwarded */
  private readonly forwarded = new Map<string, Set<string>>();
  private readonly activeStreams = new Set<string>();

  async reconcile(live: LiveStreamContext[]): Promise<void> {
    const liveIds = new Set(live.map((l) => l.streamId));

    // Tear down anything whose stream is no longer live.
    for (const streamId of Array.from(this.activeStreams)) {
      if (!liveIds.has(streamId)) await this.stopStream(streamId);
    }
    if (live.length === 0) return;

    const profiles = await prisma.creatorProfile.findMany({
      where: { id: { in: live.map((l) => l.creatorProfileId) } },
      select: {
        id: true,
        streamKeys: { where: { isRevoked: false }, orderBy: { createdAt: "desc" }, take: 1 },
        destinations: true,
      },
    });

    for (const ctx of live) {
      const profile = profiles.find((p) => p.id === ctx.creatorProfileId);
      const key = profile?.streamKeys[0];
      if (!profile || !key) continue;

      let streamKey: string;
      try {
        streamKey = decryptStreamKey(key.encryptedKey, env.JWT_SECRET);
      } catch {
        continue;
      }
      const inputUrl = `${getTranscoderSettings().rtmpBaseUrl}/${streamKey}`;

      this.activeStreams.add(ctx.streamId);
      audioMeterService.start(ctx.streamId, ctx.creatorUserId, streamKey);

      const wanted = profile.destinations.filter((d) => d.enabled);
      const current = this.forwarded.get(ctx.streamId) ?? new Set<string>();

      for (const destId of Array.from(current)) {
        if (!wanted.some((d) => d.id === destId)) {
          await forwarderService.stop(destId);
          current.delete(destId);
        }
      }

      for (const dest of wanted) {
        const retryRequested = (await redisBus.get(retryRequestKey(dest.id))) !== null;
        if (retryRequested) {
          await redisBus.del(retryRequestKey(dest.id));
          await forwarderService.stop(dest.id);
          current.delete(dest.id);
        }
        // Only start when absent: a FAILED job stays failed (bounded retries) until a retry request.
        if (current.has(dest.id)) continue;
        try {
          await forwarderService.start(ctx.streamId, ctx.creatorUserId, inputUrl, buildForwardTarget(dest));
          current.add(dest.id);
        } catch (err) {
          console.warn(`[StudioRuntime] could not start ${dest.platform} forwarder:`, err instanceof Error ? err.message : err);
        }
      }
      this.forwarded.set(ctx.streamId, current);

      externalChatHub.sync(
        ctx.streamId,
        ctx.creatorUserId,
        wanted.filter((d) => d.chatChannel).map((d) => ({ platform: d.platform, channel: d.chatChannel! }))
      );
    }
  }

  async stopStream(streamId: string): Promise<void> {
    this.activeStreams.delete(streamId);
    this.forwarded.delete(streamId);
    await Promise.allSettled([
      audioMeterService.stop(streamId),
      forwarderService.stopForStream(streamId),
      externalChatHub.stopStream(streamId),
    ]);
  }

  /** Called when this node loses ingest-monitor leadership or shuts down. */
  async stopAll(): Promise<void> {
    await Promise.allSettled(Array.from(this.activeStreams).map((id) => this.stopStream(id)));
  }
}

export const studioRuntime = new StudioRuntime();
