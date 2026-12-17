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
import { SESSION_SLUG_REGEX, SESSION_SLUG_MAX, RESERVED_SLUGS, uniqueSessionSlugFrom } from "@/lib/slug";
import type { PublicReadClient } from "@/lib/slug-public-client.server";

const SlugInput = z
  .object({
    slug: z.string().trim().toLowerCase().min(3).max(SESSION_SLUG_MAX).regex(SESSION_SLUG_REGEX),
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
      .regex(/^[a-z0-9_-]+$/, "Letters, numbers, underscores and hyphens only"),
  })
  .strict();

/**
 * Spec 017 FR-017-70 — find a public session by its CURRENT slug, or by any
 * slug it had before (session_slug_aliases). Old shared links never break:
 * callers get `canonicalSlug` so pages can point canonical/OG at the new URL.
 */
async function findPublicSessionBySlug<T extends string>(db: PublicReadClient, slug: string, columns: T) {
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
    const { getPublicReadClient } = await import("@/lib/slug-public-client.server");
    const db = await getPublicReadClient();
    const { row, viaAlias } = await findPublicSessionBySlug(db, data.slug, "id, title");
    if (!row) return { id: null as string | null, slug: data.slug, title: null as string | null, viaAlias: false };
    return { id: row.id as string, slug: row.slug as string, title: row.title as string | null, viaAlias };
  });

/**
 * Public-safe session preview by slug. Returns only fields safe to render
 * for unauthenticated viewers (used by /session/<slug> and /join/<slug>
 * cinematic previews). Never exposes attendee lists, payment QR, host PII
 * beyond display name, or any private fields.
 */
async function loadPreviewBySlug(slug: string) {
  const { getPublicReadClient } = await import("@/lib/slug-public-client.server");
  const db = await getPublicReadClient();
  const { row, viaAlias } = await findPublicSessionBySlug(
    db,
    slug,
    "id, title, description, venue_name, start_at, end_at, capacity, fee_cents, currency, visibility, min_skill, sport_id, host_id, status",
  );
  if (!row) return { found: false as const };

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
    status: ((row as { status?: string }).status ?? "scheduled") as string,
    minSkill: (row.min_skill as string | null) ?? null,
    sportName: (sportRes?.data as { name?: string } | null)?.name ?? null,
    hostName:
      (hostRes?.data as { display_name?: string; username?: string } | null)?.display_name ??
      (hostRes?.data as { username?: string } | null)?.username ??
      "ILWIR Host",
  };
}

/**
 * A preview costs two waves of Supabase round trips at 200-500ms each, and a
 * shared invite link gets clicked by many people within a few minutes. The
 * payload is public and non-personal, so a short module-level cache is safe,
 * and sixty seconds is short enough that a host edit still shows up almost
 * immediately.
 */
const PREVIEW_CACHE_TTL_MS = 60_000;
/** A stale card beats no card: serve up to ten minutes old while refreshing. */
const PREVIEW_STALE_MS = 10 * 60_000;
/** The same budget the join route gives this read, so the two agree. */
const PREVIEW_READ_BUDGET_MS = 2_500;
const PREVIEW_CACHE_MAX_ENTRIES = 500;
type PreviewValue = Awaited<ReturnType<typeof loadPreviewBySlug>>;
const previewCache = new Map<string, { at: number; staleUntil: number; value: PreviewValue }>();

