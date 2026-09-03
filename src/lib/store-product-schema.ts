/**
 * Input schema for product create/update (upsertProduct). Extracted to a
 * pure module (no server-only imports) so it can be unit-tested directly and
 * reused by any product-add path — manual admin, MCP, or importer.
 *
 * The non-obvious guards this locks:
 *  - price_cents is a non-negative integer (no floats / negative prices),
 *  - currency is exactly 3 chars (ISO 4217), defaulting to MYR,
 *  - pillars is .strict() → rejects any non-canonical pillar key,
 *  - faq <= 12 entries, spin_frames <= 72 URLs.
 */
import { z } from "zod";

export const ALLOWED_STORE_CURRENCIES = ["MYR", "SGD", "USD"] as const;
export type AllowedStoreCurrency = (typeof ALLOWED_STORE_CURRENCIES)[number];

export const productSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().min(1).max(200),
  slug: z.string().min(1).max(120),
  description: z.string().max(5000).nullable().optional(),
  price_cents: z.number().int().min(0),
  currency: z
    .string()
    .transform((s) => s.trim().toUpperCase())
    .refine(
      (c): c is AllowedStoreCurrency => (ALLOWED_STORE_CURRENCIES as readonly string[]).includes(c),
      { message: `Invalid currency. Allowed currencies: ${ALLOWED_STORE_CURRENCIES.join(", ")}` },
    )
    .default("MYR"),
  is_active: z.boolean().optional(),
  product_kind: z.enum(["physical", "power_up"]).optional(),
  validation_intent: z.enum(["edit", "publish"]).optional(),
  club_id: z.string().uuid().nullable().optional(),
  collection_id: z.string().uuid().nullable().optional(),
  spin_frames: z.array(z.string().url()).max(72).nullable().optional(),
  video_url: z.string().url().nullable().optional(),
  video_poster_url: z.string().url().nullable().optional(),
  video_aspect: z.number().positive().max(10).nullable().optional(),
  video_width: z.number().int().positive().max(8192).nullable().optional(),
  video_height: z.number().int().positive().max(8192).nullable().optional(),
  primary_media: z.enum(["image", "video"]).optional(),
  metadata: z.record(z.any()).nullable().optional(),
  faq: z
    .array(z.object({ q: z.string().min(1).max(300), a: z.string().min(1).max(1200) }))
    .max(12)
    .nullable()
    .optional(),
  pillars: z
    .object({
      iman: z.string().max(400).nullable().optional(),
      leadership: z.string().max(400).nullable().optional(),
      workrate: z.string().max(400).nullable().optional(),
      ikhlas: z.string().max(400).nullable().optional(),
      respect: z.string().max(400).nullable().optional(),
    })
    .strict() // reject non-canonical pillar keys (server-side guarantee)
    .nullable()
    .optional(),
});

export type ProductInput = z.infer<typeof productSchema>;
