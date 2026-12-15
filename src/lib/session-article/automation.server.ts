import { slugifyArticle } from "@/lib/article-draft-coercion";
import { sha256Hex } from "@/lib/sha256";
import { buildArticleAgentSystemPrompt } from "@/lib/article-agent-system-prompt";
import { isQaSessionRow } from "@/lib/session-qa";
import { buildSessionArticleFacts, type SessionArticleFacts } from "@/lib/session-article/facts";
import { countApprovedPublicSessionPhotos } from "@/lib/session-article/public-evidence.server";
import { numbersAreGrounded, sessionArticleIndexable, slopLint } from "@/lib/session-article/gates";
import { renderSessionArticleTemplate } from "@/lib/session-article/template";
import { APP_ORIGIN } from "@/lib/routes";
import { pingIndexNowForRecap } from "@/lib/recap-auto.server";

const MAX_BATCH_SIZE = 20;
/**
 * Wall-clock budget for one hook run. Each article costs about ten reads plus a gateway call, so a full batch
 * cannot finish in the caller's timeout. A run stops starting new work once the budget is spent (it always
 * finishes the item in hand) and the rows left over are picked up by the next run.
 */
const RUN_BUDGET_MS = 25_000;
const SESSION_ARTICLE_CRON_INTERVAL_MS = 10 * 60_000;

/**
 * Rotate a stable-ID window across session articles without rewriting their
 * public updated_at merely to move a cursor. Sorting by updated_at and touching
 * every skipped row used to falsify sitemap lastmod on every cron pass.
 */
export function sessionArticleWindowOffset(total: number, windowSize: number, atMs: number): number {
  if (!Number.isFinite(total) || total <= windowSize || windowSize < 1 || !Number.isFinite(atMs)) {
    return 0;
  }
  return (Math.floor(atMs / SESSION_ARTICLE_CRON_INTERVAL_MS) * windowSize) % total;
}
/** A single gateway call is cut off here so one slow response cannot use the whole run. */
const AI_CALL_TIMEOUT_MS = 15_000;
/** Failed AI passes retry on this schedule, then stop with `retries_exhausted`. The template stays live throughout. */
const MAX_AI_ATTEMPTS = 5;
const AI_RETRY_DELAYS_MS = [60, 180, 360, 720].map((minutes) => minutes * 60_000);
/** IndexNow is attempted at most this many times per URL; success is recorded once and never repeated. */
const MAX_INDEXNOW_ATTEMPTS = 3;

/** A gateway or key problem with a stable, human-readable reason stored in metadata.ai_error. */
export class SessionArticleAiError extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(reason);
    this.reason = reason;
  }
}

function aiStatusReason(status: number): string {
  if (status === 402) return "credits_exhausted";
  if (status === 429) return "rate_limited";
  if (status === 401 || status === 403) return "gateway_auth";
  return "gateway_failed";
}
const SESSION_COLUMNS =
  "id, host_id, sport_id, title, slug, start_at, end_at, status, visibility, access, venue_id, venue_name, venue_address, city, lat, lng, capacity, fee_cents, currency, play_format, min_skill, gender, recap_text";

type SessionRow = Record<string, any>;
type ArticleRow = Record<string, any>;
type SupabaseLike = { from: (table: string) => any };

// SB-24: one QA rule (src/lib/session-qa.ts).
function isQaSession(session: SessionRow): boolean {
  return isQaSessionRow(session);
}

function isPrivateSession(session: SessionRow): boolean {
  const visibility = String(session.visibility ?? "").toLowerCase();
  const access = String(session.access ?? "").toLowerCase();
  return (
    visibility !== "public" ||
    ["invite_only", "invite-only", "private", "members_only", "closed"].includes(access)
  );
}

/**
 * A story about a fixture that has not been played describes something that has
 * not happened. Nothing may be published about a session before this is true.
 */
export function hasSessionEnded(session: { status?: string | null; end_at?: string | null }): boolean {
  if (["cancelled", "canceled"].includes(String(session.status ?? "").toLowerCase())) return false;
  if (session.status === "completed") return true;
  const endMs = session.end_at ? Date.parse(session.end_at) : Number.NaN;
  return Number.isFinite(endMs) && endMs <= Date.now();
}

function slugify(value: unknown): string { return slugifyArticle(String(value ?? "")) || "session-story"; }

