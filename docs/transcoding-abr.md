# SpawniX — Adaptive Bitrate Streaming (ABR) & Live Transcoding Architecture

This document details the production-ready Adaptive Bitrate Streaming (ABR) and live multi-variant transcoding pipeline for SpawniX.

---

## 1. End-to-End Architecture Overview

```
                  OBS / Streaming Client
                             │
                             │ RTMP Ingest (e.g. 1080p @ 60fps)
                             ▼
                  ┌──────────────────────┐
                  │    RTMP Server       │
                  │     (MediaMTX)       │
                  └──────────┬───────────┘
                             │
                  rtmp://localhost:1935/live/:streamKey
                             │
                             ▼
                  ┌──────────────────────┐
                  │  Transcoding Layer   │
                  │   (FFmpeg Engine)    │
                  └──────────┬───────────┘
                             │
         ┌───────────────────┼───────────────────┐
         ▼                   ▼                   ▼
    1080p Profile       720p Profile        480p Profile        360p Profile
 (1920x1080 @ 60fps) (1280x720 @ 60fps)  (854x480 @ 30fps)   (640x360 @ 30fps)
   video: 6000 kbps    video: 3000 kbps    video: 1500 kbps    video: 800 kbps
   audio: 160 kbps     audio: 128 kbps     audio: 128 kbps     audio: 96 kbps
         │                   │                   │                   │
         ▼                   ▼                   ▼                   ▼
   1080p/index.m3u8    720p/index.m3u8     480p/index.m3u8     360p/index.m3u8
   + .ts segments      + .ts segments      + .ts segments      + .ts segments
         │                   │                   │                   │
         └───────────────────┼───────────────────┘
                             │
                             ▼
                  ┌──────────────────────┐
                  │  Master Playlist     │
                  │   (master.m3u8)      │
                  └──────────┬───────────┘
                             │
                             ▼
                  ┌──────────────────────┐
                  │   SpawniX Player     │
                  │      (Hls.js)        │
                  └──────────┬───────────┘
                             │
                   ┌─────────┴─────────┐
                   │                   │
                   ▼                   ▼
              AUTO Mode           MANUAL Mode
             (Native ABR)      (User Selection:
                              1080p / 720p / etc.)
```

---

## 2. Ingest & Transcoding Flow

### 1. OBS → RTMP Ingest
- Broadcasters stream via OBS or any RTMP client to:
  - **Server URL:** `rtmp://localhost:1935/live`
  - **Stream Key:** Stream key generated upon stream creation (e.g., `sk_live_...`).
- Codec: H.264 video with AAC audio.

### 2. RTMP Ingest Server (MediaMTX)
- MediaMTX receives the incoming RTMP stream on port 1935.
- It exposes the raw RTMP stream locally for internal processing at `rtmp://localhost:1935/live/:streamKey`.

### 3. Source Quality Probing & Dynamic Profile Determination
- Before transcoding, the source stream is inspected using `ffprobe` (via `probeSourceStream` in `apps/backend/src/modules/transcoder/transcoder.probe.ts`).
- We detect:
  - `sourceWidth`
  - `sourceHeight`
  - `sourceFps`
  - `sourceVideoCodec`
  - `sourceAudioCodec`
  - `sourceBitrate`
- **Strict No-Upscaling Rule (`determineEligibleProfiles`):**
  - If a creator streams at `1280x720`, only `720p`, `480p`, and `360p` variants are created. The system **never** attempts to upscale to `1080p`.
  - If a creator streams at `854x480`, only `480p` and `360p` are generated.
  - Source frame rate is preserved up to each profile's configured maximum without artificial frame interpolation.

