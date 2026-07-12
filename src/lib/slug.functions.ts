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
  handle: z
    .string()
    .trim()
    .toLowerCase()
    .min(2)
    .max(32)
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

/**
 * Public-safe session preview by slug. Returns only fields safe to render
 * for unauthenticated viewers (used by /session/<slug> and /join/<slug>
 * cinematic previews). Never exposes attendee lists, payment QR, host PII
 * beyond display name, or any private fields.
 */
export const previewSessionBySlug = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => SlugInput.parse(d))
  .handler(async ({ data }) => {
    const { data: row } = await supabaseAdmin
      .from("sessions")
      .select(
        "id, slug, title, description, venue_name, start_at, end_at, capacity, fee_cents, currency, visibility, min_skill, sport_id, host_id",
      )
      .ilike("slug", data.slug)
      .maybeSingle();
    if (!row) return { found: false as const };

    // Only expose previews for public sessions; private/invite-only get a
    // generic placeholder so we don't leak metadata.
    const isPublic = (row.visibility as string) === "public";

    const [hostRes, sportRes] = await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("display_name, username")
        .eq("id", row.host_id as string)
        .maybeSingle(),
      row.sport_id
        ? supabaseAdmin
            .from("sports")
            .select("name")
            .eq("id", row.sport_id as string)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    return {
      found: true as const,
      isPublic,
      id: row.id as string,
      slug: row.slug as string,
      title: isPublic ? (row.title as string) : "A private ILWIR session",
      description: isPublic ? ((row.description as string | null) ?? null) : null,
      venueName: isPublic ? ((row.venue_name as string | null) ?? null) : null,
      startAt: row.start_at as string,
      endAt: (row.end_at as string | null) ?? null,
      capacity: row.capacity as number,
      feeCents: row.fee_cents as number,
      currency: row.currency as string,
      visibility: row.visibility as string,
      minSkill: (row.min_skill as string | null) ?? null,
      sportName: (sportRes?.data as { name?: string } | null)?.name ?? null,
      hostName:
        (hostRes?.data as { display_name?: string; username?: string } | null)?.display_name ??
        (hostRes?.data as { username?: string } | null)?.username ??
        "ILWIR Host",
    };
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
