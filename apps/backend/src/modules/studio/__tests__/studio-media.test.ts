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

async function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const port = (srv.address() as net.AddressInfo).port;
      srv.close(() => resolve(port));
    });
  });
}

describe("Studio media (real FFmpeg)", { skip: !hasFfmpeg && "ffmpeg not installed" }, () => {
  before(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "spawnix-studio-"));
    makeMedia(path.join(dir, "tone.flv"), "tone");
    makeMedia(path.join(dir, "silence.flv"), "silence");
  });
  after(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("measures a real tone level from the program audio", async () => {
    const lines = await runToEnd(buildAudioMeterArgs(path.join(dir, "tone.flv")));
    const peaks = lines.map(parseLevelLine).filter((l) => l?.key === "peak").map((l) => l!.db);
    assert.ok(peaks.length >= 10, `expected ~30 windows, got ${peaks.length}`);
    // FFmpeg's sine source is 1/8 amplitude = -18 dBFS; AAC adds a little error.
    const steady = peaks.slice(3).filter((p): p is number => p !== null);
    for (const p of steady) assert.ok(p > -21 && p < -15, `peak ${p} dBFS out of range`);
  });

  it("writes meter output unbuffered", () => {
    // Without direct=1 AVIO buffers ~32 KB: on a live RTMP ingest no level arrived for 8s+
    // (verified against MediaMTX). File inputs flush at exit, so assert the flag itself.
    const af = buildAudioMeterArgs("rtmp://x/live/k")[buildAudioMeterArgs("rtmp://x/live/k").indexOf("-af") + 1];
    assert.match(af, /ametadata=mode=print:file=\/dev\/stdout:direct=1/);
  });

  it("reports digital silence as null, not as a level", async () => {
    const lines = await runToEnd(buildAudioMeterArgs(path.join(dir, "silence.flv")));
    const rms = lines.map(parseLevelLine).filter((l) => l?.key === "rms").map((l) => l!.db);
    assert.ok(rms.length > 0);
    for (const v of rms) assert.ok(v === null || v < -80, `silence measured as ${v}`);
  });

  it("forwards the ingest to an RTMP server with stream copy", async () => {
    const port = await freePort();
    const received = path.join(dir, "received.flv");
    // FFmpeg in listen mode acts as the destination platform's RTMP ingest.
    const server: ChildProcess = spawn(ffmpeg, [
      "-hide_banner", "-loglevel", "error", "-y",
      "-listen", "1", "-i", `rtmp://127.0.0.1:${port}/app/test_key_123`,
      "-c", "copy", received,
    ], { stdio: "ignore" });
    await new Promise((r) => setTimeout(r, 700));

    let bytes = 0;
    const states: string[] = [];
    const outputUrl = `rtmp://127.0.0.1:${port}/app/test_key_123`;
    const proc = new ManagedProcess({
      label: "test-forwarder",
      command: ffmpeg,
      args: buildForwarderArgs(path.join(dir, "tone.flv"), outputUrl),
      maxAttempts: 1,
      baseBackoffMs: 10,
      maxBackoffMs: 10,
      healthyAfterMs: 60000,
      redact: ["test_key_123", outputUrl],
      onStdoutLine: (line) => {
        const p = parseProgressLine(line);
        if (p?.bytes) bytes = Math.max(bytes, p.bytes);
      },
      onStateChange: (s) => states.push(s),
    });
    proc.start();

    await new Promise<void>((resolve) => server.once("exit", () => resolve()));
    await proc.stop();

    assert.ok(bytes > 10_000, `forwarder reported ${bytes} bytes`);
    assert.ok(states.includes("RUNNING"));
    const probe = spawnSync(getTranscoderSettings().ffprobePath, ["-v", "error", "-show_entries", "stream=codec_name", "-of", "csv=p=0", received]);
    const codecs = probe.stdout.toString().trim().split("\n").sort();
    assert.deepEqual(codecs, ["aac", "h264"], "copy mode must keep the original codecs");
    for (const line of proc.recentStderr()) assert.ok(!line.includes("test_key_123"), "stream key leaked into logs");
  });

  it("stops retrying after the bounded number of attempts", async () => {
    const states: string[] = [];
    const proc = new ManagedProcess({
      label: "test-bounded",
      command: ffmpeg,
      args: ["-hide_banner", "-loglevel", "error", "-i", path.join(dir, "does-not-exist.flv"), "-f", "null", "-"],
      maxAttempts: 3,
      baseBackoffMs: 10,
      maxBackoffMs: 20,
      healthyAfterMs: 60000,
      onStateChange: (s) => states.push(s),
    });
    proc.start();
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(proc.state, "FAILED");
    assert.equal(proc.attempts, 3);
    assert.equal(states.filter((s) => s === "RETRYING").length >= 2, true);
  });
});