function initialFacts(session: SessionRow): SessionArticleFacts {
  const ended =
    session.status === "completed" ||
    Boolean(session.end_at && Date.parse(session.end_at) <= Date.now());
  return buildSessionArticleFacts(
    {
      ...session,
      visibility: isPrivateSession(session) ? "private" : "public",
      sport: session.sport_name ?? session.sport ?? null,
      format: session.play_format ?? session.format ?? null,
      start_at: session.start_at ?? null,
      end_at: session.end_at ?? null,
      is_ended: ended,
    },
    {
      name: session.venue_name ?? null,
      address: session.venue_address ?? null,
      city: session.venue_city ?? session.city ?? null,
      map_url: session.maps_link ?? session.map_url ?? null,
      prayer_info_verified: session.prayer_info_verified === true,
      prayer_info: session.prayer_info ?? null,
    },
    {
      booked: session.booked_count ?? null,
      spots_left: session.spots_left ?? null,
      verified_check_ins: session.verified_check_ins ?? null,
      hosted_sessions: session.hosted_sessions ?? null,
    },
    session.venue_history ?? {},
    [],
    // recap_text is the existing host-authored public recap field. Only an
    // aggregate word count enters the article facts, never the raw text.
    { host_write_up: typeof session.recap_text === "string" && session.recap_text.trim() ? session.recap_text : null },
  );
}

function factsHash(facts: SessionArticleFacts): string {
  return sha256Hex(JSON.stringify(facts));
}

function articlePayload(session: SessionRow, facts: SessionArticleFacts, slug: string) {
  const template = renderSessionArticleTemplate(facts);
  // A story about a fixture that has not been played describes something that
  // has not happened, with template placeholders where the report will go. It
  // is created as a draft and published when the session ends, not at booking.
  const status = isPrivateSession(session) || !hasSessionEnded(session) ? "draft" : "published";
  const metadata = {
    session_article: true,
    ai_status: isPrivateSession(session) ? "skipped_private" : "pending",
    facts_hash: factsHash(facts),
    auto: true,
    // Session stories are gated by is_session_article_noindex. Marking them
    // enriched keeps the product-only "unenriched auto article" noindex rule
    // in getPublicArticle from forcing noindex on an indexable story.
    enriched: true,
  };

  return {
    session_id: session.id,
    slug,
    title: template.title,
    excerpt: template.excerpt,
    body_md: template.body_md,
    faq: template.faq.map((item) => ({ q: item.question, a: item.answer })),
    city: facts.venue.city,
    sport_slug: slugify(session.sport_slug ?? facts.session.sport),
    country_code: session.country_code ?? null,
    status,
    published_at: status === "published" ? new Date().toISOString() : null,
    author_name: "ILWIR SPORTS",
    metadata,
  };
}

function isUniqueViolation(error: any): boolean {
  return (
    error?.code === "23505" || /duplicate key|unique constraint/i.test(String(error?.message ?? ""))
  );
}

/** Creates the deterministic article immediately; the database unique index arbitrates races. */
export async function createSessionArticle(
  client: SupabaseLike,
  session: SessionRow,
): Promise<{ created: boolean; reason?: string; slug?: string }> {
  if (!session?.id) return { created: false, reason: "missing_session_id" };
  if (isQaSession(session)) return { created: false, reason: "qa_session" };

  const facts = initialFacts(session);
  const base = slugify(session.slug ?? session.title);
  for (let suffix = 1; suffix <= 20; suffix++) {
    const slug = suffix === 1 ? base : `${base.slice(0, 160 - String(suffix).length - 1).replace(/-+$/g, "")}-${suffix}`;
    const payload = articlePayload(session, facts, slug);
    const { error } = await client.from("articles").insert(payload);
    if (!error) return { created: true, slug };
    if (!isUniqueViolation(error)) throw new Error("Could not create the session article.");

    const { data: racedArticle } = await client
      .from("articles")
      .select("id, slug")
      .eq("session_id", session.id)
      .maybeSingle();
    if (racedArticle) return { created: false, reason: "already_exists", slug: racedArticle.slug };
  }
  throw new Error("Could not allocate a unique session article URL.");
}

/** The article must never turn a committed session into a failed create. */
export async function createSessionArticleBestEffort(
  client: SupabaseLike,
  session: SessionRow,
): Promise<{ created: boolean; reason?: string; slug?: string }> {
  try {
    return await createSessionArticle(client, session);
  } catch (error) {
    console.warn("[createSession] non-critical session article failed", {
      code: (error as any)?.code ?? "unknown",
    });
    return { created: false, reason: "article_write_failed" };
  }
}

async function safeQuery<T>(run: () => PromiseLike<T>, fallback: T): Promise<T> {
  try {
    return await run();
  } catch {
    return fallback;
  }
}

async function readSession(client: SupabaseLike, id: string): Promise<SessionRow | null> {
  const result = await safeQuery<any>(
    () => client.from("sessions").select(SESSION_COLUMNS).eq("id", id).maybeSingle(),
    { data: null, error: true },
  );
  if (result.error) throw new Error("Could not read the session source facts.");
  return result.data ?? null;
}

