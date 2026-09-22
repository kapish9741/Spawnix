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
});

const parsed = envSchema.parse(process.env);

export const env = {
  ...parsed,
  allowedCorsOrigins: parsed.CORS_ORIGIN.split(",").map((o) => o.trim()).filter(Boolean),
};
