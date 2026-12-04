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

