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

/** obs-websocket auth: base64(sha256(base64(sha256(password + salt)) + challenge)) */
export async function obsAuthString(password: string, salt: string, challenge: string): Promise<string> {
  const secret = await sha256Base64(password + salt);
  return sha256Base64(secret + challenge);
}

function toDb(mul: number): number | null {
  return mul > 0 ? 20 * Math.log10(mul) : null;
}

type Listener<T> = (value: T) => void;

export class ObsBridge {
  state: ObsBridgeState = "DISCONNECTED";
  error: string | null = null;
  private ws: WebSocket | null = null;
  private nextId = 1;
  private pending = new Map<string, { resolve: (v: any) => void; reject: (e: Error) => void; timer: number }>();
  private stateListeners = new Set<Listener<ObsBridgeState>>();
  private meterListeners = new Set<Listener<ObsInputLevel[]>>();

  connect(url: string, password: string): void {
    this.disconnect();
    if (!/^wss?:\/\/[^\s]+$/.test(url)) {
      this.setState("ERROR", "Enter a ws:// address, e.g. ws://127.0.0.1:4455");
      return;
    }
    this.setState("CONNECTING");
    let ws: WebSocket;
    try {
      ws = new WebSocket(url, "obswebsocket.json");
    } catch {
      this.setState("ERROR", "Could not open a connection to OBS");
      return;
    }
    this.ws = ws;

    ws.onmessage = async (ev) => {
      let msg: { op: number; d: any };
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (msg.op === OP.Hello) {
        const identify: Record<string, unknown> = {
          rpcVersion: 1,
          eventSubscriptions: SUB_INPUT_VOLUME_METERS,
        };
        if (msg.d?.authentication) {
          if (!password) {
            this.setState("AUTH_FAILED", "OBS requires a WebSocket password");
            ws.close();
            return;
          }
          identify.authentication = await obsAuthString(password, msg.d.authentication.salt, msg.d.authentication.challenge);
        }
        ws.send(JSON.stringify({ op: OP.Identify, d: identify }));
      } else if (msg.op === OP.Identified) {
        this.setState("CONNECTED");
      } else if (msg.op === OP.Event) {
        if (msg.d?.eventType === "InputVolumeMeters") this.emitMeters(msg.d.eventData);
      } else if (msg.op === OP.RequestResponse) {
        const entry = this.pending.get(msg.d?.requestId);
        if (!entry) return;
        this.pending.delete(msg.d.requestId);
        window.clearTimeout(entry.timer);
        const status = msg.d.requestStatus ?? {};
        if (status.result) entry.resolve(msg.d.responseData ?? {});
        else entry.reject(new ObsRequestError(status.comment || `OBS request failed (${status.code})`, status.code ?? 0));
      }
    };

    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.rejectAll("Disconnected from OBS");
      this.emitMetersList([]);
      if (ev.code === AUTH_FAILED_CLOSE_CODE) this.setState("AUTH_FAILED", "Wrong OBS WebSocket password");
      else if (this.state === "CONNECTING") this.setState("ERROR", "OBS isn't reachable. Is OBS open with the WebSocket server enabled?");
      else if (this.state !== "AUTH_FAILED") this.setState("DISCONNECTED");
    };
  }

  disconnect(): void {
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onmessage = null;
      ws.onclose = null;
      ws.close();
    }
    this.rejectAll("Disconnected from OBS");
    this.emitMetersList([]);
    if (this.state !== "DISCONNECTED") this.setState("DISCONNECTED");
  }

  request<T = any>(requestType: string, requestData?: Record<string, unknown>): Promise<T> {
    const ws = this.ws;
    if (!ws || this.state !== "CONNECTED") return Promise.reject(new Error("OBS is not connected"));
    const requestId = String(this.nextId++);
    return new Promise<T>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.pending.delete(requestId);
        reject(new Error(`OBS did not answer ${requestType}`));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(requestId, { resolve, reject, timer });
      ws.send(JSON.stringify({ op: OP.Request, d: { requestType, requestId, requestData } }));
    });
  }

  onState(fn: Listener<ObsBridgeState>): () => void {
    this.stateListeners.add(fn);
    return () => this.stateListeners.delete(fn);
  }

  onMeters(fn: Listener<ObsInputLevel[]>): () => void {
    this.meterListeners.add(fn);
    return () => this.meterListeners.delete(fn);
  }

  private emitMeters(data: { inputs?: Array<{ inputName: string; inputLevelsMul?: number[][] }> }) {
    const levels: ObsInputLevel[] = (data?.inputs ?? []).map((input) => {
      let mag = 0;
      let peak = 0;
      for (const ch of input.inputLevelsMul ?? []) {
        mag = Math.max(mag, ch[0] ?? 0);
        peak = Math.max(peak, ch[1] ?? 0);
      }
      return { inputName: input.inputName, magnitudeDb: toDb(mag), peakDb: toDb(peak) };
    });
    this.emitMetersList(levels);
  }

  private emitMetersList(levels: ObsInputLevel[]) {
    this.meterListeners.forEach((fn) => fn(levels));
  }

  private rejectAll(reason: string) {
    for (const [id, entry] of this.pending) {
      window.clearTimeout(entry.timer);
      entry.reject(new Error(reason));
      this.pending.delete(id);
    }
  }

  private setState(state: ObsBridgeState, error: string | null = null) {
    this.state = state;
    this.error = error;
    this.stateListeners.forEach((fn) => fn(state));
  }
}

export const SPAWNIX_FILTER_NAME = "SpawniX Effects";

/**
 * Applies SpawniX effects as an OBS "Color Correction" filter on the current program
 * scene, so it is part of the encoded broadcast every platform receives.
 */
export async function applyObsColorFilter(
  bridge: ObsBridge,
  filterSettings: Record<string, number>,
  enabled: boolean
): Promise<string> {
  const { sceneName } = await bridge.request<{ sceneName: string }>("GetCurrentProgramScene");
  try {
    await bridge.request("CreateSourceFilter", {
      sourceName: sceneName,
      filterName: SPAWNIX_FILTER_NAME,
      filterKind: "color_filter_v2",
      filterSettings,
    });
  } catch (err) {
    if (!(err instanceof ObsRequestError) || err.code !== 601) throw err; // 601 = ResourceAlreadyExists
    await bridge.request("SetSourceFilterSettings", {
      sourceName: sceneName,
      filterName: SPAWNIX_FILTER_NAME,
      filterSettings,
      overlay: true,
    });
  }
  await bridge.request("SetSourceFilterEnabled", { sourceName: sceneName, filterName: SPAWNIX_FILTER_NAME, filterEnabled: enabled });
  return sceneName;
}