### 4. FFmpeg Live Transcoding
- The `TranscodingJob` executes **once per active live stream** (out of the API request lifecycle).
- All viewers consume the same HLS playlist and segments; there is no per-viewer transcoding overhead.
- FFmpeg decodes the input once and generates all eligible variants simultaneously using `-filter_complex`:
  ```bash
  ffmpeg -y -nostdin -fflags +nobuffer+genpts -flags low_delay \
    -i rtmp://localhost:1935/live/<streamKey> \
    -filter_complex "[0:v]split=4[v1][v2][v3][v4]; \
      [v1]scale=w=1920:h=1080:force_original_aspect_ratio=decrease[out1]; \
      [v2]scale=w=1280:h=720:force_original_aspect_ratio=decrease[out2]; \
      [v3]scale=w=854:h=480:force_original_aspect_ratio=decrease[out3]; \
      [v4]scale=w=640:h=360:force_original_aspect_ratio=decrease[out4]" \
    -map "[out1]" -c:v:0 libx264 -b:v:0 6000k -maxrate:v:0 6000k -bufsize:v:0 12000k -r:v:0 60 -g:v:0 120 -keyint_min:v:0 120 -sc_threshold:v:0 0 ...
  ```
- **GOP & Keyframe Alignment:**
  - Keyframe intervals are strictly locked across all variants (`-g`, `-keyint_min`, `-sc_threshold 0`) based on segment duration and FPS.
  - Aligned keyframes guarantee glitch-free, seamless variant switching in the player.

### 5. HLS Master Playlist (`master.m3u8`)
- The pipeline writes an isolated directory structure for each stream:
  ```
  data/streams/{streamId}/
  ├── master.m3u8
  ├── 1080p/
  │   ├── index.m3u8
  │   ├── segment00001.ts
  │   └── segment00002.ts
  ├── 720p/
  │   ├── index.m3u8
  │   └── segment00001.ts
  ├── 480p/
  └── 360p/
  ```
- Compliant master playlist references each variant:
  ```m3u8
  #EXTM3U
  #EXT-X-VERSION:3
  #EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080,FRAME-RATE=60.000,CODECS="avc1.64002a,mp4a.40.2",NAME="1080p"
  1080p/index.m3u8
  #EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720,FRAME-RATE=60.000,CODECS="avc1.4d401f,mp4a.40.2",NAME="720p"
  720p/index.m3u8
  #EXT-X-STREAM-INF:BANDWIDTH=1500000,RESOLUTION=854x480,FRAME-RATE=30.000,CODECS="avc1.4d401f,mp4a.40.2",NAME="480p"
  480p/index.m3u8
  #EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,FRAME-RATE=30.000,CODECS="avc1.4d401f,mp4a.40.2",NAME="360p"
  360p/index.m3u8
  ```

---

## 3. Player Integration & Adaptive Bitrate Selection

The SpawniX player (`LiveVideoPlayer.tsx` and `WatchPartyView.tsx`) utilizes Hls.js to consume `master.m3u8`.

### Auto Mode (Standard ABR)
- When the viewer selects **Auto**, `hls.currentLevel = -1`.
- The native Hls.js ABR controller continuously monitors:
  - Bandwidth measurements (download speed of `.ts` chunks)
  - Buffer length & health
  - Dropped frames
- If network conditions deteriorate: `1080p → 720p → 480p`.
- When bandwidth recovers: `480p → 720p → 1080p`.
- Transitions take place seamlessly at the next segment boundary without interrupting playback or buffering unnecessarily.

### Manual Quality Selection
- The player displays available resolutions (e.g. `⚙ Auto (1080p)`, `1080p`, `720p`, `480p`, `360p`).
- Qualities not generated for the stream (e.g. 1080p for a 720p broadcast) are **hidden** from the UI.
- When selecting a manual variant (e.g., `720p`), `hls.currentLevel` is set to the level index.
- Playback continues seamlessly without reloading or restarting the stream.

---

## 4. Lifecycle & Process Management

### Stream Start Flow
1. Broadcaster starts OBS; RTMP connection established.
2. Broadcaster triggers `goLive` or backend detects RTMP ingest.
3. `TranscoderService.startTranscoding(streamId, streamKey)` is triggered.
4. Source is probed via `ffprobe` to determine input resolution.
5. Eligible profiles are computed (no upscaling).
6. FFmpeg spawned with sanitized argument array (`spawn("ffmpeg", args)`).
7. Poller verifies `master.m3u8` and initial variant playlists are populated.
8. Status transitions: `STARTING` → `RUNNING` → `READY`.
9. `TRANSCODING_READY` event broadcasted via WebSocket; stream marked `READY` in database.

