import { z } from "zod";

export const usernameParamsSchema = z.object({
  username: z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9_.-]+$/),
});

export const liveListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(24),
});
