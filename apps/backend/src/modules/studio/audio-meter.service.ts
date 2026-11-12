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

