import { env } from "../../config/env";

/** Subset of a MediaMTX v3 path item we rely on. */
export interface MediaMtxPath {
  name: string;
  ready: boolean;
  readyTime?: string | null;
  source?: { type: string; id: string } | null;
  bytesReceived?: number;
}

const INGEST_PATH_PREFIX = "live/";

function apiUrl(pathname: string): string {
  return `${env.MEDIAMTX_API_URL.replace(/\/$/, "")}${pathname}`;
}

/**
 * Lists all paths currently known to MediaMTX.
 * Throws if MediaMTX is unreachable so callers can distinguish "no streams" from "media layer down".
 */
export async function listMediaMtxPaths(): Promise<MediaMtxPath[]> {
  const res = await fetch(apiUrl("/v3/paths/list?itemsPerPage=1000"), {
    signal: AbortSignal.timeout(2000),
  });
  if (!res.ok) {
    throw new Error(`MediaMTX API responded ${res.status}`);
  }
  const body = (await res.json()) as { items?: MediaMtxPath[] };
  return Array.isArray(body.items) ? body.items : [];
}

/** Extracts the raw stream key from an ingest path ("live/<key>"), or null for other paths. */
export function streamKeyFromPath(pathName: string): string | null {
  if (!pathName.startsWith(INGEST_PATH_PREFIX)) return null;
  const key = pathName.slice(INGEST_PATH_PREFIX.length);
  return key.length > 0 ? key : null;
}

export function ingestPathForKey(streamKey: string): string {
  return `${INGEST_PATH_PREFIX}${streamKey}`;
}

/** Disconnects the publisher of an ingest path (e.g. OBS). No-op if nobody is publishing. */
export async function kickPublisher(pathName: string): Promise<boolean> {
  const paths = await listMediaMtxPaths();
  const target = paths.find((p) => p.name === pathName);
  if (!target?.source) return false;

  const kind = target.source.type === "rtmpConn" ? "rtmpconns" : target.source.type === "srtConn" ? "srtconns" : null;
  if (!kind) return false;

  const res = await fetch(apiUrl(`/v3/${kind}/kick/${encodeURIComponent(target.source.id)}`), {
    method: "POST",
    signal: AbortSignal.timeout(2000),
  });
  return res.ok;
}
