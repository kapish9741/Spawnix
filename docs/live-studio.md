# Live Studio: audio monitor, multistreaming, unified chat, effects

The Live Studio (`/studio/live`, `CreatorStudio`) is the creator's control room. This page explains
what each capability measures or controls, and where its limits are.

## Architecture

```
OBS ──RTMP──▶ nginx :1935 ──▶ MediaMTX (live/<streamKey>)
                                   │  (read by local FFmpeg processes only)
           ┌───────────────────────┼─────────────────────────────┐
           ▼                       ▼                             ▼
   Transcoder (ABR HLS)    Audio meter (audio-only)     Forwarders (-c copy)
   /streams/<id>/...       astats → studio.audio_levels  → YouTube / Twitch / Kick

Ingest monitor (leader API node, every 3 s) reconciles: live channels ⇄ media jobs ⇄ chat adapters
Realtime: backend → Redis bus → ws-backend → creator-only room  studio:<creatorUserId>
Browser ──ws://127.0.0.1:4455──▶ local OBS (obs-websocket v5): per-source meters + effect filter
```

- Media never flows through the REST API or the WebSocket server.
- Studio media jobs (meter, forwarders, chat adapters) run only on the ingest-monitor leader. They are
  desired-state reconciled on every tick, so they survive restarts and pick up destination changes made
  through any API node. Losing leadership stops them on that node.
- `studio:<userId>` rooms can only be joined by that user (`ws-backend` authorizes the join), don't
  count as viewers, and don't accept chat.

## 1. Audio monitor (read-only)

| Row | Source | Accuracy |
|---|---|---|
| **Stream Output (mixed)** | Server: an audio-only FFmpeg reads the ingest, `astats` every 100 ms, published at 5 Hz | The real program audio viewers hear. RTMP carries one mixed track, so it **cannot** be split into mic/game. |
| OBS source rows (named as in OBS) | Browser: obs-websocket `InputVolumeMeters` (50 ms) | Per-source pre-mix levels. Only when the creator links OBS. |

States: Signal detected · Low signal · Silence · *n*s (after a 3 s grace) · Disconnected (no updates for 2.5 s) ·
No audio track · Monitoring unavailable. Thresholds are props (`silenceDb` −50, `lowDb` −30, `silenceGraceMs`,
`staleAfterMs`). Meters animate in one `requestAnimationFrame` loop that writes straight to the DOM (no React
re-renders). Nothing changes any volume, and the browser never asks for microphone permission.

