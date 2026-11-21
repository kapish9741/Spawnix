/**
 * Minimal obs-websocket v5 client (built into OBS 28+).
 *
 * Connects from the creator's browser to OBS on their own machine, authenticated with
 * the password from OBS → Tools → WebSocket Server Settings. This is the only way to
 * see individual audio sources or change OBS filters: the RTMP ingest only ever
 * carries the final mixed audio and video.
 *
 * The password is held in memory only and never sent to SpawniX servers.
 */

export type ObsBridgeState = "DISCONNECTED" | "CONNECTING" | "CONNECTED" | "AUTH_FAILED" | "ERROR";

export interface ObsInputLevel {
  inputName: string;
  /** dBFS, null when silent (-inf). Max across channels. */
  magnitudeDb: number | null;
  peakDb: number | null;
}

export class ObsRequestError extends Error {
  constructor(message: string, readonly code: number) {
    super(message);
  }
}

const OP = { Hello: 0, Identify: 1, Identified: 2, Event: 5, Request: 6, RequestResponse: 7 } as const;
// We only consume the high-volume meter events; requests work regardless of subscriptions.
const SUB_INPUT_VOLUME_METERS = 1 << 16;
const AUTH_FAILED_CLOSE_CODE = 4009;
const REQUEST_TIMEOUT_MS = 5000;

export const DEFAULT_OBS_URL = "ws://127.0.0.1:4455";

async function sha256Base64(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  let binary = "";
  for (const byte of new Uint8Array(digest)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

