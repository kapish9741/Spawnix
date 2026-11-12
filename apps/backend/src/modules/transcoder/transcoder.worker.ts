import { transcoderService } from "./transcoder.service";
import { getTranscoderSettings } from "./transcoder.config";
import { prisma } from "@repo/db";
import { decryptStreamKey } from "../stream/stream.crypto";
import { env } from "../../config/env";

/**
 * Standalone Transcoding Worker Entrypoint.
 * Allows live transcoding to run independently from the main API cluster.
 */
async function main() {
  const settings = getTranscoderSettings();
  console.log("==================================================");
  console.log("🚀 SpawniX Live Transcoding Engine & Worker");
  console.log("==================================================");
  console.log(`• FFmpeg Path:        ${settings.ffmpegPath}`);
  console.log(`• FFprobe Path:       ${settings.ffprobePath}`);
  console.log(`• RTMP Ingest URL:    ${settings.rtmpBaseUrl}`);
  console.log(`• HLS Output Dir:     ${settings.streamsDir}`);
  console.log(`• Segment Duration:   ${settings.segmentDuration}s`);
  console.log(`• Playlist Size:      ${settings.listSize} segments`);
  console.log("==================================================");

  // Scan for any currently LIVE streams and ensure their transcoding jobs are running
  try {
    const liveStreams = await prisma.stream.findMany({
      where: { status: "LIVE" },
      include: {
        creatorProfile: {
          include: {
            streamKeys: {
              where: { isRevoked: false },
              orderBy: { createdAt: "desc" },
              take: 1,
            },
          },
        },
      },
    });

    console.log(`🔍 [Transcoder Worker] Discovered ${liveStreams.length} currently live stream(s).`);

    for (const s of liveStreams) {
      const activeKey = s.creatorProfile.streamKeys?.[0];
      if (activeKey) {
        try {
          const rawKey = decryptStreamKey(activeKey.encryptedKey, env.JWT_SECRET);
          console.log(`▶️ [Transcoder Worker] Launching ABR transcoding for stream "${s.id}"...`);
          await transcoderService.startTranscoding(s.id, rawKey);
        } catch (err) {
          console.error(`Failed to launch transcoding for stream ${s.id}:`, err);
        }
      }
    }
  } catch (err) {
    console.warn("[Transcoder Worker] DB check warning:", err);
  }

  // Periodic heartbeat / watchdog loop
  setInterval(() => {
    const jobs = transcoderService.getAllJobs();
    if (jobs.length > 0) {
      console.log(
        `💓 [Transcoder Worker] Active jobs: ${jobs.length} | Streams: ${jobs.map((j) => `${j.streamId} (${j.status}, pid=${j.pid || "none"})`).join(", ")}`
      );
    }
  }, 15000);

  console.log("📡 [Transcoder Worker] Listening for live streams...");
}

if (require.main === module || process.argv[1]?.includes("transcoder.worker")) {
  main().catch((err) => {
    console.error("Fatal error in Transcoder Worker:", err);
    process.exit(1);
  });
}

export { main as runTranscoderWorker };