async function loadFacts(client: SupabaseLike, session: SessionRow): Promise<SessionArticleFacts> {
  const now = new Date().toISOString();
  const [
    venueResult,
    sportResult,
    hostResult,
    bookedResult,
    checkinResult,
    reviewsResult,
    hostCountResult,
    venueCountResult,
    venueSessionsResult,
    publicPhotoCount,
  ] = await Promise.all([
    session.venue_id
      ? safeQuery<any>(
          () =>
            client
              .from("venues")
              .select("name,address,city,maps_link")
              .eq("id", session.venue_id)
              .maybeSingle(),
          { data: null },
        )
      : Promise.resolve({ data: null }),
    session.sport_id
      ? safeQuery<any>(
          () => client.from("sports").select("name,slug").eq("id", session.sport_id).maybeSingle(),
          { data: null },
        )
      : Promise.resolve({ data: null }),
    session.host_id
      ? safeQuery<any>(
          () =>
            client.from("profiles").select("display_name").eq("id", session.host_id).maybeSingle(),
          { data: null },
        )
      : Promise.resolve({ data: null }),
    safeQuery<any>(
      () =>
        client
          .from("session_participants")
          .select("id", { count: "exact", head: true })
          .eq("session_id", session.id)
          .in("status", ["joined", "attended"]),
      { count: null },
    ),
    safeQuery<any>(
      () =>
        client
          .from("session_participants")
          .select("id", { count: "exact", head: true })
          .eq("session_id", session.id)
          .eq("status", "attended")
          .not("attended_at", "is", null),
      { count: null },
    ),
    safeQuery<any>(
      () =>
        client
          .from("session_reviews")
          .select("stars,status,consent_public,verified_attendance,reviewer_kind")
          .eq("session_id", session.id)
          .eq("status", "visible")
          .eq("consent_public", true)
          .eq("verified_attendance", true)
          .eq("reviewer_kind", "verified")
          .is("deleted_at", null),
      { data: [] },
    ),
    session.host_id
      ? safeQuery<any>(
          () =>
            client
              .from("sessions")
              .select("id", { count: "exact", head: true })
              .eq("host_id", session.host_id)
              .eq("visibility", "public"),
          { count: null },
        )
      : Promise.resolve({ count: null }),
    session.venue_id
      ? safeQuery<any>(
          () =>
            client
              .from("sessions")
              .select("id", { count: "exact", head: true })
              .eq("venue_id", session.venue_id)
              .eq("visibility", "public")
              .lt("start_at", now)
              .neq("id", session.id),
          { count: null },
        )
      : Promise.resolve({ count: null }),
    session.venue_id
      ? safeQuery<any>(
          () =>
            client
              .from("sessions")
              .select("id,title,slug,start_at,sport_id,status")
              .eq("venue_id", session.venue_id)
              .eq("visibility", "public")
              .neq("status", "cancelled")
              .neq("id", session.id)
              .order("start_at", { ascending: false })
              .limit(100),
          { data: [] },
        )
      : Promise.resolve({ data: [] }),
    // Same public-gallery visibility rules as the public recap and sitemap.
    // A failed lookup becomes unknown, not an invented photo-backed recap.
    countApprovedPublicSessionPhotos(client, String(session.id ?? "")),
  ]);

  const venue = venueResult.data ?? {};
  const sport = sportResult.data ?? {};
  const host = hostResult.data ?? {};
  const venueSessions = (venueSessionsResult.data ?? []) as SessionRow[];
  const historySportIds = Array.from(
    new Set([session.sport_id, ...venueSessions.map((row) => row.sport_id)].filter(Boolean)),
  );
  const historySportResult = historySportIds.length
    ? await safeQuery<any>(
        () => client.from("sports").select("id,name").in("id", historySportIds),
        { data: [] },
      )
    : { data: [] };
  const historySports = new Map<string, string>(
    (historySportResult.data ?? []).map((row: any) => [row.id, row.name]),
  );
  const upcomingSessions = venueSessions
    .filter((row) => Date.parse(row.start_at) >= Date.parse(now))
    .sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at))
    .slice(0, 10);
  const ended =
    session.status === "completed" ||
    Boolean(session.end_at && Date.parse(session.end_at) <= Date.now());
  const booked = typeof bookedResult.count === "number" ? bookedResult.count : null;
  const capacity = typeof session.capacity === "number" ? session.capacity : null;
  // The host's saved lineup (when enabled) decides the match-play section; otherwise the sport default.
  const lineupResult = await safeQuery<any>(
    () =>
      client
        .from("session_lineup_settings")
        .select("enabled,formation,team_count")
        .eq("session_id", session.id)
        .maybeSingle(),
    { data: null },
  );
  const lineupRow = lineupResult.data;
  const lineup =
    lineupRow && lineupRow.enabled === true
      ? { formation: lineupRow.formation, teamCount: lineupRow.team_count }
      : null;
  const facts = buildSessionArticleFacts(
    {
      ...session,
      visibility: isPrivateSession(session) ? "private" : "public",
      sport: sport.name ?? session.sport_name ?? session.sport ?? null,
      sport_slug: sport.slug ?? session.sport_slug ?? null,
      format: session.play_format ?? session.format ?? null,
      is_ended: ended,
    },
    {
      name: venue.name ?? session.venue_name ?? null,
      address: venue.address ?? session.venue_address ?? null,
      city: venue.city ?? session.venue_city ?? session.city ?? null,
      map_url: venue.maps_link ?? session.maps_link ?? session.map_url ?? null,
      prayer_info_verified: venue.prayer_info_verified === true,
      prayer_info: venue.prayer_info ?? null,
    },
    {
      booked,
      spots_left: booked === null || capacity === null ? null : Math.max(0, capacity - booked),
      verified_check_ins: typeof checkinResult.count === "number" ? checkinResult.count : null,
      hosted_sessions: typeof hostCountResult.count === "number" ? hostCountResult.count : null,
    },
    {
      past_session_count:
        typeof venueCountResult.count === "number" ? venueCountResult.count : null,
      sports: Array.from(
        new Set(venueSessions.map((row) => historySports.get(row.sport_id)).filter(Boolean)),
      ) as string[],
      upcoming_sessions: upcomingSessions.map((row) => ({
        title: row.title,
        slug: row.slug,
        sport: historySports.get(row.sport_id) ?? null,
        start_at: row.start_at,
      })),
    },
    reviewsResult.data ?? [],
    {
      host_write_up: typeof session.recap_text === "string" && session.recap_text.trim()
        ? session.recap_text : null,
      // Absence of photos was previously null. Keep the hash stable for
      // unchanged stories, avoiding a global paid-AI regeneration on rollout.
      photo_count: typeof publicPhotoCount === "number" && publicPhotoCount > 0
        ? publicPhotoCount : null,
    },
    lineup,
  );
  return facts;
}

