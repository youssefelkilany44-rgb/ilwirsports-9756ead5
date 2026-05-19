/**
 * Server functions backing ILWIR's vanity URL system.
 *
 *   resolveSessionSlug — `/session/<slug>` → session id (for redirect)
 *   resolveUserHandle  — `/u/<handle>` → user id
 *   claimSessionSlug   — host-only vanity slug claim (collision + reserved-safe)
 *
 * RLS already restricts which sessions a user can see; these just look up
 * the underlying row by its premium slug.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SLUG_REGEX, RESERVED_SLUGS, uniqueSlugFrom } from "@/lib/slug";

const SlugInput = z.object({
  slug: z.string().trim().toLowerCase().min(3).max(48).regex(SLUG_REGEX),
});

const HandleInput = z.object({
  handle: z.string().trim().toLowerCase().min(2).max(32)
    .regex(/^[a-z0-9_]+$/, "Letters, numbers, underscores only"),
});

export const resolveSessionSlug = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => SlugInput.parse(d))
  .handler(async ({ data }) => {
    const { data: row } = await supabaseAdmin
      .from("sessions")
      .select("id, slug, title")
      .ilike("slug", data.slug)
      .maybeSingle();
    if (!row) return { id: null as string | null, slug: data.slug, title: null as string | null };
    return { id: row.id as string, slug: row.slug as string, title: row.title as string | null };
  });

export const resolveUserHandle = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => HandleInput.parse(d))
  .handler(async ({ data }) => {
    const { data: row } = await supabaseAdmin
      .from("profiles")
      .select("id, username, display_name")
      .ilike("username", data.handle)
      .maybeSingle();
    if (!row) return { id: null as string | null, handle: data.handle };
    return {
      id: row.id as string,
      handle: row.username as string,
      displayName: (row.display_name as string | null) ?? null,
    };
  });

const ClaimInput = z.object({
  sessionId: z.string().uuid(),
  desiredSlug: z.string().trim().toLowerCase().min(3).max(48).regex(SLUG_REGEX).optional(),
  fallbackTitle: z.string().min(1).max(200).optional(),
});

export const claimSessionSlug = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => ClaimInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // RLS check: only host can update.
    const { data: session, error: sErr } = await supabase
      .from("sessions")
      .select("id, host_id, slug, title")
      .eq("id", data.sessionId)
      .maybeSingle();
    if (sErr || !session) return { ok: false as const, error: "not_found" as const };
    if (session.host_id !== userId) return { ok: false as const, error: "forbidden" as const };

    // Either accept the desired slug (after reserved check) or auto-generate.
    const exists = async (candidate: string): Promise<boolean> => {
      if (candidate === session.slug) return false;
      const { data: hit } = await supabaseAdmin
        .from("sessions")
        .select("id")
        .ilike("slug", candidate)
        .neq("id", session.id)
        .maybeSingle();
      return !!hit;
    };

    let nextSlug: string;
    if (data.desiredSlug) {
      if (RESERVED_SLUGS.has(data.desiredSlug)) {
        return { ok: false as const, error: "reserved" as const };
      }
      if (await exists(data.desiredSlug)) {
        return { ok: false as const, error: "taken" as const };
      }
      nextSlug = data.desiredSlug;
    } else {
      const title = data.fallbackTitle ?? session.title ?? "session";
      nextSlug = await uniqueSlugFrom(title, exists);
    }

    const { error: upErr } = await supabase
      .from("sessions")
      .update({ slug: nextSlug, slug_updated_at: new Date().toISOString() } as never)
      .eq("id", session.id);
    if (upErr) return { ok: false as const, error: "write_failed" as const };
    return { ok: true as const, slug: nextSlug };
  });
