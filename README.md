# SpawniX — Live Streaming Platform

SpawniX is a full-stack live-streaming platform: stream from OBS, watch in adaptive bitrate, chat in real time, predict outcomes with virtual points, host watch parties with voice, and climb an XP leaderboard. Every broadcast is recorded for replay, and viewers can clip the best moments.

---

## Features

**Streaming**
- RTMP ingest from OBS through MediaMTX, with automatic go-live / offline detection.
- Live FFmpeg transcoding to `1080p`, `720p`, `480p` and `360p` with aligned keyframes and a unified HLS `master.m3u8`.
- Hls.js player with auto ABR, manual quality override and picture-in-picture.
- **VODs** — each broadcast is recorded alongside the live ladder and becomes a past broadcast when the stream ends.
- **Clips** — viewers cut 15, 30 or 60 second clips from a live stream, served as MP4.

**Community**
- Real-time chat over WebSockets, fanned out across nodes with Redis pub/sub.
- **Moderation** — channel owners appoint moderators; mods can delete messages, time out and ban users, with an audit log in Studio.
- **Super chats** paid in virtual points, highlighted in chat and in the creator's Studio.
- **Predictions** — viewers stake points on outcomes; payouts settle atomically.
- **Watch parties** with host-controlled playback sync and voice chat.
- Following, a "Following" row on the home page, and in-app **notifications** (go-live, new follower, super chat, prediction result).
- XP and levels from watching and chatting, with a Redis-backed leaderboard.

**Creator Studio**
- Stream key management, OBS setup and OBS WebSocket bridge.
- Live monitor: preview, audio meters, stream health and unified chat (including Twitch chat).
- Multistreaming to external destinations with encrypted stream keys.
- Analytics, past streams and moderation settings.

**Interface**
- Apple Liquid Glass-inspired UI with light and dark themes, respecting `prefers-contrast`, `prefers-reduced-transparency` and `prefers-reduced-motion`.
- Floating tab bar on mobile.

**Platform**
- JWT access + refresh tokens, Helmet security headers and Redis-backed rate limiting.
- Prisma migrations, integration tests on the money paths, and GitHub Actions CI.

---

## Architecture

```
OBS ──RTMP──▶ nginx (1935) ──▶ MediaMTX ──▶ FFmpeg transcoder ──▶ HLS ladder + VOD recording
                                                                     │
Next.js web (3002) ◀──REST── Express API (5002) ◀──▶ PostgreSQL     ▼
        ▲                         │                            /streams/... (HLS, VODs, clips)
        └────WebSocket──── ws-backend (8080) ◀──▶ Redis (pub/sub, XP, rate limits)
```

| Path | What it is |
| --- | --- |
| `apps/web` | Next.js 14 front end (viewer pages, Studio) |
| `apps/backend` | Express REST API, ingest monitor, transcoder, VODs and clips |
| `apps/ws-backend` | WebSocket server: chat, moderation, presence, watch parties, voice signalling |
| `packages/db` | Prisma schema, migrations and client |
| `packages/common` | Shared DTOs, constants and helpers |
| `packages/backend_common` | Shared backend utilities |
| `packages/xp-engine` | Redis XP accumulation, flusher and leaderboard |
| `infrastructure/` | MediaMTX and nginx config |

Deeper docs: [transcoding & ABR](docs/transcoding-abr.md) · [Live Studio](docs/live-studio.md) · [XP leaderboard](docs/leaderboard.md)

---

## Getting started

### Prerequisites
- Node.js 18+
- Docker and Docker Compose
- FFmpeg and FFprobe (`brew install ffmpeg` or `apt-get install ffmpeg`)

### 1. Configure
```bash
cp .env.example .env
```
The defaults work locally. In production set real `JWT_SECRET`, `JWT_REFRESH_SECRET` and `DESTINATION_SECRET` values.

### 2. Start infrastructure
```bash
docker compose up -d   # Postgres, Redis, MediaMTX, nginx
```

### 3. Install and migrate
```bash
npm install
npm run db:deploy      # apply Prisma migrations
```
While changing the schema, use `npm run db:migrate` to create a new migration.

### 4. Run
```bash
npm run dev            # web on :3002, API on :5002, WebSocket on :8080
npm run transcoder     # optional: standalone transcoding worker
```

### 5. Go live
In Studio, copy your stream key and point OBS at `rtmp://localhost:1935` with that key. The channel goes live automatically when OBS connects.

---

## Configuration

All settings live in `.env` (see `.env.example`). Notable ones:

| Variable | Default | Purpose |
| --- | --- | --- |
| `VOD_RECORDING_ENABLED` | `true` | Record each broadcast for replay |
| `VOD_SEGMENT_SECONDS` | `4` | VOD segment length |
| `MAX_CLIP_JOBS` | `3` | Concurrent clip encodes |
| `TRUST_PROXY` | `loopback, linklocal, uniquelocal` | Which proxies Express trusts for client IPs (rate limiting) |
| `MAX_DESTINATIONS_PER_CREATOR` | `3` | Multistream destinations per creator |
| `INGEST_DISCONNECT_GRACE_MS` | `15000` | Keep a stream live through brief OBS reconnects |

---

## Testing

```bash
npm run check-types    # type-check every workspace
npm test -w backend    # backend tests (needs Postgres and Redis running)
```

CI (`.github/workflows/ci.yml`) runs the type-check, verifies migrations match the schema, applies them and runs the test suite against Postgres and Redis on every push and pull request.

> **Existing databases:** if your database was created with `db:push` before migrations existed, mark the baseline as applied once before deploying:
> `npx prisma migrate resolve --applied 0_init` (run in `packages/db`).
