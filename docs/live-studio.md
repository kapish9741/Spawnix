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

## 2. Multistreaming (Platform Sync)

- One OBS upload, relayed with `ffmpeg -c copy` (no re-encode), one supervised process per destination.
- Destinations are configured **manually** (server URL + stream key). Keys are AES-256-GCM encrypted with
  `DESTINATION_SECRET` and never returned (only the last 4 characters).
- Ingest URLs are restricted to each platform's known ingest hosts (`DESTINATION_PLATFORM_INFO` in `@repo/common`),
  which blocks pointing a forwarder at internal services.
- States come from the forwarder: `CONNECTING` → `LIVE` (only once the remote server accepts bytes) →
  `RECONNECTING` (bounded exponential backoff, 6 attempts) → `FAILED`. A failing destination never affects
  SpawniX or other destinations. **Retry** restarts a failed destination. Toggling during a broadcast starts or
  stops it within one tick.
- Limits: `MAX_FORWARDERS` per node, `MAX_DESTINATIONS_PER_CREATOR`. All forwarders stop when the stream ends.

**Not implemented yet:** OAuth account connection (fetching keys automatically, setting titles and categories
per platform). Each platform needs a registered developer app:
- YouTube: Google OAuth + YouTube Data API (`liveBroadcasts`/`liveStreams`).
- Twitch: OAuth `channel:read:stream_key`, `channel:manage:broadcast`.
- Kick: OAuth 2.1 + PKCE, `streamkey:read`, `channel:write`.

## 3. Unified chat

- Normalized `UnifiedChatMessage` (see `@repo/common`), with adapters behind `ChatAdapter`
  (`apps/backend/src/modules/studio/chat`). Events: `studio.chat_message`, `studio.chat_deleted`, `studio.chat_source_status`.
- **SpawniX**: the existing channel chat (send + receive).
- **Twitch**: read-only through Twitch's IRC-over-WebSocket with an anonymous login (no credentials). Handles
  PING, RECONNECT, CLEARMSG and CLEARCHAT, dedupes by message id, and uses bounded backoff (8 attempts). Set the
  Twitch channel name in Platform Sync.
- **YouTube**: *unavailable*. Needs a Google OAuth app (`liveChatMessages.streamList`).
- **Kick**: *unavailable*. The official API delivers chat only by webhook (`chat.message.sent`), which needs a
  Kick OAuth app and a public HTTPS endpoint.
- The panel batches renders (every 100 ms), keeps at most 500 messages, pauses auto-scroll while you scroll up,
  and filters by platform.

## 4. Filters & effects

- `EffectSettings` (brightness, contrast, saturation, temperature in −100…100; sepia; preset) is validated by
  zod on the server and saved per creator (`creator_profiles.effectSettings`). Arbitrary filter strings are
  never accepted.
- **Preview**: a CSS filter on the creator's own preview video, labelled "Effect preview · this tab only".
  Viewers don't see it.
- **Apply to broadcast**: through the linked OBS, it creates or updates a `color_filter_v2` ("Color Correction")
  filter named **SpawniX Effects** on the current program scene. That changes the encoded video every platform
  receives. Other scenes are not affected.
- We didn't add a server-side effects pipeline: it would mean re-encoding every rendition (CPU/GPU cost plus
  added latency). Blur, sharpen and vignette need OBS shader plugins and aren't offered.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `DESTINATION_SECRET` | — (required in production) | Encrypts destination stream keys |
| `MAX_FORWARDERS` | 20 | Concurrent outbound FFmpeg processes per node |
| `MAX_DESTINATIONS_PER_CREATOR` | 3 | |
| `MAX_AUDIO_METERS` | 50 | Concurrent meters per node |

OBS: Tools → WebSocket Server Settings → enable, set a password. The studio connects to `ws://127.0.0.1:4455`
by default. The password stays in the browser tab's memory.

## Testing

- `npm run test --workspace=backend`: unit tests plus real-FFmpeg integration tests (meter levels, silence,
  copy forwarding to a local RTMP server, bounded retries, no key in logs).
- `npx tsx apps/backend/scripts/e2e-studio.ts [twitchChannel]`: end-to-end against the running stack: synthetic
  OBS publish → live → meter ≈ −18 dBFS → invalid-key Twitch destination fails in isolation → HLS ABR served →
  real Twitch chat arrives → OBS disconnect → everything cleaned up.
