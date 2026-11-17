import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseMediaPlaylist, withEndList } from "../vod.playlist";

const EVENT_PLAYLIST = `#EXTM3U
#EXT-X-VERSION:6
#EXT-X-TARGETDURATION:4
#EXT-X-MEDIA-SEQUENCE:0
#EXT-X-PLAYLIST-TYPE:EVENT
#EXT-X-INDEPENDENT-SEGMENTS
#EXTINF:4.000000,
seg_00000.ts
#EXTINF:4.000000,
seg_00001.ts
#EXT-X-DISCONTINUITY
#EXTINF:2.500000,
seg_00002.ts
`;

describe("VOD playlists", () => {
  it("parses segments with running start offsets", () => {
    const p = parseMediaPlaylist(EVENT_PLAYLIST);
    assert.deepEqual(
      p.segments.map((s) => [s.uri, s.start, s.duration]),
      [["seg_00000.ts", 0, 4], ["seg_00001.ts", 4, 4], ["seg_00002.ts", 8, 2.5]]
    );
    assert.equal(p.totalDuration, 10.5);
    assert.equal(p.ended, false);
  });

  it("closes an open playlist exactly once", () => {
    const closed = withEndList(EVENT_PLAYLIST);
    assert.ok(closed.trimEnd().endsWith("#EXT-X-ENDLIST"));
    assert.equal(withEndList(closed), closed);
    assert.equal(parseMediaPlaylist(closed).ended, true);
  });
});