### Stream Stop & Cleanup Flow
1. Broadcaster disconnects or clicks End Stream.
2. `TranscoderService.stopTranscoding(streamId)` is invoked.
3. Process gracefully terminated (`SIGTERM`, followed by `SIGKILL` timeout fallback).
4. Old `.ts` segments and manifests are removed by the storage driver.
5. Stream status marked `OFFLINE`; WebSocket event `TRANSCODING_STOPPED` sent to viewers.
6. Zero zombie FFmpeg processes remain.

### Crash Detection & Exponential Backoff Retries
- If FFmpeg exits unexpectedly, `onProcessExit` logs stderr and calculates exponential backoff:
  $$\text{delay} = \min(2000 \times 2^{\text{retryCount}}, 30000) \text{ ms}$$
- Capped at `maxRetries = 3` to prevent infinite restart loops.

---

## 5. Security & Isolation

1. **No Shell Injections:**
   - FFmpeg commands are never constructed via string concatenation (`exec("ffmpeg " + ...)` is strictly avoided).
   - Node `child_process.spawn("ffmpeg", argsArray)` is used with explicit argument arrays.
2. **Input Sanitization:**
   - `streamId` is validated to match `^[a-zA-Z0-9_-]+$`, preventing path traversal (`../`, `/`).
   - RTMP URLs are strictly validated to allow only compliant `rtmp://` endpoints.
3. **Directory Isolation:**
   - Every stream has its own isolated directory `data/streams/{streamId}/`.
   - Stream A cannot overwrite or access Stream B's playlist, segments, or process.

---

## 6. Local Development & Running

### Prerequisites
- **FFmpeg & FFprobe:** Installed and accessible in `$PATH` or configured via `.env`:
  ```bash
  # macOS
  brew install ffmpeg

  # Ubuntu / Debian
  sudo apt-get update && sudo apt-get install -y ffmpeg
  ```
- **Docker Compose:** MediaMTX, Redis, PostgreSQL running:
  ```bash
  docker compose up -d
  ```

### Environment Variables
Configure in `apps/backend/.env` or root `.env`:
```env
FFMPEG_PATH=/opt/homebrew/bin/ffmpeg
FFPROBE_PATH=/opt/homebrew/bin/ffprobe
STREAMS_DIR=./data/streams
RTMP_SERVER_URL=rtmp://localhost:1935/live
HLS_SEGMENT_DURATION=2
HLS_LIST_SIZE=6
PUBLIC_STREAM_BASE_URL=http://localhost:5001
```

### Running the Services
1. **Start all services (Dev):**
   ```bash
   npm run dev
   ```
2. **Run Standalone Transcoder Worker:**
   ```bash
   npm run transcoder
   ```
3. **Run Unit Tests:**
   ```bash
   npm run test --workspace=backend
   ```
4. **Run Monorepo Typecheck:**
   ```bash
   npx turbo run check-types
   ```

---

## 7. Troubleshooting Guide

| Issue | Cause | Resolution |
| :--- | :--- | :--- |
| `Transcoding failed: ffprobe timeout` | Streamer hasn't started sending video data to RTMP server. | Verify OBS is connected to `rtmp://localhost:1935/live` with the active stream key. |
| `Quality 1080p missing in player` | Source stream is 720p or lower. | Expected behavior: SpawniX strictly forbids upscaling lower resolution streams. Stream in 1080p from OBS to generate 1080p. |
| `Player shows 404 on master.m3u8` | Stream just started and initial segments are still generating. | The backend automatically delays `READY` state until `master.m3u8` is written. Wait 2–3 seconds for first segments. |
| `High CPU usage during stream` | Multi-profile software encoding. | Adjust `STREAM_PROFILES` bitrates or tune `-preset veryfast` in `transcoder.process.ts`. |
| `HLS disk space growing` | Segments not being cleaned up. | FFmpeg `-hls_flags delete_segments` automatically prunes older `.ts` files, and `cleanupStream` clears the folder when stream ends. |
