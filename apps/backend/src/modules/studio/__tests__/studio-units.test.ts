import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  applyEffectPreset,
  effectSettingsToCssFilter,
  effectSettingsToObsColorFilter,
  parseStudioRoomId,
  studioRoomId,
  validateDestinationIngestUrl,
  DEFAULT_EFFECT_SETTINGS,
} from "@repo/common";
import { normalizeTwitchPrivmsg, parseIrcLine, parseTwitchEmotes } from "../chat/twitch-chat.adapter";
import { RecentIds } from "../chat/chat-adapter";
import { destinationUpdateSchema, effectSettingsSchema } from "../studio.schema";
import { parseLevelLine } from "../audio-meter.service";
import { parseProgressLine } from "../forwarder.service";

const UID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";

describe("Studio room", () => {
  it("round-trips and rejects malformed ids", () => {
    assert.equal(parseStudioRoomId(studioRoomId(UID)), UID);
    assert.equal(parseStudioRoomId("studio:abc"), null);
    assert.equal(parseStudioRoomId(`channel:${UID}`), null);
  });
});

describe("Destination ingest URL validation (SSRF guard)", () => {
  it("accepts official ingest servers", () => {
    assert.equal(validateDestinationIngestUrl("YOUTUBE", "rtmps://a.rtmps.youtube.com/live2"), null);
    assert.equal(validateDestinationIngestUrl("TWITCH", "rtmp://live.twitch.tv/app"), null);
    assert.equal(validateDestinationIngestUrl("TWITCH", "rtmps://ingest.contribute.live-video.net/app"), null);
    assert.equal(validateDestinationIngestUrl("KICK", "rtmps://fa723fc1b171.global-contribute.live-video.net/app"), null);
  });

  it("rejects internal hosts, other schemes, credentials and look-alikes", () => {
    for (const [platform, url] of [
      ["TWITCH", "rtmp://127.0.0.1/app"],
      ["TWITCH", "rtmp://mediamtx:1935/live"],
      ["YOUTUBE", "http://a.rtmp.youtube.com/live2"],
      ["YOUTUBE", "rtmp://a.rtmp.youtube.com.evil.com/live2"],
      ["TWITCH", "rtmp://evillive.twitch.tv/app"],
      ["KICK", "rtmps://user:pass@x.global-contribute.live-video.net/app"],
      ["KICK", "rtmps://x.global-contribute.live-video.net/app?key=1"],
      ["YOUTUBE", "rtmp://live.twitch.tv/app"],
    ] as const) {
      assert.notEqual(validateDestinationIngestUrl(platform, url), null, `${platform} ${url}`);
    }
  });

  it("rejects malformed keys and chat channels", () => {
    assert.equal(destinationUpdateSchema.safeParse({ chatChannel: "Some_User" }).success, true);
    assert.equal(destinationUpdateSchema.safeParse({ chatChannel: "bad name!" }).success, false);
    assert.equal(destinationUpdateSchema.safeParse({ unexpected: 1 }).success, false);
  });
});

describe("Twitch IRC normalization", () => {
  const raw =
    "@badges=subscriber/12,premium/1;color=#1E90FF;display-name=Gamer\\s123;emotes=25:4-8;id=abc-123;tmi-sent-ts=1700000000000 " +
    ":gamer123!gamer123@gamer123.tmi.twitch.tv PRIVMSG #somechannel :W 🔥 Kappa stream";

  it("parses tags, prefix, command and trailing text", () => {
    const line = parseIrcLine(raw)!;
    assert.equal(line.command, "PRIVMSG");
    assert.equal(line.tags["display-name"], "Gamer 123");
    assert.deepEqual(line.params, ["#somechannel", "W 🔥 Kappa stream"]);
  });

  it("normalizes to the unified message shape with code-point emote ranges", () => {
    const msg = normalizeTwitchPrivmsg(parseIrcLine(raw)!, "stream-1", "somechannel")!;
    assert.equal(msg.id, "twitch:abc-123");
    assert.equal(msg.platform, "twitch");
    assert.equal(msg.username, "gamer123");
    assert.equal(msg.displayName, "Gamer 123");
    assert.equal(msg.timestamp, new Date(1700000000000).toISOString());
    assert.deepEqual(msg.badges.map((b) => b.id), ["subscriber", "premium"]);
    assert.equal(msg.emotes[0].name, "Kappa");
  });

  it("ignores out-of-range emote positions", () => {
    assert.deepEqual(parseTwitchEmotes("25:0-99", "hi"), []);
  });

  it("dedupes ids with bounded memory", () => {
    const ids = new RecentIds(2);
    assert.equal(ids.seen("a"), false);
    assert.equal(ids.seen("a"), true);
    ids.seen("b");
    ids.seen("c");
    assert.equal(ids.seen("a"), false, "oldest evicted");
  });
});

describe("Effects", () => {
  it("maps presets to explicit values that pass server validation", () => {
    for (const p of ["natural", "vivid", "cinematic", "warm", "cool", "grayscale", "sepia"] as const) {
      assert.equal(effectSettingsSchema.safeParse(applyEffectPreset(p)).success, true, p);
    }
  });

  it("rejects out-of-range values and arbitrary filter strings", () => {
    assert.equal(effectSettingsSchema.safeParse({ ...DEFAULT_EFFECT_SETTINGS, brightness: 101 }).success, false);
    assert.equal(effectSettingsSchema.safeParse({ ...DEFAULT_EFFECT_SETTINGS, brightness: 1.5 }).success, false);
    assert.equal(effectSettingsSchema.safeParse({ ...DEFAULT_EFFECT_SETTINGS, ffmpeg: "drawtext=..." }).success, false);
  });

  it("produces OBS Color Correction settings within OBS's ranges", () => {
    const obs = effectSettingsToObsColorFilter({ ...applyEffectPreset("grayscale"), brightness: 100, contrast: -100 });
    assert.equal(obs.saturation, -1);
    assert.equal(obs.brightness, 0.5);
    assert.equal(obs.contrast, -1);
    assert.equal(obs.color_multiply, 0xffffffff, "no tint for neutral temperature");
    const warm = effectSettingsToObsColorFilter(applyEffectPreset("warm"));
    const b = (warm.color_multiply >>> 16) & 0xff;
    const r = warm.color_multiply & 0xff;
    assert.ok(r > b, "warm boosts red relative to blue");
  });

  it("CSS preview is a no-op when disabled", () => {
    assert.equal(effectSettingsToCssFilter({ ...applyEffectPreset("vivid"), enabled: false }), "none");
  });
});

describe("FFmpeg output parsing", () => {
  it("parses meter and progress lines", () => {
    assert.deepEqual(parseLevelLine("lavfi.astats.Overall.Peak_level=-18.06"), { key: "peak", db: -18.06 });
    assert.deepEqual(parseLevelLine("lavfi.astats.Overall.RMS_level=-inf"), { key: "rms", db: null });
    assert.equal(parseLevelLine("frame:1 pts:4800"), undefined);
    assert.deepEqual(parseProgressLine("bitrate=2512.3kbits/s"), { bitrateKbps: 2512 });
    assert.deepEqual(parseProgressLine("total_size=1048576"), { bytes: 1048576 });
    assert.equal(parseProgressLine("bitrate=N/A"), null);
  });
});
