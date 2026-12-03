/**
 * Live Studio end-to-end check against the real local stack.
 *
 * Requires: docker compose up (postgres, redis, mediamtx, gateway), backend on :5002,
 * ws-backend on :8080, ffmpeg on PATH, internet access for the Twitch chat check.
 *
 *   npx tsx scripts/e2e-studio.ts [twitchChannelToRead]
 *
 * Creates a throwaway creator, publishes a synthetic stream (440 Hz tone at -18 dBFS)
 * like OBS would, and verifies lifecycle, audio metering, destination isolation,
 * external chat and cleanup. The test account is deleted at the end.
 */
import { spawn, execSync } from "node:child_process";
import { prisma } from "@repo/db";

const API = process.env.E2E_API ?? "http://localhost:5002";
const WS = process.env.E2E_WS ?? "ws://localhost:8080/ws";
const RTMP = process.env.E2E_RTMP ?? "rtmp://localhost:1935/live";
const twitchChannel = process.argv[2] ?? "xqc";

type Ev = { type: string; payload?: any; at: number };
const results: Array<{ name: string; ok: boolean; detail: string }> = [];
const check = (name: string, ok: boolean, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function api<T = any>(path: string, init: RequestInit & { token?: string } = {}): Promise<{ status: number; body: any; data: T }> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body, data: body?.data };
}

