import fs from "node:fs/promises";
import { storageDriver } from "../transcoder/transcoder.config";
import { VOD_PLAYLIST } from "../transcoder/transcoder.process";

export interface PlaylistSegment {
  uri: string;
  duration: number;
  /** Seconds from the start of the recording. */
  start: number;
}

export interface MediaPlaylist {
  segments: PlaylistSegment[];
  totalDuration: number;
  ended: boolean;
}

/** Minimal parser for the media playlists FFmpeg writes (EXTINF + URI pairs). */
export function parseMediaPlaylist(text: string): MediaPlaylist {
  const segments: PlaylistSegment[] = [];
  let pending: number | null = null;
  let total = 0;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (line.startsWith("#EXTINF:")) {
      pending = parseFloat(line.slice(8));
    } else if (line && !line.startsWith("#") && pending !== null) {
      if (Number.isFinite(pending) && pending > 0) {
        segments.push({ uri: line, duration: pending, start: total });
        total += pending;
      }
      pending = null;
    }
  }
  return { segments, totalDuration: total, ended: text.includes("#EXT-X-ENDLIST") };
}

/** The recording's playlist for a stream, or null if nothing was recorded. */
export async function readVodPlaylist(streamId: string): Promise<{ text: string; playlist: MediaPlaylist } | null> {
  try {
    const text = await fs.readFile(storageDriver.getFilePath(streamId, VOD_PLAYLIST), "utf8");
    return { text, playlist: parseMediaPlaylist(text) };
  } catch {
    return null;
  }
}

/** Closes an EVENT playlist so players treat it as on-demand. */
export function withEndList(text: string): string {
  return text.includes("#EXT-X-ENDLIST") ? text : `${text.trimEnd()}\n#EXT-X-ENDLIST\n`;
}
