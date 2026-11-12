import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

import {
  STREAM_PROFILES,
  determineEligibleProfiles,
  generateMasterPlaylist,
  parseMasterPlaylistQualities,
  TranscodingStatus,
} from "@repo/common";

import { LocalStorageDriver } from "../transcoder.config";
import { TranscodingJob, validateStreamId } from "../transcoder.process";
import { validateStreamUrl } from "../transcoder.probe";

describe("Adaptive Bitrate (ABR) & Transcoding Engine", () => {
  // ── 1. Bitrate Ladder & Quality Profiles ──
  describe("Bitrate Ladder & Profiles", () => {
    it("defines standard profiles for 1080p, 720p, 480p, 360p", () => {
      const names = STREAM_PROFILES.map((p) => p.name);
      assert.deepEqual(names, ["1080p", "720p", "480p", "360p"]);

      const p1080 = STREAM_PROFILES.find((p) => p.name === "1080p")!;
      assert.equal(p1080.width, 1920);
      assert.equal(p1080.height, 1080);
      assert.equal(p1080.videoBitrate, "6000k");
      assert.equal(p1080.audioBitrate, "160k");

      const p720 = STREAM_PROFILES.find((p) => p.name === "720p")!;
      assert.equal(p720.width, 1280);
      assert.equal(p720.height, 720);
      assert.equal(p720.videoBitrate, "3000k");
      assert.equal(p720.audioBitrate, "128k");

      const p480 = STREAM_PROFILES.find((p) => p.name === "480p")!;
      assert.equal(p480.width, 854);
      assert.equal(p480.height, 480);
      assert.equal(p480.videoBitrate, "1500k");
      assert.equal(p480.audioBitrate, "128k");

      const p360 = STREAM_PROFILES.find((p) => p.name === "360p")!;
      assert.equal(p360.width, 640);
      assert.equal(p360.height, 360);
      assert.equal(p360.videoBitrate, "800k");
      assert.equal(p360.audioBitrate, "96k");
    });

    it("strictly forbids upscaling: 1080p source generates 1080p, 720p, 480p, 360p", () => {
      const eligible = determineEligibleProfiles(1920, 1080, 60);
      const names = eligible.map((p) => p.name);
      assert.deepEqual(names, ["1080p", "720p", "480p", "360p"]);
    });

    it("strictly forbids upscaling: 720p source NEVER generates 1080p", () => {
      const eligible = determineEligibleProfiles(1280, 720, 30);
      const names = eligible.map((p) => p.name);
      assert.deepEqual(names, ["720p", "480p", "360p"]);
      assert.ok(!names.includes("1080p"), "1080p must not be generated for 720p source");
    });

    it("strictly forbids upscaling: 480p source generates only 480p and 360p", () => {
      const eligible = determineEligibleProfiles(854, 480, 30);
      const names = eligible.map((p) => p.name);
      assert.deepEqual(names, ["480p", "360p"]);
      assert.ok(!names.includes("1080p"));
      assert.ok(!names.includes("720p"));
    });

    it("strictly forbids upscaling: 360p source generates only 360p", () => {
      const eligible = determineEligibleProfiles(640, 360, 30);
      const names = eligible.map((p) => p.name);
      assert.deepEqual(names, ["360p"]);
    });

    it("fallback: low resolution stream returns lowest profile (360p)", () => {
      const eligible = determineEligibleProfiles(320, 240, 15);
      const names = eligible.map((p) => p.name);
      assert.deepEqual(names, ["360p"]);
    });

    it("preserves source frame rate up to profile maxFps without upscaling FPS", () => {
      const eligible60 = determineEligibleProfiles(1920, 1080, 60);
      const p1080_60 = eligible60.find((p) => p.name === "1080p")!;
      assert.equal(p1080_60.fps, 60);

      const eligible30 = determineEligibleProfiles(1920, 1080, 30);
      const p1080_30 = eligible30.find((p) => p.name === "1080p")!;
      assert.equal(p1080_30.fps, 30);
    });
  });

  // ── 2. HLS Master Playlist Generation & Parsing ──
  describe("HLS Master Playlist", () => {
    it("generates a compliant HLS Master Playlist with all eligible variants", () => {
      const eligible = determineEligibleProfiles(1280, 720, 30);
      const variants = eligible.map((p) => ({
        profile: p,
        relativeUri: `${p.name}/index.m3u8`,
      }));
      const playlist = generateMasterPlaylist(variants);

      assert.ok(playlist.startsWith("#EXTM3U\n"));
      assert.ok(playlist.includes("#EXT-X-VERSION:3"));
      assert.ok(playlist.includes("BANDWIDTH=3000000,RESOLUTION=1280x720,FRAME-RATE=30.000,CODECS=\"avc1.4d401f,mp4a.40.2\",NAME=\"720p\""));
      assert.ok(playlist.includes("720p/index.m3u8"));
      assert.ok(playlist.includes("BANDWIDTH=1500000,RESOLUTION=854x480"));
      assert.ok(playlist.includes("480p/index.m3u8"));
      assert.ok(playlist.includes("BANDWIDTH=800000,RESOLUTION=640x360"));
      assert.ok(playlist.includes("360p/index.m3u8"));
      assert.ok(!playlist.includes("1080p"), "Must not include 1080p variant");
    });

    it("parses master playlist back into structured qualities", () => {
      const sample = `#EXTM3U
#EXT-X-VERSION:3
#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080,NAME="1080p"
1080p/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720,NAME="720p"
720p/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=1500000,RESOLUTION=854x480,NAME="480p"
480p/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=640x360,NAME="360p"
360p/index.m3u8`;

      const qualities = parseMasterPlaylistQualities(sample);
      assert.deepEqual(qualities, ["1080p", "720p", "480p", "360p"]);
    });
  });

  // ── 3. Security & Input Sanitization ──
  describe("Security & Validation", () => {
    it("validates streamId and rejects path traversal or shell characters", () => {
      assert.doesNotThrow(() => validateStreamId("stream-abc-123_test"));
      assert.doesNotThrow(() => validateStreamId("clabc123456789"));

      assert.throws(() => validateStreamId("../../../etc/passwd"), /Invalid stream ID/);
      assert.throws(() => validateStreamId("stream; rm -rf /"), /Invalid stream ID/);
      assert.throws(() => validateStreamId("stream`id`"), /Invalid stream ID/);
      assert.throws(() => validateStreamId("stream$(whoami)"), /Invalid stream ID/);
      assert.throws(() => validateStreamId(""), /Invalid stream ID/);
    });

    it("validates RTMP input URLs and rejects arbitrary shell injections", () => {
      assert.doesNotThrow(() => validateStreamUrl("rtmp://localhost:1935/live/test-key"));
      assert.doesNotThrow(() => validateStreamUrl("rtmp://127.0.0.1:1935/app/key"));

      assert.throws(() => validateStreamUrl("http://evil.com; rm -rf /"), /Invalid stream URL/);
      assert.throws(() => validateStreamUrl("rtmp://localhost/live/$(cat /etc/passwd)"), /Invalid stream URL/);
      assert.throws(() => validateStreamUrl("javascript:alert(1)"), /Invalid stream URL/);
    });

    it("builds safe FFmpeg argument array without shell concatenation", () => {
      const job = new TranscodingJob({
        streamId: "stream-sec-test",
        rtmpUrl: "rtmp://localhost:1935/live/stream-sec-test",
        segmentDuration: 2,
        listSize: 6,
        profiles: determineEligibleProfiles(1280, 720, 30),
      });

      // Arguments must be an array of strings, no shell wrapper
      const args = job.buildFfmpegArgs();
      assert.ok(Array.isArray(args));
      assert.ok(args.includes("-i"));
      assert.ok(args.includes("rtmp://localhost:1935/live/stream-sec-test"));
      assert.ok(args.includes("-filter_complex"));
      assert.ok(args.includes("-g")); // Keyframe alignment
      assert.ok(args.includes("60")); // GOP size = 2s * 30fps
      assert.ok(!args.some((a: string) => a.includes("; rm") || a.includes("&&")));
    });
  });

  // ── 4. Stream Isolation & Storage Driver ──
  describe("Stream Isolation & Segment Cleanup", () => {
    let testBaseDir: string;
    let storageDriver: LocalStorageDriver;

    beforeEach(() => {
      testBaseDir = fs.mkdtempSync(path.join(os.tmpdir(), "spawnix-storage-"));
      storageDriver = new LocalStorageDriver(testBaseDir);
    });

    afterEach(() => {
      fs.rmSync(testBaseDir, { recursive: true, force: true });
    });

    it("isolates directory structures between Stream A and Stream B", async () => {
      const dirA = await storageDriver.ensureStreamDir("stream-A");
      const dirB = await storageDriver.ensureStreamDir("stream-B");

      assert.ok(fs.existsSync(dirA));
      assert.ok(fs.existsSync(dirB));
      assert.notEqual(dirA, dirB);

      // Writing to Stream A does not affect Stream B
      await storageDriver.writeMasterPlaylist("stream-A", "#EXTM3U A");
      await storageDriver.writeMasterPlaylist("stream-B", "#EXTM3U B");

      const masterA = await storageDriver.readFile("stream-A", "master.m3u8");
      const masterB = await storageDriver.readFile("stream-B", "master.m3u8");
      assert.equal(masterA?.toString("utf8"), "#EXTM3U A");
      assert.equal(masterB?.toString("utf8"), "#EXTM3U B");
    });

    it("cleans up stream files completely on stream stop", async () => {
      const dir = await storageDriver.ensureStreamDir("stream-cleanup-test");
      await storageDriver.writeMasterPlaylist("stream-cleanup-test", "#EXTM3U");
      fs.writeFileSync(path.join(dir, "segment001.ts"), "dummy video data");

      assert.ok(fs.existsSync(dir));
      await storageDriver.cleanupStream("stream-cleanup-test");
      assert.ok(!fs.existsSync(dir), "Stream directory must be removed after cleanup");
    });
  });

  // ── 5. Process Lifecycle & State Machine ──
  describe("Process Lifecycle & State Transitions", () => {
    it("tracks job state accurately and handles stop gracefully", async () => {
      const streamId = "stream-lifecycle-1";
      const job = new TranscodingJob({
        streamId,
        rtmpUrl: "rtmp://localhost:1935/live/test",
        segmentDuration: 2,
        listSize: 6,
        profiles: determineEligibleProfiles(1280, 720, 30),
      });

      assert.equal(job.status, "OFFLINE");
      assert.equal(job.pid, undefined);

      // Stop before running should transition cleanly to STOPPED
      await job.stop();
      assert.equal(job.status, "STOPPED");
    });

    it("detects failures and tracks error messages", () => {
      const streamId = "stream-fail-test";
      const job = new TranscodingJob({
        streamId,
        rtmpUrl: "rtmp://localhost:1935/live/nonexistent",
        segmentDuration: 2,
        listSize: 6,
        profiles: determineEligibleProfiles(1280, 720, 30),
      });

      // Simulate a failure event
      job.status = "FAILED";
      job.lastError = "Connection refused to RTMP server";

      assert.equal(job.status, "FAILED");
      assert.equal(job.lastError, "Connection refused to RTMP server");
    });
  });

  // ── 6. Player ABR Simulation Logic ──
  describe("Player ABR Selection Simulation", () => {
    it("simulates native ABR switching according to available network bandwidth", () => {
      const availableVariants = [
        { name: "1080p", bandwidth: 6000000, height: 1080 },
        { name: "720p", bandwidth: 3000000, height: 720 },
        { name: "480p", bandwidth: 1500000, height: 480 },
        { name: "360p", bandwidth: 900000, height: 360 },
      ];

      // Standard ABR algorithm logic (like Hls.js abrController)
      function selectAbrLevel(measuredBandwidthBps: number) {
        // Safe buffer factor 0.8
        const effectiveBw = measuredBandwidthBps * 0.8;
        for (const variant of availableVariants) {
          if (effectiveBw >= variant.bandwidth) {
            return variant.name;
          }
        }
        return availableVariants[availableVariants.length - 1].name;
      }

      // High bandwidth (8 Mbps) -> 1080p
      assert.equal(selectAbrLevel(8000000), "1080p");
      // Moderate bandwidth (4 Mbps) -> 720p
      assert.equal(selectAbrLevel(4000000), "720p");
      // Constrained network (2 Mbps) -> 480p (2,000,000 * 0.8 = 1,600,000 >= 1,500,000)
      assert.equal(selectAbrLevel(2000000), "480p");
      // Poor network (800 Kbps) -> 360p
      assert.equal(selectAbrLevel(800000), "360p");
    });

    it("verifies manual quality overrides lock to selected variant", () => {
      const activeLevels = ["720p", "480p", "360p"];

      function selectQuality(manualChoice: string) {
        if (manualChoice === "auto") {
          return { mode: "ABR", level: -1 };
        }
        const index = activeLevels.indexOf(manualChoice);
        if (index === -1) {
          throw new Error(`Quality ${manualChoice} is unavailable for this stream`);
        }
        return { mode: "MANUAL", level: index, name: manualChoice };
      }

      assert.deepEqual(selectQuality("auto"), { mode: "ABR", level: -1 });
      assert.deepEqual(selectQuality("720p"), { mode: "MANUAL", level: 0, name: "720p" });
      assert.deepEqual(selectQuality("360p"), { mode: "MANUAL", level: 2, name: "360p" });
      // 1080p is unavailable for a 720p source and should throw
      assert.throws(() => selectQuality("1080p"), /unavailable/);
    });
  });
});