async function main() {
  const suffix = Math.random().toString(36).slice(2, 8);
  const reg = await api("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify({ email: `e2e_${suffix}@example.com`, username: `e2e_${suffix}`, password: "e2e-password-123" }),
  });
  const token: string = reg.data?.accessToken;
  const userId: string = reg.data?.user?.id;
  check("register throwaway creator", Boolean(token && userId), `status ${reg.status}`);
  if (!token) {
    if (userId) await prisma.user.delete({ where: { id: userId } }).catch(() => {});
    await prisma.$disconnect();
    process.exit(1);
  }

  try {
    const cfg = await api("/api/v1/stream/config", { token });
    const streamKey: string = cfg.data.streamKey;
    check("stream key issued", /^spx_live_[0-9a-f]{48}$/.test(streamKey));

    // Validation + SSRF guard.
    const bad = await api("/api/v1/studio/destinations/twitch", {
      method: "PUT", token, body: JSON.stringify({ ingestUrl: "rtmp://127.0.0.1/app", streamKey: "live_abcdefgh" }),
    });
    check("rejects internal ingest host", bad.status === 400, bad.body?.error?.message);

    // A destination with an invalid key: real Twitch must reject it without affecting SpawniX.
    const saved = await api("/api/v1/studio/destinations/twitch", {
      method: "PUT", token,
      body: JSON.stringify({ streamKey: "live_000000000_e2einvalidkeyxx", enabled: true, chatChannel: twitchChannel }),
    });
    check("save Twitch destination", saved.status === 200 && saved.data?.status?.state === "READY", saved.data?.status?.state);
    check("key never returned", !JSON.stringify(saved.body).includes("e2einvalidkey") && saved.data?.keyLast4 === "eyxx");

    const fxBad = await api("/api/v1/studio/effects", { method: "PUT", token, body: JSON.stringify({ enabled: true, preset: "vivid", brightness: 500, contrast: 0, saturation: 0, temperature: 0, sepia: false }) });
    check("rejects out-of-range effect", fxBad.status === 400);
    const fxOk = await api("/api/v1/studio/effects", { method: "PUT", token, body: JSON.stringify({ enabled: true, preset: "warm", brightness: 0, contrast: 0, saturation: 5, temperature: 40, sepia: false }) });
    check("persists effect preferences", fxOk.status === 200);

    // Realtime: creator joins channel + studio rooms.
    const events: Ev[] = [];
    const ws = new WebSocket(`${WS}?token=${encodeURIComponent(token)}`);
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () => reject(new Error("ws connect failed"));
    });
    ws.onmessage = (m) => {
      try {
        const e = JSON.parse(String(m.data));
        events.push({ ...e, at: Date.now() });
      } catch {}
    };
    ws.send(JSON.stringify({ type: "room.join", roomId: `channel:${userId}` }));
    ws.send(JSON.stringify({ type: "room.join", roomId: `studio:${userId}` }));
    await sleep(500);
    check("joined studio room", events.some((e) => e.type === "room.joined" && e.payload?.roomId === `studio:${userId}`));

    // Another user's studio room must be refused.
    ws.send(JSON.stringify({ type: "room.join", roomId: "studio:00000000-0000-0000-0000-000000000000" }));
    await sleep(300);
    check("refuses foreign studio room", events.some((e) => e.type === "error" && /Not allowed/.test(e.payload?.message)));

    // "OBS": publish a synthetic stream.
    const publisher = spawn("ffmpeg", [
      "-hide_banner", "-loglevel", "error", "-re",
      "-f", "lavfi", "-i", "testsrc=size=1280x720:rate=30",
      "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000",
      "-c:v", "libx264", "-preset", "veryfast", "-tune", "zerolatency", "-g", "60", "-pix_fmt", "yuv420p", "-b:v", "2500k",
      "-c:a", "aac", "-b:a", "128k",
      "-f", "flv", `${RTMP}/${streamKey}`,
    ], { stdio: "ignore" });

    const waitFor = async (pred: (e: Ev) => boolean, ms: number) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        const hit = events.find(pred);
        if (hit) return hit;
        await sleep(250);
      }
      return undefined;
    };

    const started = await waitFor((e) => e.type === "stream.started", 20000);
    check("OBS connect -> stream.started", Boolean(started));
    const streamId: string | undefined = started?.payload?.streamId;

    const monitoring = await waitFor((e) => e.type === "studio.audio_monitor_status" && e.payload?.state === "MONITORING", 20000);
    check("audio meter running", Boolean(monitoring));
    await sleep(4000);
    const levels = events.filter((e) => e.type === "studio.audio_levels" && e.payload?.streamId === streamId);
    const peaks = levels.map((e) => e.payload.peakDb).filter((p: number | null) => p !== null) as number[];
    const avgPeak = peaks.reduce((a, b) => a + b, 0) / Math.max(1, peaks.length);
    check("Stream Output level ~ -18 dBFS", peaks.length > 5 && avgPeak > -21 && avgPeak < -15, `${levels.length} updates, avg peak ${avgPeak.toFixed(1)} dBFS`);

    const destEvents = () => events.filter((e) => e.type === "studio.destination_status").map((e) => e.payload.state);
    await waitFor((e) => e.type === "studio.destination_status" && ["RECONNECTING", "FAILED"].includes(e.payload?.state), 30000);
    const destLog = events.filter((e) => e.type === "studio.destination_status");
    check("Twitch destination attempted & reported independently", destLog.length > 0, destEvents().join(" > "));
    check("no destination falsely LIVE with invalid key", !destEvents().includes("LIVE"));
    check("destination errors never contain the key", destLog.every((e) => !JSON.stringify(e.payload).includes("e2einvalidkey")));

    const channel = await api(`/api/v1/channels/e2e_${suffix}`);
    check("SpawniX stays live while destination fails", channel.data?.isLive === true);
    const playback: string | undefined = channel.data?.stream?.playbackUrl;
    check("viewer playback URL has no stream key", Boolean(playback) && !playback!.includes(streamKey), playback);

    // Regression: transcoded ABR playlist is served to viewers.
    let master = "";
    for (let i = 0; i < 20 && !master.includes("#EXT-X-STREAM-INF"); i++) {
      const r = playback ? await fetch(playback).catch(() => null) : null;
      master = r && r.ok ? await r.text() : "";
      if (!master.includes("#EXT-X-STREAM-INF")) await sleep(1000);
    }
    const variants = (master.match(/#EXT-X-STREAM-INF/g) ?? []).length;
    check("HLS master playlist with ABR variants", variants >= 2, `${variants} variants`);

    const chatStatus = await waitFor((e) => e.type === "studio.chat_source_status" && e.payload?.state === "CONNECTED", 20000);
    check(`Twitch chat connected (#${twitchChannel})`, Boolean(chatStatus));
    const chatMsg = await waitFor((e) => e.type === "studio.chat_message" && e.payload?.platform === "twitch", 20000);
    check("Twitch chat message normalized into studio room", Boolean(chatMsg?.payload?.id?.startsWith("twitch:")), chatMsg ? `${chatMsg.payload.displayName}: ${String(chatMsg.payload.text).slice(0, 40)}` : "none (channel may be offline/quiet)");

    const meterProcs = () => Number(execSync(`pgrep -f -- "${streamKey}" | wc -l`).toString().trim());
    check("media jobs running for stream", meterProcs() >= 2, `${meterProcs()} ffmpeg processes reference the ingest`);

    // OBS disconnects.
    publisher.kill("SIGINT");
    const ended = await waitFor((e) => e.type === "stream.ended", 45000);
    check("OBS disconnect -> stream.ended (after grace)", Boolean(ended));
    await sleep(5000);
    check("all studio/transcoder processes cleaned up", meterProcs() === 0, `${meterProcs()} left`);
    const finalDest = await api("/api/v1/studio/destinations", { token });
    const tw = finalDest.data?.find((d: any) => d.platform === "TWITCH");
    check("destination idle after stream end", ["READY", "FAILED"].includes(tw?.status?.state), tw?.status?.state);
    ws.close();
  } finally {
    await prisma.user.delete({ where: { id: userId } }).catch(() => {});
    console.log("cleanup: throwaway creator deleted");
  }

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  await prisma.$disconnect();
  process.exit(failed ? 1 : 0);
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
