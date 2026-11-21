/** Stream key shape issued by the backend: spx_live_ + 48 hex chars. */
export const STREAM_KEY_PREFIX = "spx_live_";

/** Masks a stream key for display: keeps the public prefix and last 4 characters. */
export function maskStreamKey(key: string): string {
  const prefix = key.startsWith(STREAM_KEY_PREFIX) ? STREAM_KEY_PREFIX : "";
  const hidden = Math.max(8, key.length - prefix.length - 4);
  return `${prefix}${"•".repeat(hidden)}${key.slice(-4)}`;
}

/** Loading state for credentials fetched from /api/v1/stream/config. There is never a placeholder key. */
export type StreamConfigStatus = "loading" | "ready" | "error";
