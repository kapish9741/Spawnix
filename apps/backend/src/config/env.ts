import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(5002),
  HOST: z.string().default("0.0.0.0"),
  DATABASE_URL: z.string().min(1).default("postgresql://spawnix:spawnix_password@localhost:5432/spawnix?schema=public"),
  REDIS_URL: z.string().min(1).default("redis://127.0.0.1:6379"),
  JWT_SECRET: z.string().min(32).default("spawnix_super_secret_jwt_key_at_least_32_characters_long"),
  JWT_REFRESH_SECRET: z.string().min(32).default("spawnix_super_secret_refresh_jwt_key_32_characters_min"),
  JWT_ISSUER: z.string().default("http://localhost:5002"),
  JWT_AUDIENCE: z.string().default("spawnix"),
  JWT_ACCESS_EXPIRATION_SECONDS: z.coerce.number().default(86400), // 24 hours in dev
  JWT_REFRESH_EXPIRATION_SECONDS: z.coerce.number().default(604800), // 7 days
  CORS_ORIGIN: z.string().default("http://localhost:3000,http://localhost:3001,http://localhost:3002,http://localhost,http://localhost:8088"),
  RTMP_SERVER_URL: z.string().default("rtmp://localhost:1935/live"),
  RTMP_PORT: z.coerce.number().int().min(1).max(65535).default(1935),
  HLS_SERVER_URL: z.string().default("http://localhost:8888/live"),
  WEBRTC_SERVER_URL: z.string().default("http://localhost:8889/live"),
  FFMPEG_PATH: z.string().default("ffmpeg"),
  FFPROBE_PATH: z.string().default("ffprobe"),
  STREAMS_DIR: z.string().default(path.resolve(process.cwd(), "data/streams")),
  HLS_SEGMENT_DURATION: z.coerce.number().min(1).max(10).default(3),
  HLS_LIST_SIZE: z.coerce.number().min(3).max(20).default(5),
  PUBLIC_STREAM_BASE_URL: z.string().default("http://localhost:5002/streams"),
  MEDIAMTX_API_URL: z.string().default("http://127.0.0.1:9997"),
  INGEST_POLL_INTERVAL_MS: z.coerce.number().int().min(500).default(3000),
  // OBS reconnects after network blips; don't end the stream until the signal is gone this long.
  INGEST_DISCONNECT_GRACE_MS: z.coerce.number().int().min(0).default(15000),
  // After a creator ends a stream from the dashboard, reject OBS auto-reconnects for this long.
  MANUAL_END_PUBLISH_BLOCK_SECONDS: z.coerce.number().int().min(0).default(300),
  // Write-behind: how often buffered XP deltas are written to Postgres.
  XP_FLUSH_INTERVAL_MS: z.coerce.number().int().min(250).max(60000).default(2000),
  // Leaderboard top-3 change detection / broadcast cadence.
  LEADERBOARD_TOP3_INTERVAL_MS: z.coerce.number().int().min(250).default(1000),
  MAX_AUDIO_METERS: z.coerce.number().int().min(0).default(50),
  // Hard cap on concurrent outbound multistream FFmpeg processes on this node.
  MAX_FORWARDERS: z.coerce.number().int().min(0).default(20),
  MAX_DESTINATIONS_PER_CREATOR: z.coerce.number().int().min(1).max(10).default(3),
  // Encrypts third-party destination stream keys at rest. Falls back to JWT_SECRET in development.
  DESTINATION_SECRET: z.string().min(32).optional(),
  INGEST_MONITOR_ENABLED: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),
  // Record each live stream (stream copy, no re-encode) so it can be replayed as a VOD and clipped.
  VOD_RECORDING_ENABLED: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),
  VOD_SEGMENT_SECONDS: z.coerce.number().int().min(2).max(10).default(4),
  // Concurrent clip renders (ffmpeg stream copy) per API node.
  MAX_CLIP_JOBS: z.coerce.number().int().min(1).max(16).default(3),
  // Which proxies may set X-Forwarded-For (Express "trust proxy"). The default trusts only private-network
  // proxies (Docker, k8s, a local nginx), so clients can't spoof their IP to dodge rate limits.
  TRUST_PROXY: z.string().default("loopback, linklocal, uniquelocal"),
});

const parsed = envSchema.parse(process.env);

export const env = {
  ...parsed,
  allowedCorsOrigins: parsed.CORS_ORIGIN.split(",").map((o) => o.trim()).filter(Boolean),
};