type AiCopy = { intro: string; section_glue: string[] };

async function generateAiCopy(facts: SessionArticleFacts, fetcher: typeof fetch): Promise<AiCopy> {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) throw new SessionArticleAiError("missing_api_key");
  let response: Response;
  try {
    response = await fetcher("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      signal: AbortSignal.timeout(AI_CALL_TIMEOUT_MS),
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        max_tokens: 1400,
        temperature: 0.35,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "Write concise ILWIR SPORTS session-story prose from the supplied facts only. Return strict JSON with intro (one short paragraph) and section_glue (an array of short strings, one per section). Do not add numbers, places, people, prayer claims, promises, hype, rule-of-three filler, em-dash chains, or the phrase delve." + "\n\n" + buildArticleAgentSystemPrompt("session", { compact: true }),
          },
          { role: "user", content: JSON.stringify(facts) },
        ],
      }),
    });
  } catch {
    throw new SessionArticleAiError("gateway_unreachable");
  }
  if (!response.ok) throw new SessionArticleAiError(aiStatusReason(response.status));
  const responseJson = await response.json().catch(() => null);
  const raw = responseJson?.choices?.[0]?.message?.content;
  let parsed: any = null;
  try {
    parsed = typeof raw === "string" ? JSON.parse(raw) : null;
  } catch {
    parsed = null;
  }
  if (!parsed || typeof parsed.intro !== "string" || !Array.isArray(parsed.section_glue)) {
    throw new SessionArticleAiError("ai_response_invalid");
  }
  const intro = parsed.intro.trim().slice(0, 600);
  const section_glue = parsed.section_glue
    .slice(0, 8)
    .map((value: unknown) => (typeof value === "string" ? value.trim().slice(0, 240) : ""));
  return { intro, section_glue };
}

