# SpawniX — Next-Gen Live Streaming Platform

SpawniX is a modern, high-performance live-streaming platform featuring real-time chat, virtual predictions, watch parties with voice chat, user XP/levels, and production-grade **Adaptive Bitrate Streaming (ABR) with live multi-variant transcoding**.

---

## ⚡ Core Streaming Architecture

- **OBS / Ingest:** RTMP to MediaMTX on port `1935`.
- **Live Transcoder:** Multi-profile FFmpeg engine generating `1080p`, `720p`, `480p`, and `360p` variants with aligned keyframes.
- **HLS Master Manifest:** Unified `master.m3u8` served with low-latency segment pruning (`delete_segments`).
- **Player & ABR:** Modern video player powered by Hls.js with seamless Auto ABR bandwidth switching and manual quality override.
- **Real-Time WebSockets:** Redis pub/sub backed live chat, watch party synchronization, audio voice chat, and transcoding state events.

📖 **Detailed Documentation:** See [docs/transcoding-abr.md](docs/transcoding-abr.md) for architecture diagrams, bitrate ladders, process isolation, and troubleshooting, [docs/live-studio.md](docs/live-studio.md) for the Live Studio, and [docs/leaderboard.md](docs/leaderboard.md) for the Redis-backed XP leaderboard.

---

## 🚀 Quick Start

### 1. Prerequisites
- Node.js >= 18
- Docker & Docker Compose
- FFmpeg & FFprobe (`brew install ffmpeg` or `apt-get install ffmpeg`)

### 2. Start Infrastructure
```bash
docker compose up -d
```

### 3. Install & Push Database
```bash
npm install
npm run db:push
```

### 4. Run Development Stack
```bash
npm run dev
```

### 5. Run Standalone Transcoding Worker
```bash
npm run transcoder
```

### 6. Run Test Suite
```bash
npm run test --workspace=backend
npx turbo run check-types
```
