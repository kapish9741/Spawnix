import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { buildAudioMeterArgs, parseLevelLine } from "../audio-meter.service";
import { buildForwarderArgs, parseProgressLine } from "../forwarder.service";
import { ManagedProcess } from "../../../lib/managed-process";
import { getTranscoderSettings } from "../../transcoder/transcoder.config";

/**
 * Integration tests against the real FFmpeg binary: the meter must measure an actual
 * signal, and the forwarder must actually deliver bytes to an RTMP server.
 */

const ffmpeg = getTranscoderSettings().ffmpegPath;
const hasFfmpeg = spawnSync(ffmpeg, ["-version"]).status === 0;
let dir = "";

function makeMedia(file: string, audio: "tone" | "silence"): void {
  const audioSrc = audio === "tone" ? "sine=frequency=440:sample_rate=48000" : "anullsrc=r=48000:cl=stereo";
  const res = spawnSync(ffmpeg, [
    "-hide_banner", "-loglevel", "error", "-y",
    "-f", "lavfi", "-i", "testsrc=size=320x240:rate=30",
    "-f", "lavfi", "-i", audioSrc,
    "-t", "3",
    "-c:v", "libx264", "-preset", "ultrafast", "-g", "30", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "96k",
    "-f", "flv", file,
  ]);
  assert.equal(res.status, 0, res.stderr.toString());
}

function runToEnd(args: string[]): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.once("error", reject);
    child.once("exit", () => resolve(out.split("\n")));
  });
}