function composeAiBody(templateBody: string, copy: AiCopy): string {
  const sections = templateBody.split(/(?=^## )/m);
  let sectionIndex = 0;
  const composed = sections.map((section) => {
    if (!/^## /m.test(section)) return section;
    const glue = copy.section_glue[sectionIndex++] ?? "";
    if (!glue) return section;
    const newline = section.indexOf("\n");
    if (newline < 0) return `${section}\n\n${glue}`;
    return `${section.slice(0, newline)}\n\n${glue}\n\n${section.slice(newline + 1).trimStart()}`;
  });
  return [copy.intro, ...composed].filter(Boolean).join("\n\n").trim();
}

export function replaceSessionArticleFactBlocks(
  articleBody: string,
  templateBody: string,
): { body: string; complete: boolean } {
  const splitSections = (body: string) => {
    const headings = [...body.matchAll(/^## [^\r\n]+/gm)];
    const firstHeading = headings[0]?.index ?? body.length;
    return {
      intro: body.slice(0, firstHeading),
      sections: headings.map((match, index) => {
        const start = match.index ?? 0;
        const end = headings[index + 1]?.index ?? body.length;
        return { text: body.slice(start, end), heading: match[0] };
      }),
    };
  };
  const existing = splitSections(articleBody);
  const generated = splitSections(templateBody);
  if (
    !existing.sections.some((section) =>
      /<!-- session-facts:start -->[\s\S]*?<!-- session-facts:end -->/.test(section.text),
    )
  ) {
    return { body: articleBody, complete: false };
  }
  const nextSections: string[] = [];
  let complete = true;

  for (const next of generated.sections) {
    const current = existing.sections.find((section) => section.heading === next.heading);
    if (!current) {
      nextSections.push(next.text);
      continue;
    }
    const oldFactBlock = current.text.match(
      /<!-- session-facts:start -->[\s\S]*?<!-- session-facts:end -->/,
    );
    const newFactBlock = next.text.match(
      /<!-- session-facts:start -->[\s\S]*?<!-- session-facts:end -->/,
    );
    if (!oldFactBlock || !newFactBlock) {
      complete = false;
      nextSections.push(current.text);
      continue;
    }
    nextSections.push(current.text.replace(oldFactBlock[0], newFactBlock[0]));
  }

  return {
    body: [existing.intro.trim(), ...nextSections.map((section) => section.trim())]
      .filter(Boolean)
      .join("\n\n"),
    complete,
  };
}

async function refreshFactsForArticle(
  client: SupabaseLike,
  article: ArticleRow,
  facts: SessionArticleFacts,
) {
  const metadata = article.metadata && typeof article.metadata === "object" ? article.metadata : {};
  const hash = factsHash(facts);
  if (metadata.facts_hash === hash) return article;
  const template = renderSessionArticleTemplate(facts);
  if (metadata.auto === false) {
    // The owner explicitly locked this copy: do not silently rewrite its
    // title, body (including formerly generated fact blocks), FAQ or status.
    // Record newly changed source facts once for an editor's review, rather
    // than accepting a new facts_hash for prose that was never actually fixed.
    if (metadata.facts_stale === true && metadata.pending_facts_hash === hash
        && metadata.ai_status === "manual_locked") return article;
    const nextMetadata = {
      ...metadata,
      facts_stale: true,
      pending_facts_hash: hash,
      ai_status: "manual_locked",
      facts_checked_at: new Date().toISOString(),
    };
    const { error } = await client
      .from("articles")
      .update({ metadata: nextMetadata })
      .eq("id", article.id);
    if (error) throw new Error("Could not record changed source facts for a locked article.");
    return { ...article, metadata: nextMetadata };
  }
  const status = facts.session.isPublic && facts.session.is_ended === true ? "published" : "draft";
  const next = {
    title: template.title,
    excerpt: template.excerpt,
    body_md: template.body_md,
    faq: template.faq.map((item) => ({ q: item.question, a: item.answer })),
    status,
    // New facts mean new content, so the AI attempt budget starts again.
    metadata: {
      ...metadata,
      enriched: true,
      facts_hash: hash,
      ai_status: facts.session.isPublic ? "pending" : "skipped_private",
      ai_attempts: 0,
      ai_error: null,
      ai_retry_after: null,
      facts_checked_at: new Date().toISOString(),
    },
    updated_at: new Date().toISOString(),
  };
  const { error } = await client.from("articles").update(next).eq("id", article.id);
  if (error) throw new Error("Could not refresh session article facts.");
  return { ...article, ...next };
}

async function updateArticle(
  client: SupabaseLike,
  article: ArticleRow,
  patch: Record<string, unknown>,
) {
  const now = new Date().toISOString();
  const nextPatch: Record<string, unknown> = { ...patch, updated_at: now };
  if (patch.metadata && typeof patch.metadata === "object") {
    nextPatch.metadata = { ...(patch.metadata as Record<string, unknown>), facts_checked_at: now };
  }
  const { error } = await client.from("articles").update(nextPatch).eq("id", article.id);
  if (error) throw new Error("Could not update session article.");
}

/** A failed AI pass waits out its retry window; `retries_exhausted` is terminal until the facts change. */
function aiRetryDeferred(metadata: Record<string, any>): boolean {
  if (metadata.ai_status !== "failed") return false;
  if (metadata.ai_error === "retries_exhausted") return true;
  const retryAfter =
    typeof metadata.ai_retry_after === "string" ? Date.parse(metadata.ai_retry_after) : NaN;
  return Number.isFinite(retryAfter) && retryAfter > Date.now();
}

async function processOneArticle(
  client: SupabaseLike,
  articleInput: ArticleRow,
  fetcher: typeof fetch,
) {
  // Every write below carries enriched:true, so existing rows are normalized as they are processed.
  const requiresLegacyEnrichment = articleInput.metadata?.enriched !== true;
  const article: ArticleRow = {
    ...articleInput,
    metadata: { ...(articleInput.metadata ?? {}), enriched: true },
  };
  if (!article.session_id) {
    if (article.status !== "archived" || article.metadata.ai_status !== "skipped_missing_session"
        || requiresLegacyEnrichment) {
      await updateArticle(client, article, {
        status: "archived",
        metadata: { ...article.metadata, ai_status: "skipped_missing_session" },
      });
    }
    return { refreshed: false, ai: "skipped" as const };
  }
  const session = await readSession(client, article.session_id);
  if (!session) {
    if (article.status !== "archived" || article.metadata.ai_status !== "skipped_missing_session"
        || requiresLegacyEnrichment) {
      await updateArticle(client, article, {
        status: "archived",
        metadata: { ...article.metadata, ai_status: "skipped_missing_session" },
      });
    }
    return { refreshed: false, ai: "skipped" as const };
  }
  if (isQaSession(session)) {
    if (article.status !== "archived" || article.metadata.ai_status !== "skipped_qa"
        || requiresLegacyEnrichment) {
      await updateArticle(client, article, {
        status: "archived",
        metadata: { ...article.metadata, ai_status: "skipped_qa" },
      });
    }
    return { refreshed: false, ai: "skipped" as const };
  }

  const facts = await loadFacts(client, session);
  if (facts.session.isEnded && !facts.session.isCancelled) {
    try {
      const { whatsappTransactionalEnabled } = await import("@/lib/capability-flags");
      if (whatsappTransactionalEnabled()) {
        const { enqueueSessionEndReviewWhatsApp } = await import(
          "@/lib/whatsapp/transactional.server"
        );
        await enqueueSessionEndReviewWhatsApp(String(session.id));
      }
    } catch {
      /* optional WhatsApp review dispatch must never fail session article processing */
    }
  }
  const current = await refreshFactsForArticle(client, article, facts);
  const metadata = current.metadata && typeof current.metadata === "object" ? current.metadata : {};
  if (isPrivateSession(session)) {
    if (current.status !== "draft" || metadata.ai_status !== "skipped_private"
        || metadata.indexable !== false || metadata.index_reason !== "private_session"
        || (requiresLegacyEnrichment && current === article)) {
      await updateArticle(client, current, {
        status: "draft",
        metadata: {
          ...metadata,
          ai_status: "skipped_private",
          indexable: false,
          index_reason: "private_session",
        },
      });
    }
    return { refreshed: current !== article, ai: "skipped" as const };
  }
  if (facts.session.isCancelled) {
    const template = renderSessionArticleTemplate(facts);
    const visibleCopyChanged = metadata.auto !== false && template.body_md !== current.body_md;
    if (current.status !== "published" || metadata.ai_status !== "cancelled"
        || metadata.indexable !== false || metadata.index_reason !== "cancelled_session"
        || visibleCopyChanged || (requiresLegacyEnrichment && current === article)) {
      await updateArticle(client, current, {
        ...(metadata.auto === false ? {} : { body_md: template.body_md }),
        status: "published",
        metadata: {
          ...metadata,
          ai_status: "cancelled",
          indexable: false,
          index_reason: "cancelled_session",
        },
      });
    }
    return { refreshed: current !== article, ai: "skipped" as const };
  }
  if (metadata.auto === false || !["pending", "failed"].includes(String(metadata.ai_status))) {
    // A ready/manual-locked story with unchanged source facts needs no UPDATE.
    // pg_trigger articles_set_updated_at would otherwise announce fake freshness
    // in sitemaps, Article.dateModified and the store's public change history.
    if (requiresLegacyEnrichment && current === article) {
      await updateArticle(client, current, { metadata: { ...metadata } });
    }
    return { refreshed: current !== article, ai: "skipped" as const };
  }
  if (aiRetryDeferred(metadata)) {
    // Keep the retry date stable, and rotate the next scheduled selection using
    // a read-only stable-ID window instead of a fake updated_at write.
    if (requiresLegacyEnrichment && current === article) {
      await updateArticle(client, current, { metadata: { ...metadata } });
    }
    return { refreshed: current !== article, ai: "skipped" as const };
  }

  try {
    const copy = await generateAiCopy(facts, fetcher);
    const template = renderSessionArticleTemplate(facts);
    const body = composeAiBody(template.body_md, copy);
    if (!numbersAreGrounded(body, facts)) {
      await updateArticle(client, current, {
        metadata: {
          ...metadata,
          ai_status: "rejected_ungrounded",
          indexable: false,
          index_reason: "ungrounded_ai_copy",
        },
      });
      return { refreshed: current !== article, ai: "rejected" as const };
    }
    const slop = slopLint(body);
    if (slop.length) {
      await updateArticle(client, current, {
        metadata: {
          ...metadata,
          ai_status: "rejected_slop",
          indexable: false,
          index_reason: "slop_copy",
        },
      });
      return { refreshed: current !== article, ai: "rejected" as const };
    }

    let readinessScore = 0;
    try {
      const { buildReadinessReport } = await import("@/lib/admin-articles.functions");
      const readiness = await buildReadinessReport({
        id: current.id,
        slug: current.slug,
        title: template.title,
        body_md: body,
        author_name: current.author_name,
        faq: template.faq.map((item) => ({ q: item.question, a: item.answer })),
        sport_slug: facts.session.sport?.toLowerCase().replace(/[^a-z0-9]+/g, "-") ?? null,
        country_code: current.country_code,
        city: facts.venue.city,
      });
      readinessScore = readiness.score;
    } catch {
      readinessScore = 0;
    }
    const siblingsResult = await safeQuery<any>(
      () =>
        client
          .from("articles")
          .select("id,session_id,body_md")
          .eq("metadata->>session_article", "true")
          .neq("id", current.id)
          .limit(500),
      { data: [] },
    );
    const decision = sessionArticleIndexable(
      { id: current.id, body_md: body, readinessScore },
      facts,
      siblingsResult.data ?? [],
    );
    await updateArticle(client, current, {
      excerpt: copy.intro || template.excerpt,
      body_md: body,
      metadata: {
        ...metadata,
        ai_status: "ready",
        readiness_score: readinessScore,
        indexable: decision.index,
        index_reason: decision.reason,
        facts_hash: factsHash(facts),
        ai_error: null,
        ai_retry_after: null,
        ai_attempts: 0,
      },
    });
    return { refreshed: current !== article, ai: "ready" as const };
  } catch (error) {
    const reason = error instanceof SessionArticleAiError ? error.reason : "generation_failed";
    const attempts = Number(metadata.ai_attempts ?? 0) + 1;
    const exhausted = attempts >= MAX_AI_ATTEMPTS;
    const delayMs = AI_RETRY_DELAYS_MS[Math.min(attempts - 1, AI_RETRY_DELAYS_MS.length - 1)];
    // The deterministic template body is left untouched, so the story stays readable (and noindex) while we wait.
    await updateArticle(client, current, {
      metadata: {
        ...metadata,
        ai_status: "failed",
        ai_error: exhausted ? "retries_exhausted" : reason,
        ai_last_error: reason,
        ai_attempts: attempts,
        ai_retry_after: exhausted ? null : new Date(Date.now() + delayMs).toISOString(),
      },
    });
    console.warn("[session-articles] AI copy not written", { reason, attempts, exhausted });
    return { refreshed: current !== article, ai: "failed" as const };
  }
}

// Belt and braces for the anti-join above: never re-create an article for a
// session whose embedded `articles` relation came back non-empty.
function hasNoLinkedArticle(row: SessionRow): boolean {
  const articles = (row as { articles?: unknown }).articles;
  return articles == null || (Array.isArray(articles) && articles.length === 0);
}

async function findMissingPublicSessions(
  client: SupabaseLike,
  limit: number,
): Promise<SessionRow[]> {
  if (limit <= 0) return [];
  const now = new Date().toISOString();
  const projection = `${SESSION_COLUMNS}, articles!articles_session_id_fkey(id)`;
  const scan = async (upcoming: boolean) => {
    const eligible: SessionRow[] = [];
    const pageSize = Math.max(100, limit * 5);
    for (let offset = 0; offset < 5000 && eligible.length < limit; offset += pageSize) {
      let query = client
        .from("sessions")
        .select(projection)
        .eq("visibility", "public")
        .is("articles", null);
      query = upcoming ? query.gte("start_at", now) : query.lt("start_at", now);
      const result = await safeQuery<any>(
        () => query.order("start_at", { ascending: true }).range(offset, offset + pageSize - 1),
        { data: [] },
      );
      const page = (result.data ?? []) as SessionRow[];
      eligible.push(...page.filter((row) => !isQaSession(row) && hasNoLinkedArticle(row)));
      if (page.length < pageSize) break;
    }
    return eligible.slice(0, limit);
  };
  const upcoming = await scan(true);
  if (upcoming.length >= limit) return upcoming;
  return [...upcoming, ...(await scan(false)).slice(0, limit - upcoming.length)];
}

/**
 * Submits a story URL to IndexNow (Bing, Yandex and the other participating
 * engines) once, on the first pass where it is published and indexable. The
 * success marker stops repeats on later runs and refreshes; a failed submission
 * is retried by a later run, at most MAX_INDEXNOW_ATTEMPTS times in total.
 */
async function submitIndexNowIfIndexable(
  client: SupabaseLike,
  articleId: string,
  indexNowFetcher: typeof fetch,
) {
  const latest = await safeQuery<any>(
    () =>
      client
        .from("articles")
        .select("id,slug,session_id,status,metadata")
        .eq("id", articleId)
        .maybeSingle(),
    { data: null },
  );
  const row = latest.data as ArticleRow | null;
  if (!row?.slug || !row.session_id || row.status !== "published") return;
  const metadata = (row.metadata && typeof row.metadata === "object" ? row.metadata : {}) as Record<
    string,
    any
  >;
  if (metadata.indexable !== true) return;
  if (typeof metadata.indexnow_submitted_at === "string") return;
  const attempts = Number(metadata.indexnow_attempts ?? 0);
  if (attempts >= MAX_INDEXNOW_ATTEMPTS) return;

  const result = await pingIndexNowForRecap(
    {
      sessionId: String(row.session_id),
      url: `${APP_ORIGIN}/blog/${row.slug}`,
      qualifiesForIndex: true,
    },
    indexNowFetcher,
  );
  // A direct metadata write: a submission receipt is not a content change, so updated_at (and sitemap lastmod) stay put.
  const next = result.pinged
    ? {
        ...metadata,
        indexnow_submitted_at: new Date().toISOString(),
        indexnow_attempts: attempts + 1,
        indexnow_last_reason: "submitted",
      }
    : { ...metadata, indexnow_attempts: attempts + 1, indexnow_last_reason: result.reason };
  await safeQuery<any>(
    () => client.from("articles").update({ metadata: next }).eq("id", articleId),
    { error: true },
  );
}

export async function processPendingSessionArticles(
  client: SupabaseLike,
  options: {
    fetcher?: typeof fetch;
    indexNowFetcher?: typeof fetch;
    maxItems?: number;
    budgetMs?: number;
  } = {},
): Promise<{
  processed: number;
  created: number;
  refreshed: number;
  ready: number;
  failed: number;
  skipped: number;
}> {
  const maxItems = Math.max(
    1,
    Math.min(MAX_BATCH_SIZE, Math.floor(options.maxItems ?? MAX_BATCH_SIZE)),
  );
  const fetcher = options.fetcher ?? fetch;
  const indexNowFetcher = options.indexNowFetcher ?? fetch;
  const startedAt = Date.now();
  const budgetMs = options.budgetMs ?? RUN_BUDGET_MS;
  const overBudget = () => Date.now() - startedAt >= budgetMs;
  // Reserve a small part of each run for backfill so a large existing set of
  // articles cannot indefinitely starve older public sessions without one.
  const articleBudget = maxItems > 1 ? Math.max(1, maxItems - Math.ceil(maxItems / 4)) : 1;
  const countResult = await client
    .from("articles")
    .select("id", { count: "exact", head: true })
    .eq("metadata->>session_article", "true");
  if (countResult.error) throw new Error("Could not count session articles for fair processing.");
  const total = Number(countResult.count ?? 0);
  const offset = sessionArticleWindowOffset(total, articleBudget, startedAt);
  const query = client
    .from("articles")
    .select(
      "id,session_id,slug,title,excerpt,body_md,faq,author_name,country_code,status,metadata,updated_at",
    )
    .eq("metadata->>session_article", "true")
    .order("id", { ascending: true });
  const batch = offset > 0
    ? await query.range(offset, offset + articleBudget - 1)
    : await query.limit(articleBudget);
  if (batch.error) throw new Error("Could not load session articles for processing.");

  const articles = (batch.data ?? []) as ArticleRow[];
  const outcomes = { processed: 0, created: 0, refreshed: 0, ready: 0, failed: 0, skipped: 0 };
  for (const article of articles) {
    // Always finish the first item, then stop starting new ones once the run budget is spent.
    if (outcomes.processed > 0 && overBudget()) break;
    let result: Awaited<ReturnType<typeof processOneArticle>>;
    try {
      result = await processOneArticle(client, article, fetcher);
    } catch {
      await updateArticle(client, article, {
        metadata: { ...article.metadata, ai_status: "failed", ai_error: "processing_failed" },
      });
      result = { refreshed: false, ai: "failed" };
    }
    outcomes.processed++;
    await submitIndexNowIfIndexable(client, article.id, indexNowFetcher).catch(() => undefined);
    if (result.refreshed) outcomes.refreshed++;
    if (result.ai === "ready") outcomes.ready++;
    else if (result.ai === "failed") outcomes.failed++;
    else if (result.ai === "skipped") outcomes.skipped++;
  }

  const remaining = maxItems - outcomes.processed;
  if (remaining > 0 && !overBudget()) {
    const missing = await findMissingPublicSessions(client, remaining);
    for (const session of missing) {
      if (overBudget()) break;
      const result = await createSessionArticle(client, session);
      if (result.created) {
        outcomes.created++;
        outcomes.processed++;
      }
    }
  }
  return outcomes;
}
