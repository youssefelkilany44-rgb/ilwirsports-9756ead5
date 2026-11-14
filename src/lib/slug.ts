/**
 * ILWIR slug grammar — the only sanctioned shape for vanity URLs.
 *
 *   3–48 chars, lowercase a-z 0-9 and dashes, must start & end alphanumeric.
 *
 * Mirrors the Postgres check constraint on `sessions.slug` / `clubs.slug`
 * exactly. Keep both in sync if you ever loosen one.
 */
export const SLUG_REGEX = /^[a-z0-9]([a-z0-9-]{1,46})[a-z0-9]$/;
export const SLUG_MIN = 3;
export const SLUG_MAX = 48;

/**
 * Convert any string into a kebab-case slug. Strips diacritics, removes
 * everything outside [a-z0-9 -], collapses dashes, and trims to SLUG_MAX.
 */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "") // strip diacritics
    .toLowerCase()
    .replace(/['']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, SLUG_MAX)
    .replace(/-+$/g, ""); // re-trim: the length cap can land on a dash, which SLUG_REGEX rejects
}

/** Fast client-side format check (matches DB constraint). */
export function isValidSlug(slug: string): boolean {
  return SLUG_REGEX.test(slug);
}

/**
 * Reserved system words that must NEVER be claimed as a vanity slug
 * (mirrors the seed in `reserved_slugs`). Authoritative copy is the DB —
 * this list is only used for instant client-side feedback.
 */
export const RESERVED_SLUGS: ReadonlySet<string> = new Set([
  "admin",
  "api",
  "app",
  "auth",
  "cart",
  "checkout",
  "clubs",
  "deen",
  "discover",
  "elite",
  "forgot-password",
  "gallery",
  "guidelines",
  "host",
  "invite",
  "join",
  "login",
  "me",
  "new",
  "notifications",
  "onboarding",
  "orders",
  "privacy",
  "profile",
  "ref",
  "reset-password",
  "rewards",
  "saved",
  "session",
  "sessions",
  "settings",
  "share",
  "store",
  "support",
  "terms",
  "u",
  "verify",
  "well-known",
]);

/** Minimal client-side profanity guard — DB / moderation handles the rest. */
const PROFANITY = ["fuck", "shit", "bitch", "asshole", "nigger", "faggot"];

export type SlugError = "too_short" | "too_long" | "invalid_chars" | "reserved" | "profane";

export function validateSlugStrict(
  raw: string,
): { ok: true; slug: string } | { ok: false; error: SlugError } {
  const slug = raw.trim().toLowerCase();
  if (slug.length < SLUG_MIN) return { ok: false, error: "too_short" };
  if (slug.length > SLUG_MAX) return { ok: false, error: "too_long" };
  if (!SLUG_REGEX.test(slug)) return { ok: false, error: "invalid_chars" };
  if (RESERVED_SLUGS.has(slug)) return { ok: false, error: "reserved" };
  if (PROFANITY.some((p) => slug.includes(p))) return { ok: false, error: "profane" };
  return { ok: true, slug };
}

export function slugErrorMessage(err: SlugError): string {
  switch (err) {
    case "too_short":
      return `At least ${SLUG_MIN} characters`;
    case "too_long":
      return `At most ${SLUG_MAX} characters`;
    case "invalid_chars":
      return "Only lowercase letters, numbers and dashes — no leading/trailing dash";
    case "reserved":
      return "This name is reserved by ILWIR";
    case "profane":
      return "Choose a name that fits the ILWIR tone";
  }
}

/**
 * Build a collision-safe slug from a free-form title. Appends a short
 * disambiguator if the base is reserved or already taken (caller passes
 * an `exists` predicate; usually the server fn that checks the DB).
 */
