import { Router, Request, Response } from "express";
import path from "node:path";
import fs from "node:fs/promises";
import { storageDriver } from "./transcoder.config";
import { transcoderService } from "./transcoder.service";
import { prisma } from "@repo/db";
import { VOD_DIR_NAME, VOD_PLAYLIST } from "./transcoder.process";
import { withEndList } from "../vods/vod.playlist";

export const transcoderRouter = Router();

/**
 * HLS Playback Route: Serves master.m3u8, variant playlists, and video segments.
 * Fully compatible with Hls.js, native iOS/Safari, Android, and CDN caching proxies.
 */
export async function handleHlsFileRequest(req: Request, res: Response): Promise<void> {
  const { streamId } = req.params;
  // Wildcard subpath e.g. "master.m3u8" or "1080p/index.m3u8" or "720p/segment_001.ts"
  const subpath = req.params[0] || (req.params as any).file || "";

  if (!streamId || !/^[a-zA-Z0-9_-]+$/.test(streamId)) {
    res.status(400).json({ error: "Invalid stream ID" });
    return;
  }

  // Prevent directory traversal attacks
  let safeSubpath = path.normalize(subpath).replace(/^(\.\.[\/\\])+/, "");
  if (!safeSubpath || safeSubpath === ".") {
    safeSubpath = "master.m3u8";
  }

  try {
    const filePath = storageDriver.getFilePath(streamId, safeSubpath);

    // Standard CORS headers for video players
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Range");

    // Clips: whole MP4 files, streamed with Range support so the player can seek.
    if (safeSubpath.endsWith(".mp4")) {
      res.sendFile(filePath, { maxAge: "1d", immutable: true }, (err) => {
        if (err && !res.headersSent) res.status(404).json({ error: "Clip not found" });
      });
      return;
    }

    let content: Buffer | string = await fs.readFile(filePath);
    const isVodPath = safeSubpath.startsWith(`${VOD_DIR_NAME}/`);

    // The recording is an open EVENT playlist; once the stream has ended, close it so players
    // treat it as on-demand (seekable, no live-edge polling).
    if (safeSubpath === VOD_PLAYLIST) {
      const stream = await prisma.stream.findUnique({ where: { id: streamId }, select: { status: true } });
      if (stream?.status === "ENDED") content = withEndList(content.toString("utf8"));
    }

    if (safeSubpath.endsWith(".m3u8")) {
      // Manifests must NEVER be cached (live sliding window)
      res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.setHeader("Pragma", "no-cache");
      res.setHeader("Expires", "0");
    } else if (safeSubpath.endsWith(".ts")) {
      // Live segments are micro-cached to reduce I/O; recorded segments never change.
      res.setHeader("Content-Type", "video/MP2T");
      res.setHeader("Cache-Control", isVodPath ? "public, max-age=86400, immutable" : "public, max-age=5, immutable");
    } else if (safeSubpath.endsWith(".m4s")) {
      res.setHeader("Content-Type", "video/iso.segment");
      res.setHeader("Cache-Control", "public, max-age=5, immutable");
    }

    res.status(200).send(content);
  } catch (err: any) {
    if (err?.code === "ENOENT") {
      res.status(404).json({ error: "Stream manifest or segment not ready" });
    } else {
      res.status(500).json({ error: "Failed to read stream file" });
    }
  }
}

/**
 * Monitoring endpoint: Lists all active transcoding jobs.
 */
transcoderRouter.get("/jobs", (_req: Request, res: Response) => {
  const jobs = transcoderService.getAllJobs();
  res.json({ success: true, count: jobs.length, jobs });
});

/**
 * Metadata endpoint: Returns available qualities for a given streamId.
 */
transcoderRouter.get("/:streamId/qualities", async (req: Request, res: Response) => {
  const { streamId } = req.params;
  const stream = await prisma.stream.findUnique({
    where: { id: streamId },
    select: {
      id: true,
      transcodingStatus: true,
      availableQualities: true,
      sourceWidth: true,
      sourceHeight: true,
      sourceFps: true,
      masterPlaylistUrl: true,
    },
  });

  if (!stream) {
    res.status(404).json({ error: "Stream not found" });
    return;
  }

  res.json({
    success: true,
    data: {
      streamId: stream.id,
      status: stream.transcodingStatus,
      availableQualities: stream.availableQualities,
      masterPlaylistUrl: stream.masterPlaylistUrl,
      sourceWidth: stream.sourceWidth,
      sourceHeight: stream.sourceHeight,
      sourceFps: stream.sourceFps,
    },
  });
});
