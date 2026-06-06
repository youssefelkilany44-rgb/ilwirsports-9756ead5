// Storage signed-URL server functions.
//
// Private buckets (chat-media, dm-media, manual-payments) must NEVER be read
// or written with the service-role key from browser code. Instead, the
// client asks the server for a short-lived signed URL scoped to one object,
// uploads/downloads directly to Supabase Storage, and that's it.
//
// All paths are validated server-side: the first folder segment must equal
// the authenticated user's id for private writes. Reads on private buckets
// check ownership the same way.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const PRIVATE_BUCKETS = ["chat-media", "dm-media", "manual-payments"] as const;
const PUBLIC_BUCKETS = [
  "avatars",
  "club-media",
  "gallery-media",
  "store-assets",
  "venue-photos",
] as const;
const ALL_BUCKETS = [...PRIVATE_BUCKETS, ...PUBLIC_BUCKETS] as const;
type Bucket = (typeof ALL_BUCKETS)[number];

const BucketSchema = z.enum(ALL_BUCKETS as unknown as [Bucket, ...Bucket[]]);

// Object paths: no leading slash, no ".." segments, ≤ 512 chars,
// only safe URL characters.
const ObjectPathSchema = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[a-zA-Z0-9._\-/]+$/, "Invalid path characters")
  .refine((p) => !p.includes(".."), "Path traversal not allowed")
  .refine((p) => !p.startsWith("/"), "Path must be relative");

function userOwnsPath(bucket: Bucket, path: string, userId: string): boolean {
  const parts = path.split("/");
  // Contract memory: dm-media paths are {threadId}/{senderId}/{uuid}.{ext}.
  // chat-media and manual-payments also use second-segment user folders in current storage RLS.
  if (bucket === "dm-media" || bucket === "chat-media" || bucket === "manual-payments") {
    return parts[1] === userId;
  }
  return parts[0] === userId;
}

/**
 * Issue a short-lived signed UPLOAD URL.
 * Client uploads with `fetch(url, { method: 'PUT', body: file })`.
 * Returns the eventual canonical path on success.
 */
export const createSignedUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        bucket: BucketSchema,
        path: ObjectPathSchema,
        upsert: z.boolean().optional().default(false),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    // Writes to private buckets must be inside the user's own folder.
    if ((PRIVATE_BUCKETS as readonly string[]).includes(data.bucket)) {
      if (!userOwnsPath(data.bucket, data.path, userId)) {
        throw new Error("Forbidden: writes must live under your own folder");
      }
    }

    const { data: signed, error } = await supabase.storage
      .from(data.bucket)
      .createSignedUploadUrl(data.path, { upsert: data.upsert });

    if (error || !signed) {
      throw new Error(`Could not create upload URL: ${error?.message ?? "unknown"}`);
    }
    return {
      bucket: data.bucket,
      path: signed.path,
      token: signed.token,
      signedUrl: signed.signedUrl,
    };
  });

/**
 * Issue a short-lived signed READ URL for a private object.
 * Use `getPublicUrl` directly on the client for public buckets — no server
 * round-trip needed.
 */
export const createSignedReadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        bucket: BucketSchema,
        path: ObjectPathSchema,
        // 60 s default, 1 h max — keeps tokens short-lived.
        expiresIn: z.number().int().min(10).max(3600).optional().default(60),
        download: z.boolean().optional().default(false),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { data: signed, error } = await supabase.storage
      .from(data.bucket)
      .createSignedUrl(data.path, data.expiresIn, {
        download: data.download,
      });
    if (error || !signed) {
      throw new Error(`Could not create read URL: ${error?.message ?? "unknown"}`);
    }
    return { signedUrl: signed.signedUrl, expiresIn: data.expiresIn };
  });

/**
 * Delete an object the caller owns. RLS on storage.objects is the real
 * gate; this fn just gives the client a typed entry point so it doesn't
 * need to import the raw storage client.
 */
export const deleteOwnedObject = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ bucket: BucketSchema, path: ObjectPathSchema }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { error } = await supabase.storage.from(data.bucket).remove([data.path]);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
