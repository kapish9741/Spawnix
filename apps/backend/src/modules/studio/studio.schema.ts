import { z } from "zod";
import { DESTINATION_PLATFORMS, EFFECT_PRESETS, EFFECT_RANGE, type DestinationPlatform } from "@repo/common";

export const platformParamsSchema = z.object({
  platform: z
    .string()
    .transform((p) => p.toUpperCase())
    .refine((p): p is DestinationPlatform => (DESTINATION_PLATFORMS as readonly string[]).includes(p), "Unknown platform"),
});

export const destinationUpdateSchema = z
  .object({
    ingestUrl: z.string().trim().min(1).max(300).optional(),
    streamKey: z.string().trim().min(1).max(200).optional(),
    enabled: z.boolean().optional(),
    // Public channel login for read-only unified chat; "" clears it.
    chatChannel: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^([a-z0-9_]{3,25})?$/, "Channel name can only contain letters, numbers and underscores")
      .optional(),
  })
  .strict();

export type DestinationUpdateInput = z.infer<typeof destinationUpdateSchema>;

const effectValue = z.number().int().min(EFFECT_RANGE.min).max(EFFECT_RANGE.max);

export const effectSettingsSchema = z
  .object({
    enabled: z.boolean(),
    preset: z.enum([...(Object.keys(EFFECT_PRESETS) as [string, ...string[]]), "custom"]),
    brightness: effectValue,
    contrast: effectValue,
    saturation: effectValue,
    temperature: effectValue,
    sepia: z.boolean(),
  })
  .strict();