export async function uniqueSlugFrom(
  title: string,
  exists: (candidate: string) => Promise<boolean>,
): Promise<string> {
  const base = slugify(title) || "session";
  let candidate = base.length < SLUG_MIN ? base.padEnd(SLUG_MIN, "0") : base;
  if (!RESERVED_SLUGS.has(candidate) && !(await exists(candidate))) return candidate;
  for (let i = 0; i < 6; i++) {
    const suffix = Math.random().toString(36).slice(2, 6);
    candidate = `${base}-${suffix}`.slice(0, SLUG_MAX);
    if (!RESERVED_SLUGS.has(candidate) && !(await exists(candidate))) return candidate;
  }
  // last-resort timestamp tail
  return `${base.slice(0, SLUG_MAX - 7)}-${Date.now().toString(36).slice(-6)}`;
}

/**
 * Spec 018 FR-018-08 (D-139/D-217) — guarantee a session has a public slug,
 * using the SAME `uniqueSlugFrom` helper the app's lazy backfill uses. The DB
 * trigger normally assigns one on insert; this is the belt-and-braces path for
 * create flows that must return the share link immediately (MCP
 * `createSessionCore`). Returns the slug, or null when it could not be set.
 *
 * `client` is any Supabase-like client (the admin client is used by callers so
 * the uniqueness probe is not limited by the creator's RLS view).
 */
export async function ensureSessionSlug(
  client: { from: (table: string) => any },
  session: { id: string; title?: string | null; slug?: string | null },
): Promise<string | null> {
  if (session.slug && session.slug.trim()) return session.slug;
  try {
    const titleSeed = String(session.title ?? "").trim() || "session";
    const exists = async (candidate: string): Promise<boolean> => {
      const { data: hit } = await client
        .from("sessions")
        .select("id")
        .ilike("slug", candidate)
        .neq("id", session.id)
        .maybeSingle();
      return !!hit;
    };
    const nextSlug = await uniqueSessionSlugFrom(titleSeed, exists);
    const { error } = await client
      .from("sessions")
      .update({ slug: nextSlug, slug_updated_at: new Date().toISOString() })
      .eq("id", session.id);
    return error ? null : nextSlug;
  } catch {
    return null;
  }
}


/**
 * Session titles are longer than the compact 48-char club/store slug grammar.
 * Keep legacy compact slugs valid forever; only session URLs use this wider
 * schema, matching sessions_slug_format_chk (A105). A saved legacy alias is
 * always checked before a new session may claim its prior URL.
 */
export const SESSION_SLUG_MAX = 180;
export const SESSION_SLUG_REGEX = /^[a-z0-9]([a-z0-9-]{1,178})[a-z0-9]$/;

export function sessionSlugify(input: string): string {
  return input.normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, SESSION_SLUG_MAX)
    .replace(/-+$/g, "");
}

export function validateSessionSlugStrict(raw: string):
  { ok: true; slug: string } | { ok: false; error: SlugError } {
  const slug = raw.trim().toLowerCase();
  if (slug.length < SLUG_MIN) return { ok: false, error: "too_short" };
  if (slug.length > SESSION_SLUG_MAX) return { ok: false, error: "too_long" };
  if (!SESSION_SLUG_REGEX.test(slug)) return { ok: false, error: "invalid_chars" };
  if (RESERVED_SLUGS.has(slug)) return { ok: false, error: "reserved" };
  if (PROFANITY.some((p) => slug.includes(p))) return { ok: false, error: "profane" };
  return { ok: true, slug };
}

export async function uniqueSessionSlugFrom(
  title: string, exists: (candidate: string) => Promise<boolean>,
): Promise<string> {
  const base = sessionSlugify(title) || "session";
  const normalized = base.length < SLUG_MIN ? base.padEnd(SLUG_MIN, "0") : base;
  if (!RESERVED_SLUGS.has(normalized) && !(await exists(normalized))) return normalized;
  // Never truncate off the collision suffix (the old 48-char helper did).
  for (let n = 2; n <= 40; n++) {
    const suffix = `-${n}`;
    const candidate = `${normalized.slice(0, SESSION_SLUG_MAX - suffix.length).replace(/-+$/g, "")}${suffix}`;
    if (!RESERVED_SLUGS.has(candidate) && !(await exists(candidate))) return candidate;
  }
  throw new Error("Unable to reserve a unique session URL. Please try a different title.");
}