export const previewSessionBySlug = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => SlugInput.parse(d))
  .handler(async ({ data }) => {
    const slug = data.slug;
    const cached = previewCache.get(slug);
    const now = Date.now();
    // Fresh: no database call at all.
    if (cached && now - cached.at < PREVIEW_CACHE_TTL_MS) return cached.value;
    // Stale but still serviceable if the read stalls or fails.
    const stale = cached && now <= cached.staleUntil ? cached.value : null;

    const read = async (): Promise<PreviewValue> => {
      const value = await loadPreviewBySlug(slug);
      if (previewCache.size >= PREVIEW_CACHE_MAX_ENTRIES) previewCache.clear();
      const at = Date.now();
      previewCache.set(slug, { at, staleUntil: at + PREVIEW_STALE_MS, value });
      return value;
    };

    let timer: ReturnType<typeof setTimeout> | undefined;
    const budget = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), PREVIEW_READ_BUDGET_MS);
    });
    const pending = read();
    try {
      const value = await Promise.race([pending, budget]);
      if (value !== null) return value;
      // The read is slow. Serve the stale card and let the refresh finish behind
      // it, so a stalled query is never why the invitation loses its details.
      if (stale) {
        void pending.catch(() => {});
        return stale;
      }
      // Nothing stale to fall back on: today's behaviour, the caller's own bound decides.
      return await pending;
    } catch (err) {
      if (stale) {
        void pending.catch(() => {});
        return stale;
      }
      throw err;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  });

/**
 * Public-safe preview by session id, for /sessions/<id> when the viewer is not
 * signed in. The visibility check happens here; the payload itself is built by
 * loadPreviewBySlug so the card on the authenticated URL is byte-for-byte the
 * card /join and /session/<slug> already render.
 */
async function loadPreviewById(id: string) {
  const { getPublicReadClient } = await import("@/lib/slug-public-client.server");
  const db = await getPublicReadClient();
  const { data: row } = await db
    .from("sessions")
    .select("id, slug")
    .eq("id", id)
    .eq("visibility", "public")
    .maybeSingle();
  if (!row) return { found: false as const };
  return await loadPreviewBySlug((row as { slug: string }).slug);
}

const previewByIdCache = new Map<string, { at: number; value: PreviewValue }>();

export const previewSessionById = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).strict().parse(d))
  .handler(async ({ data }) => {
    const cached = previewByIdCache.get(data.id);
    if (cached && Date.now() - cached.at < PREVIEW_CACHE_TTL_MS) return cached.value;
    const value = await loadPreviewById(data.id);
    if (previewByIdCache.size >= PREVIEW_CACHE_MAX_ENTRIES) previewByIdCache.clear();
    previewByIdCache.set(data.id, { at: Date.now(), value });
    return value;
  });

export const resolveUserHandle = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => HandleInput.parse(d))
  .handler(async ({ data }) => {
    const { getPublicReadClient } = await import("@/lib/slug-public-client.server");
    const db = await getPublicReadClient();
    // Only a profile that chose to be public resolves by handle. The RLS policy
    // already says (is_public OR self), but this path runs on the public read
    // client and returns an id for whoever asks, so the filter is stated here
    // too: resolving a handle must not confirm that a private player exists.
    const { data: row } = await db
      .from("profiles")
      .select("id, username, display_name")
      .eq("username", data.handle)
      .eq("is_public", true)
      .maybeSingle();
    let profile = row;
    let viaAlias = false;
    if (!profile) {
      const { data: retiredId, error: aliasError } = await (db as any)
        .rpc("resolve_profile_username_alias", { p_alias: data.handle });
      if (!aliasError && typeof retiredId === "string") {
        const { data: byId } = await db.from("profiles")
          .select("id,username,display_name")
          .eq("id", retiredId)
          .eq("is_public", true)
          .maybeSingle();
        profile = byId;
        viaAlias = !!byId;
      }
    }
    if (!profile) return { id: null as string | null, handle: data.handle, viaAlias: false };
    return {
      id: profile.id as string,
      handle: profile.username as string,
      displayName: (profile.display_name as string | null) ?? null,
      viaAlias,
    };
  });

const ClaimInput = z.object({
  sessionId: z.string().uuid(),
  desiredSlug: z.string().trim().toLowerCase().min(3).max(SESSION_SLUG_MAX).regex(SESSION_SLUG_REGEX).optional(),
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
      nextSlug = await uniqueSessionSlugFrom(title, exists);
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

