import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { channelRoomId, parseChannelRoomId } from "@repo/common";
import { ingestPathForKey, streamKeyFromPath } from "../mediamtx.client";
import { generateStreamKey } from "../stream.crypto";
import { playbackUrlForStream } from "../stream.lifecycle";
import { RegisterSchema } from "../../auth/auth.schema";

const CREATOR_ID = "3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c";

describe("Channel rooms", () => {
  it("round-trips a creator id through the room id", () => {
    assert.equal(parseChannelRoomId(channelRoomId(CREATOR_ID)), CREATOR_ID);
  });

  it("rejects legacy and broadcast room names", () => {
    for (const room of ["room:main", "global", "*", "channel:", "channel:not-a-uuid", `party:${CREATOR_ID}`]) {
      assert.equal(parseChannelRoomId(room), null, room);
    }
  });
});

describe("Ingest paths", () => {
  it("extracts the stream key from a MediaMTX ingest path", () => {
    const key = generateStreamKey();
    assert.equal(streamKeyFromPath(ingestPathForKey(key)), key);
  });

  it("ignores non-ingest paths", () => {
    assert.equal(streamKeyFromPath("preview/abc"), null);
    assert.equal(streamKeyFromPath("live/"), null);
  });
});

describe("Stream key format", () => {
  it("is spx_live_ + 48 lowercase hex chars (192 bits), never repeating", () => {
    const keys = new Set<string>();
    for (let i = 0; i < 20000; i++) {
      const k = generateStreamKey();
      assert.match(k, /^spx_live_[0-9a-f]{48}$/);
      keys.add(k);
    }
    assert.equal(keys.size, 20000);
  });
});

describe("Viewer playback URL", () => {
  it("is keyed by stream id and never contains a stream key", () => {
    const url = playbackUrlForStream("stream-123");
    assert.match(url, /\/stream-123\/master\.m3u8$/);
    assert.doesNotMatch(url, /spx_live_/);
  });
});

describe("Reserved usernames", () => {
  const base = { email: "a@example.com", password: "password123" };

  it("blocks usernames that collide with top-level routes", () => {
    for (const username of ["studio", "Browse", "settings"]) {
      assert.equal(RegisterSchema.safeParse({ ...base, username }).success, false, username);
    }
  });

  it("allows normal usernames", () => {
    assert.equal(RegisterSchema.safeParse({ ...base, username: "neha_live" }).success, true);
  });
});
