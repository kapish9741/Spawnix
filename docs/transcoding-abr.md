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

