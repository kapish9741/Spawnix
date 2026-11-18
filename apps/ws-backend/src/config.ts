import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();
dotenv.config({ path: path.resolve(process.cwd(), "../../.env") });

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  HOST: z.string().default("0.0.0.0"),
  REDIS_URL: z.string().min(1).default("redis://127.0.0.1:6379"),
  JWT_ISSUER: z.string().url().default("http://localhost:5002"),
  JWT_AUDIENCE: z.string().min(1).default("spawnix"),
  JWT_SECRET: z.string().min(32).default("spawnix_super_secret_jwt_key_at_least_32_characters_long"),
  ALLOWED_ORIGINS: z.string().min(1).default("http://localhost:3000,http://localhost:3001,http://localhost:3002,http://localhost,http://localhost:8088"),
  MAX_CONNECTIONS_PER_IP: z.coerce.number().int().positive().default(20),
  MAX_CONNECTIONS_PER_USER: z.coerce.number().int().positive().default(5),
  MAX_MESSAGE_BYTES: z.coerce.number().int().positive().default(16384),
  CHAT_RATE_LIMIT_COUNT: z.coerce.number().int().positive().default(5),
  CHAT_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(10000),

  HEARTBEAT_INTERVAL_MS: z.coerce.number().int().positive().default(30000),
  CLIENT_TIMEOUT_MS: z.coerce.number().int().positive().default(90000),
  LOG_LEVEL: z.string().default("info")
});

const rawEnv = {
  ...process.env,
  PORT: process.env.WS_PORT || 8080,
};

const parsed = envSchema.parse(rawEnv);

export const config = {
  ...parsed,
  allowedOrigins: new Set(
    parsed.ALLOWED_ORIGINS.split(",").map((x) => x.trim()).filter(Boolean)
  )
};
