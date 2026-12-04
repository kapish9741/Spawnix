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

