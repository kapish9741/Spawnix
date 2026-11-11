import { spawn } from "node:child_process";
import { SourceStreamInfo } from "@repo/common";
import { getTranscoderSettings } from "./transcoder.config";

/**
 * Validates RTMP input URL to strictly avoid any command-line parameter injection.
 */
export function validateStreamUrl(url: string): string {
  if (!url || typeof url !== "string") {
    throw new Error("Stream URL is required");
  }
  const trimmed = url.trim();
  // Strictly allow only valid rtmp:// or http:// protocols
  if (!/^rtmp:\/\/[a-zA-Z0-9_.-]+(:\d+)?\/[a-zA-Z0-9_\/.-]+$/.test(trimmed)) {
    throw new Error(`Invalid stream URL format: ${trimmed}`);
  }
  return trimmed;
}

/**
 * Parses ffprobe rate string (e.g. "60/1", "30000/1001", "25/1") to numeric FPS.
 */
export function parseFps(rateStr?: string): number {
  if (!rateStr) return 30;
  if (rateStr.includes("/")) {
    const [num, den] = rateStr.split("/").map(Number);
    if (num && den && den !== 0) {
      const val = Math.round((num / den) * 100) / 100;
      return isNaN(val) || val <= 0 ? 30 : val;
    }
  }
  const parsed = parseFloat(rateStr);
  return isNaN(parsed) || parsed <= 0 ? 30 : parsed;
}

/**
 * Safely inspects the incoming RTMP stream using ffprobe.
 */
export async function probeSourceStream(
  streamUrl: string,
  timeoutMs = 4000
): Promise<SourceStreamInfo> {
  const safeUrl = validateStreamUrl(streamUrl);
  const settings = getTranscoderSettings();

  return new Promise<SourceStreamInfo>((resolve) => {
    // Fallback default if probe cannot detect in time
    const fallback: SourceStreamInfo = {
      width: 1920,
      height: 1080,
      fps: 60,
      videoCodec: "h264",
      audioCodec: "aac",
      bitrate: 4500000,
    };

    const args = [
      "-v", "quiet",
      "-print_format", "json",
      "-show_streams",
      "-show_format",
      "-analyzeduration", "2000000",
      "-probesize", "2000000",
      safeUrl,
    ];

    let stdoutData = "";
    let isSettled = false;

    let probeProcess: ReturnType<typeof spawn> | null = null;
    try {
      probeProcess = spawn(settings.ffprobePath, args, {
        stdio: ["ignore", "pipe", "ignore"],
      });
    } catch (err) {
      console.warn(`[FFprobe] Could not spawn ffprobe (${settings.ffprobePath}):`, err);
      return resolve(fallback);
    }

    const timer = setTimeout(() => {
      if (!isSettled) {
        isSettled = true;
        if (probeProcess && !probeProcess.killed) {
          try {
            probeProcess.kill("SIGKILL");
          } catch {
            // Process may have already exited
          }
        }
        resolve(fallback);
      }
    }, timeoutMs);

    probeProcess.stdout?.on("data", (chunk: Buffer) => {
      stdoutData += chunk.toString("utf8");
    });

    probeProcess.on("error", (err: Error) => {
      if (!isSettled) {
        isSettled = true;
        clearTimeout(timer);
        console.warn(`[FFprobe] Process error on ${safeUrl}:`, err.message);
        resolve(fallback);
      }
    });

    probeProcess.on("close", (code: number | null) => {
      if (!isSettled) {
        isSettled = true;
        clearTimeout(timer);

        if (code !== 0 || !stdoutData) {
          return resolve(fallback);
        }

        try {
          const parsed = JSON.parse(stdoutData);
          const videoStream = parsed.streams?.find(
            (s: any) => s.codec_type === "video"
          );
          const audioStream = parsed.streams?.find(
            (s: any) => s.codec_type === "audio"
          );

          if (!videoStream || !videoStream.width || !videoStream.height) {
            return resolve(fallback);
          }

          const width = Number(videoStream.width);
          const height = Number(videoStream.height);
          const fps = parseFps(videoStream.r_frame_rate || videoStream.avg_frame_rate);
          const videoCodec = videoStream.codec_name || "h264";
          const audioCodec = audioStream?.codec_name || "aac";
          const bitrate = parsed.format?.bit_rate
            ? parseInt(parsed.format.bit_rate, 10)
            : undefined;

          resolve({
            width,
            height,
            fps,
            videoCodec,
            audioCodec,
            bitrate,
          });
        } catch {
          resolve(fallback);
        }
      }
    });
  });
}
