/**
 * Server functions backing ILWIR's vanity URL system.
 *
 *   resolveSessionSlug — `/session/<slug>` → session id (for redirect)
 *   resolveUserHandle  — `/u/<handle>` → user id
 *   claimSessionSlug   — host/admin URL rename (collision + reserved-safe);
 *                        the previous URL keeps working as an alias forever
 *
 * These are public-directory lookups. They deliberately resolve only public
 * sessions; private, club, and unlisted sessions are shared through invite
 * tokens instead of a slug that anyone can enumerate.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SLUG_REGEX, RESERVED_SLUGS, uniqueSlugFrom } from "@/lib/slug";

const SlugInput = z
  .object({
    slug: z.string().trim().toLowerCase().min(3).max(48).regex(SLUG_REGEX),
  })
  .strict();

const HandleInput = z
  .object({
    handle: z
      .string()
      .trim()
      .toLowerCase()
      .min(2)
      .max(32)
      .regex(/^[a-z0-9_]+$/, "Letters, numbers, underscores only"),
  })
  .strict();

function hasServiceRoleEnv(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/**
 * Spec 028 FR-028-040 (T060): public vanity lookups must never crash when
 * `SUPABASE_SERVICE_ROLE_KEY` is unset. Prefer `supabaseAdmin` when configured
 * (so `session_slug_aliases` also resolves cleanly), and fall back to a
 * publishable-key read client otherwise.
 */
async function getPublicReadClient() {
  if (hasServiceRoleEnv()) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return supabaseAdmin;
  }
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key =
    process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    throw new Error("[config_missing] Public Supabase URL or publishable key is unavailable — check environment configuration");
  }
  const { createClient } = await import("@supabase/supabase-js");
  return createClient(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Spec 017 FR-017-70 — find a public session by its CURRENT slug, or by any
 * slug it had before (session_slug_aliases). Old shared links never break:
 * callers get `canonicalSlug` so pages can point canonical/OG at the new URL.
 */
async function findPublicSessionBySlug<T extends string>(slug: string, columns: T) {
  const db = await getPublicReadClient();
  const cols = `${columns}, slug` as const;
  const { data: direct } = await db
    .from("sessions")
    .select(cols)
    .ilike("slug", slug)
    .eq("visibility", "public")
    .maybeSingle();
  if (direct) return { row: direct as any, viaAlias: false };
  const { data: alias } = await (db as any)
    .from("session_slug_aliases")
    .select("session_id")
    .eq("slug", slug.toLowerCase())
    .maybeSingle();
  if (!alias?.session_id) return { row: null, viaAlias: false };
  const { data: viaAlias } = await db
    .from("sessions")
    .select(cols)
    .eq("id", alias.session_id)
    .eq("visibility", "public")
    .maybeSingle();
  return { row: (viaAlias as any) ?? null, viaAlias: !!viaAlias };
}

export const resolveSessionSlug = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => SlugInput.parse(d))
  .handler(async ({ data }) => {
    const { row, viaAlias } = await findPublicSessionBySlug(data.slug, "id, title");
    if (!row) return { id: null as string | null, slug: data.slug, title: null as string | null, viaAlias: false };
    return { id: row.id as string, slug: row.slug as string, title: row.title as string | null, viaAlias };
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
    const { row, viaAlias } = await findPublicSessionBySlug(
      data.slug,
      "id, title, description, venue_name, start_at, end_at, capacity, fee_cents, currency, visibility, min_skill, sport_id, host_id",
    );
    if (!row) return { found: false as const };

    const db = await getPublicReadClient();
    const [hostRes, sportRes] = await Promise.all([
      db
        .from("profiles")
        .select("display_name, username")
        .eq("id", row.host_id as string)
        .maybeSingle(),
      row.sport_id
        ? db
            .from("sports")
            .select("name")
            .eq("id", row.sport_id as string)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    return {
      found: true as const,
      isPublic: true as const,
      id: row.id as string,
      slug: row.slug as string,
      /** The URL the visitor used was an older one; `slug` is the current URL. */
      viaAlias,
      title: row.title as string,
      description: (row.description as string | null) ?? null,
      venueName: (row.venue_name as string | null) ?? null,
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
    const db = await getPublicReadClient();
    const { data: row } = await db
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
    if (session.host_id !== userId) {
      const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
      if (!isAdmin) return { ok: false as const, error: "forbidden" as const };
    }

    // Either accept the desired slug (after reserved check) or auto-generate.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const exists = async (candidate: string): Promise<boolean> => {
      if (candidate === session.slug) return false;
      const { data: hit } = await supabaseAdmin
        .from("sessions")
        .select("id")
        .ilike("slug", candidate)
        .neq("id", session.id)
        .maybeSingle();
      if (hit) return true;
      // A slug another session used before stays reserved for its old links.
      const { data: alias } = await (supabaseAdmin as any)
        .from("session_slug_aliases")
        .select("session_id")
        .eq("slug", candidate)
        .maybeSingle();
      return !!alias && alias.session_id !== session.id;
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

    if (nextSlug === session.slug) return { ok: true as const, slug: nextSlug, previousSlug: null };
    // The DB trigger archives the old slug as an alias in the same statement.
    // Service client: admins editing someone else's session are not the RLS
    // owner; authority was checked above (host or admin).
    const { error: upErr } = await (supabaseAdmin as any)
      .from("sessions")
      .update({ slug: nextSlug, slug_updated_at: new Date().toISOString() })
      .eq("id", session.id);
    if (upErr) {
      if (/SLUG_TAKEN|duplicate key|23505/i.test(`${upErr.message} ${upErr.code}`)) {
        return { ok: false as const, error: "taken" as const };
      }
      return { ok: false as const, error: "write_failed" as const };
    }
    return { ok: true as const, slug: nextSlug, previousSlug: (session.slug as string | null) ?? null };
  });
