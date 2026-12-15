import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { getOpenSessionSnapshot, getValidatedSessionSnapshot } from "@/lib/public-discovery-stats.server";
import { isPublicCatalogueEligible } from "@/lib/store-public-catalogue.server";
import { isQaSessionRow, SESSION_QA_POSTGRES_PATTERN } from "@/lib/session-qa";
import type { Database } from "@/integrations/supabase/types";
import type { PostSessionRecap } from "@/lib/home-feed";
import { REVIEW_WINDOW_MS, reviewWindowFor } from "@/lib/session-review/window";
import type { SupabaseClient } from "@supabase/supabase-js";

const EMPTY_FEED = {
  sessions: [] as any[],
  joinedCounts: {} as Record<string, number>,
  preferredDistanceKm: null as number | null,
  liveCount: 0,
  liveSessionId: null as string | null,
  clubs: [] as any[],
  products: [] as any[],
  sponsors: [] as any[],
  whatsapp: [] as any[],
  profile: null as any,
  // Public tiles are unknown (null), never a confident zero, when the feed cannot run.
  stats: {
    sessions: 0,
    mvps: null as number | null,
    hostedSessions: null as number | null,
    hostedSessionsState: null as "error" | "stale" | null,
    validatedSessions: null as number | null,
    validatedSessionsState: null as "error" | "stale" | null,
  },
  featuredTournament: null as any,
  latestPostSessionRecap: null as PostSessionRecap | null,
};

// Part 1 — module-level cache so global stats don't run on every request.
// Adds retry-with-backoff and stale fallback so a single transient blip
// never collapses the tile into a hard "—".
const STAT_TTL_MS = 60_000;
const STAT_STALE_MS = 10 * 60_000; // serve stale up to 10m on failure
const statCache = new Map<string, { v: number; exp: number; staleUntil: number }>();

// Fail fast under DB overload: a query that cannot answer in 5s is aborted
// (PostgREST returns { error }) so the feed degrades through the existing
// fallbacks instead of holding the request/connection open.
const DB_QUERY_TIMEOUT_MS = 5_000;
const dbTimeout = () => AbortSignal.timeout(DB_QUERY_TIMEOUT_MS);

// The route gives up at 7s. Any feed section that cannot answer inside this
// budget is OMITTED, never guessed: a slow recap/MVP read drops its card
// (null count / no recap) instead of holding the request open or inventing a
// number. The deadline leaves ~2s of headroom for the batch and serialization.
// A section that cannot answer in 1.5s is omitted - which is what the feed
// already promises ("OMITTED, never guessed"). At 5s that promise cost the
// full client budget, so one hanging section failed the whole feed.
// DB_QUERY_TIMEOUT_MS stays at 5s: it also aborts the core, non-optional
// reads (sessions, clubs, products), and those must not start failing at 2.5s.
const HOME_SECTION_DEADLINE_MS = 1_500;

export function withDeadline<T>(label: string, work: PromiseLike<T>, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (value: T) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(value);
    };
    timer = setTimeout(() => {
      console.warn(`[home-feed] ${label} exceeded ${HOME_SECTION_DEADLINE_MS}ms — omitting section`);
      finish(fallback);
    }, HOME_SECTION_DEADLINE_MS);
    Promise.resolve(work).then(finish, (err) => {
      console.error(`[home-feed] ${label} failed — omitting section`, err);
      finish(fallback);
    });
  });
}

function delay(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

async function cachedGlobalStat(
  key: string,
  run: () => PromiseLike<{ count: number | null; error: unknown }>,
) {
  const hit = statCache.get(key);
  const now = Date.now();
  if (hit && hit.exp > now) {
    return { count: hit.v, error: null, data: null, stale: false };
  }

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res: any = await run();
      if (!res?.error) {
        const c = Number(res?.count ?? 0);
        statCache.set(key, { v: c, exp: now + STAT_TTL_MS, staleUntil: now + STAT_STALE_MS });
        return { ...res, count: c, stale: false };
      }
      lastErr = res.error;
    } catch (e) {
      lastErr = e;
    }
    if (attempt === 0) await delay(120); // small backoff between attempts
  }

  // Final failure: serve stale value if we still have one, else surface error.
  if (hit && hit.staleUntil > now) {
    console.warn(`[home-stats] ${key} failed, serving stale`, lastErr);
    return { count: hit.v, error: null, data: null, stale: true };
  }
  console.error(`[home-stats] ${key} failed with no cache`, lastErr);
  return { count: null, error: lastErr, data: null, stale: false };
}

// ── Public proof-tile counts ───────────────────────────────────────────────
// Both helpers return { count: null, error } when a read fails. A failure is
// never reported as zero (spec 021 FR-004).
const COUNT_PAGE = 1000;

// PostgREST's exact head count is unbounded by the default 1000-row response cap.
// The shared pattern is tested against PostgreSQL separately in session-qa-pglite.cjs.
export async function countHostedSessions(
  sb: any,
): Promise<{ count: number | null; error: unknown }> {
  const res = await sb
    .from("sessions")
    .select("id", { count: "exact", head: true })
    .eq("visibility", "public")
    .neq("status", "cancelled")
    .not("title", "match", SESSION_QA_POSTGRES_PATTERN)
    .abortSignal(dbTimeout());
  if (res.error) return { count: null, error: res.error };
  if (typeof res.count !== "number") return { count: null, error: new Error("count_unavailable") };
  return { count: res.count, error: null };
}

async function readEveryRow(
  page: (from: number, to: number) => PromiseLike<PageRead>,
  totalCount: number,
): Promise<{ rows: Record<string, unknown>[]; error: unknown }> {
  // Pages are independent: start every page request before awaiting any of them,
  // so a 3-page read costs ONE 5s budget instead of three serial 5s hops.
  const pages: Array<PromiseLike<PageRead>> = [];
  for (let from = 0; from < totalCount; from += COUNT_PAGE) {
    const to = Math.min(from + COUNT_PAGE - 1, totalCount - 1);
    pages.push(page(from, to));
  }
  const results = await Promise.all(pages);
  const rows: Record<string, unknown>[] = [];
  for (let index = 0; index < results.length; index++) {
    const res = results[index];
    const from = index * COUNT_PAGE;
    const to = Math.min(from + COUNT_PAGE - 1, totalCount - 1);
    if (res.error) return { rows: [], error: res.error };
    const pageRows = res.data ?? [];
    if (pageRows.length !== to - from + 1)
      return { rows: [], error: new Error("row_count_mismatch") };
    rows.push(...pageRows);
  }
  return { rows, error: null };
}

async function distinctPlayerIds(
  sb: any,
  table: string,
  column: string,
): Promise<{ ids: string[] | null; error: unknown }> {
  const head = await sb
    .from(table)
    .select("id", { count: "exact", head: true })
    .not(column, "is", null)
    .abortSignal(dbTimeout());
  if (head.error) return { ids: null, error: head.error };
  if (typeof head.count !== "number") return { ids: null, error: new Error("count_unavailable") };
  const res = await readEveryRow(
    (from, to) =>
      sb
        .from(table)
        .select(column)
        .not(column, "is", null)
        .order("id", { ascending: true })
        .range(from, to)
        .abortSignal(dbTimeout()),
    head.count,
  );
  if (res.error) return { ids: null, error: res.error };
  return {
    ids: res.rows.map((r) => r[column]).filter((v): v is string => typeof v === "string"),
    error: null,
  };
}

/**
 * Distinct players honoured with an MVP: the union of session MVP awards and tournament
 * match MVPs, so a player with several awards counts once. League MVP votes are
 * votes, not decided awards, and are never counted here.
 * Server-only callers MUST pass supabaseAdmin: session_mvp_awards has no anon
 * SELECT grant. Only the numeric aggregate is returned to public Home.
 */
export async function countMvpPlayers(sb: any): Promise<{ count: number | null; error: unknown }> {
  const [awards, matches] = await Promise.all([
    distinctPlayerIds(sb, "session_mvp_awards", "user_id"),
    distinctPlayerIds(sb, "tournament_matches", "mvp_user_id"),
  ]);
  const error = awards.error ?? matches.error;
  if (error) return { count: null, error };
  return { count: new Set([...(awards.ids ?? []), ...(matches.ids ?? [])]).size, error: null };
}

type PageRead = { data: Record<string, unknown>[] | null; count: number | null; error: unknown };
type EndedSessionCandidate = Pick<
  Database["public"]["Tables"]["sessions"]["Row"],
  "id" | "title" | "slug" | "end_at" | "host_id" | "status" | "visibility"
>;
type AttendedSessionCandidate = { session: EndedSessionCandidate | null };

/**
 * The viewer's own "already reviewed" flag for one session.
 *
 * `session_reviews.reviewer_id` is deliberately NOT granted to `authenticated`
 * (migration 20261022097000_session_reviews.sql — column allowlist), because
 * every visible review is readable by any member and the column would map
 * public reviews to reviewer ids. So this read runs with the SERVICE ROLE and
 * authorizes the caller first:
 *
 *   1. Authorization proof: `session_participants` must hold a row for exactly
 *      (session_id, user_id) with status 'attended' AND a non-null attended_at.
 *      Without that proof no `session_reviews` row is read at all.
 *   2. Only the EXISTENCE of the caller's own review row is returned. Reviewer
 *      identity never leaves this function.
 *
 * Callers must pass a service-role client (never the viewer's token client).
 */
export async function callerHasReviewedSession(
  admin: any,
  sessionId: string,
  userId: string,
): Promise<{ reviewed: boolean; error: unknown }> {
  const attendance = await admin
    .from("session_participants")
    .select("status,attended_at")
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();
  if (attendance?.error) return { reviewed: false, error: attendance.error };
  const proof = (attendance?.data ?? null) as
    | { status?: string | null; attended_at?: string | null }
    | null;
  if (!proof || proof.status !== "attended" || !proof.attended_at) {
    // Not an attendee of this session: no review read, no flag.
    return { reviewed: false, error: null };
  }

  const review = await admin
    .from("session_reviews")
    .select("id")
    .eq("session_id", sessionId)
    .eq("reviewer_id", userId)
    .maybeSingle();
  if (review?.error) return { reviewed: false, error: review.error };
  return { reviewed: Boolean(review?.data), error: null };
}

export async function getLatestPostSessionRecap(
  sb: SupabaseClient<Database>,
  userId: string,
  now: Date,
  // Service-role client, supplied by the caller from inside its `.handler()` body.
  // `session_reviews.reviewer_id` is not granted to `authenticated`, so the
  // already-reviewed check cannot run on the viewer's token client. Omitted (focused
  // unit tests) => treated as not reviewed; the production caller always passes it.
  supabaseAdmin?: any,
): Promise<PostSessionRecap | null> {
  const upperBound = now.toISOString();
  const lowerBound = new Date(now.getTime() - REVIEW_WINDOW_MS).toISOString();
  const hostPromise = sb
    .from("sessions")
    .select("id,title,slug,end_at,host_id,status,visibility")
    .eq("host_id", userId)
    .eq("visibility", "public")
    .neq("status", "cancelled")
    .gte("end_at", lowerBound)
    .lte("end_at", upperBound)
    .not("title", "match", SESSION_QA_POSTGRES_PATTERN)
    .order("end_at", { ascending: false })
    .order("id", { ascending: true })
    .limit(1)
    .abortSignal(dbTimeout());
  // Embedded ordering sorts children, not parent participant rows. Count the
  // viewer's eligible rows, then read every page CONCURRENTLY (page 0 alongside
  // the count and the host read) instead of walking pages serially.
  const attendancePage = (from: number, to: number) =>
    sb
      .from("session_participants")
      .select("status,session:session_id!inner(id,title,slug,end_at,host_id,status,visibility)")
      .eq("user_id", userId)
      .eq("status", "attended")
      .not("attended_at", "is", null)
      .neq("session.status", "cancelled")
      .eq("session.visibility", "public")
      .gte("session.end_at", lowerBound)
      .lte("session.end_at", upperBound)
      .not("session.title", "match", SESSION_QA_POSTGRES_PATTERN)
      .order("id", { ascending: true })
      .range(from, to)
      .abortSignal(dbTimeout());
  const attendanceCountQ = sb
    .from("session_participants")
    .select("status,session:session_id!inner(id,title,slug,end_at,host_id,status,visibility)", {
      count: "exact",
      head: true,
    })
    .eq("user_id", userId)
    .eq("status", "attended")
    .not("attended_at", "is", null)
    .neq("session.status", "cancelled")
    .eq("session.visibility", "public")
    .gte("session.end_at", lowerBound)
    .lte("session.end_at", upperBound)
    .not("session.title", "match", SESSION_QA_POSTGRES_PATTERN)
    .abortSignal(dbTimeout());

  const [hostedResult, attendanceCount, firstPage] = await Promise.all([
    hostPromise,
    attendanceCountQ,
    attendancePage(0, COUNT_PAGE - 1),
  ]);
  if (hostedResult.error || attendanceCount.error || firstPage.error) return null;
  // The exact count sizes the concurrent page reads. Without it we cannot know
  // how many pages exist, so the card is omitted rather than truncated/guessed.
  if (typeof attendanceCount.count !== "number") return null;

  const attended: AttendedSessionCandidate[] = [
    ...((firstPage.data ?? []) as AttendedSessionCandidate[]),
  ];
  const total = attendanceCount.count;
  const remaining = [];
  for (let from = COUNT_PAGE; from < total; from += COUNT_PAGE) {
    remaining.push(attendancePage(from, Math.min(from + COUNT_PAGE - 1, total - 1)));
  }
  const restPages = await Promise.all(remaining);
  for (const page of restPages) {
    if (page.error) return null;
    attended.push(...((page.data ?? []) as AttendedSessionCandidate[]));
  }

  const candidates: Array<{ session: EndedSessionCandidate; role: "host" | "attended" }> = [];
  for (const session of hostedResult.data ?? []) {
    if (isQaSessionRow(session)) continue;
    const window = reviewWindowFor({ endAt: session.end_at, status: session.status, now });
    if (window.state === "open" && session.end_at)
      candidates.push({ session: session as EndedSessionCandidate, role: "host" });
  }
  for (const participation of attended) {
    const session = participation.session;
    if (!session || isQaSessionRow(session)) continue;
    const window = reviewWindowFor({ endAt: session.end_at, status: session.status, now });
    if (window.state === "open" && session.end_at)
      candidates.push({ session, role: session.host_id === userId ? "host" : "attended" });
  }
  candidates.sort(
    (a, b) =>
      Date.parse(b.session.end_at ?? "") - Date.parse(a.session.end_at ?? "") ||
      a.session.id.localeCompare(b.session.id) ||
      (a.role === "host" ? -1 : 1),
  );
  const latest = candidates[0];
  if (!latest?.session.end_at) return null;

  let alreadyReviewed = false;
  if (latest.role === "attended" && supabaseAdmin) {
    // Service-role read: `reviewer_id` is not granted to `authenticated`.
    // callerHasReviewedSession proves attendance before reading the review row
    // and returns a boolean only (never reviewer identity).
    const state = await callerHasReviewedSession(supabaseAdmin, latest.session.id, userId);
    if (state.error) return null;
    alreadyReviewed = state.reviewed;
  }
  return {
    id: latest.session.id,
    title: latest.session.title,
    slug: latest.session.slug,
    endAt: latest.session.end_at,
    role: latest.role,
    alreadyReviewed,
  };
}

/**
 * Home feed loader.
 *
 * Auth is checked INLINE (not via requireSupabaseAuth middleware) so an
 * unauthenticated/transient-session call returns an empty feed with HTTP 200
 * instead of throwing a Response 401. A thrown 401 surfaces in Lovable's
 * runtime-error reporter as "[object Response]" + blank screen.
 *
 * Each of the parallel queries is wrapped in Promise.allSettled so that a
 * single broken table, RLS regression, or transient error never collapses
 * the entire home page.
 */
export const getHomeFeed = createServerFn({ method: "POST" }).handler(async () => {
  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    console.error("[home-feed] missing Supabase env");
    return EMPTY_FEED;
  }

  const request = getRequest();
  const authHeader = request?.headers?.get("authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";

  const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    global: token ? { headers: { Authorization: `Bearer ${token}` } } : {},
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });

  // `session_reviews.reviewer_id` is not granted to `authenticated`, so the
  // already-reviewed check needs the service-role client. This .handler() body is
  // the only legal place to import it (guardrail-no-node-builtins pins that).
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  // Public surfaces always render; user-scoped slots (profile, my joins)
  // require a valid token. Global MVPs are a server-only public aggregate.
  let userId: string | null = null;
  if (token) {
    const { data: claimsData } = await supabase.auth.getClaims(token);
    userId = claimsData?.claims?.sub ?? null;
  }

  const nowIso = new Date().toISOString();
  const weekIso = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();

  const noopMaybe = Promise.resolve({ data: null, error: null });

  // Helper: unwrap an allSettled result, returning `fallback` on rejection
  // or on Supabase's "data:null,error:non-null" shape. Logs to server for
  // observability without breaking the request.
  const safe = <T>(
    label: string,
    r: PromiseSettledResult<{ data: T | null; error: unknown } | any>,
    fallback: T,
  ): T => {
    if (r.status === "rejected") {
      console.error(`[home-feed] ${label} rejected`, r.reason);
      return fallback;
    }
    const v = r.value as any;
    if (v && v.error) {
      console.error(`[home-feed] ${label} error`, v.error?.message ?? v.error);
      return (v.data as T) ?? fallback;
    }
    return (v?.data as T) ?? fallback;
  };

  const sessionsQ = supabase
    .from("sessions")
    .select(
      "id,title,venue_name,venue_address,city,lat,lng,start_at,capacity,fee_cents,currency,status,sport_id,host_id,joins_locked,visibility,access,venue_type,sports(name,slug)",
    )
    .gte("start_at", nowIso)
    .neq("status", "cancelled")
    .order("start_at", { ascending: true })
    .limit(8)
    .abortSignal(dbTimeout());

  const productsQ = supabase
    .from("store_public_products")
    .select("id,slug,title,price_cents,currency")
    .order("created_at", { ascending: false })
    .limit(4)
    .abortSignal(dbTimeout());

  // RT-07 — collapse the serial waterfall. The follow-up reads (product
  // images, participant counts, host profiles) used to wait for the ENTIRE
  // 10-query batch before starting, adding three serial Supabase hops to
  // every feed load. They are chained onto their own input query instead:
  // each starts the moment its input lands and overlaps the rest of the
  // batch (sponsors, whatsapp, stats, tournament). Same queries, same RLS
  // semantics, same single request each — only the scheduling changes.
  // All three carry their own fallback so a partial failure degrades to a
  // card without artwork / without capacity hints / without host row, never
  // a failed feed.
  const productImagesQ: Promise<Map<string, any[]>> = Promise.resolve(productsQ)
    .then(({ data: productRows }) => {
      const rows = (productRows ?? []) as any[];
      if (rows.length === 0) return new Map<string, any[]>();
      return supabase
        .from("store_public_product_images")
        .select("product_id,url,position")
        .in(
          "product_id",
          rows.map((p: any) => String(p.id)),
        )
        .abortSignal(dbTimeout())
        .then(({ data: images }) => {
          const byProduct = new Map<string, any[]>();
          for (const image of images ?? []) {
            if (!image.product_id) continue;
            const bucket = byProduct.get(image.product_id) ?? [];
            bucket.push(image);
            byProduct.set(image.product_id, bucket);
          }
          return byProduct;
        });
    })
    .catch((err) => {
      console.error("[home-feed] product images error", err);
      return new Map<string, any[]>();
    });

  const participantCountsQ: Promise<Record<string, number>> = Promise.resolve(sessionsQ)
    .then(({ data: sessionRows }) => {
      const ids = ((sessionRows ?? []) as any[]).map((s: any) => s?.id).filter(Boolean);
      if (ids.length === 0) return {};
      return supabase
        .from("session_participants")
        .select("session_id")
        .in("session_id", ids)
        .in("status", ["joined", "attended"])
        .abortSignal(dbTimeout())
        .then(({ data: parts }) => {
          const joinedCounts: Record<string, number> = {};
          for (const p of parts ?? []) {
            const sid = (p as any).session_id as string;
            if (sid) joinedCounts[sid] = (joinedCounts[sid] ?? 0) + 1;
          }
          return joinedCounts;
        });
    })
    .catch((err) => {
      console.error("[home-feed] joinedCounts error", err);
      return {};
    });

  const hostProfilesQ: Promise<
    Record<
      string,
      {
        name: string | null;
        avatar: string | null;
        tier: string | null;
        verified: boolean;
        verified_trigger: string | null;
      }
    >
  > = Promise.resolve(sessionsQ)
    .then(({ data: sessionRows }) => {
      const hostIds = Array.from(
        new Set(((sessionRows ?? []) as any[]).map((s: any) => s?.host_id).filter(Boolean)),
      ) as string[];
      if (hostIds.length === 0) return {};
      return supabase
        .from("profiles")
        .select("id,display_name,username,avatar_url,display_tier,is_verified,verified_trigger")
        .in("id", hostIds)
        .abortSignal(dbTimeout())
        .then(({ data: hostRows }) => {
          const hostMap: Record<
            string,
            {
              name: string | null;
              avatar: string | null;
              tier: string | null;
              verified: boolean;
              verified_trigger: string | null;
            }
          > = {};
          for (const p of hostRows ?? []) {
            hostMap[(p as any).id] = {
              name: (p as any).display_name ?? (p as any).username ?? null,
              avatar: (p as any).avatar_url ?? null,
              tier: (p as any).display_tier ?? null,
              verified: !!(p as any).is_verified,
              verified_trigger: (p as any).verified_trigger ?? null,
            };
          }
          return hostMap;
        });
    })
    .catch((err) => {
      console.error("[home-feed] host profiles error", err);
      return {};
    });

  const results = await Promise.allSettled([
    sessionsQ,

    supabase
      .from("clubs")
      .select("id,name,logo_url,banner_url,region,member_count,sports(name)")
      .order("featured", { ascending: false })
      .order("member_count", { ascending: false })
      .limit(8)
      .abortSignal(dbTimeout()),
    // Public catalogue contract, not the raw table (migration 20260907040000).
    // The embed is gone with it: images are hydrated above, so a home page can
    // never render a product card with a silently empty image array.
    productsQ,
    supabase
      .from("sponsors")
      .select("id,name,logo_url,website,tier")
      .eq("active", true)
      .eq("homepage_visible", true)
      .order("sort_order", { ascending: true })
      .limit(8)
      .abortSignal(dbTimeout()),
    supabase
      .from("whatsapp_groups")
      .select("id,name,region,members_estimate,verified,invite_url")
      .order("verified", { ascending: false })
      .order("members_estimate", { ascending: false })
      .limit(5)
      .abortSignal(dbTimeout()),
    userId
      ? supabase
          .from("profiles")
          .select("display_name")
          .eq("id", userId)
          .abortSignal(dbTimeout())
          .maybeSingle()
      : noopMaybe,
    // Part 1 — Home global stats: counts are app-wide, not personal.
    // 021 FR-003: open sessions come from the shared public snapshot so Home and
    // /play can never disagree, and private/cancelled/past rows are excluded.
    getOpenSessionSnapshot({ asOf: new Date(nowIso) }).then((snapshot) => ({
      count: snapshot.openSessions.value,
      error:
        snapshot.openSessions.state === "error" ? new Error("open_sessions_unavailable") : null,
      data: null,
      stale: snapshot.openSessions.state === "stale",
    })),
    // Index 7 — MVP proof tile. Paginated reads run concurrently and are capped
    // by the section deadline: an over-budget read becomes an unknown count, never 0.
    withDeadline<{ count: number | null; error: unknown; data: null; stale: boolean }>(
      "mvps_total",
      cachedGlobalStat("mvps_total", () => countMvpPlayers(supabaseAdmin)),
      { count: null, error: new Error("deadline_exceeded"), data: null, stale: false },
    ),
    supabase
      .from("tournaments")
      .select("id,name,starts_at,banner_url")
      .gte("starts_at", nowIso)
      .lte("starts_at", weekIso)
      .order("starts_at", { ascending: true })
      .limit(1)
      .abortSignal(dbTimeout())
      .maybeSingle(),
    withDeadline<{ count: number | null; error: unknown; data: null; stale: boolean }>(
      "clubs_joinable",
      cachedGlobalStat("clubs_joinable", () =>
        supabase
          .from("clubs")
          .select("id", { count: "exact", head: true })
          .eq("is_public", true)
          .abortSignal(dbTimeout()),
      ),
      { count: null, error: new Error("deadline_exceeded"), data: null, stale: false },
    ),
    // Index 10 — historical hosted count, kept separate from verified proof.
    withDeadline<{ count: number | null; error: unknown; data: null; stale: boolean }>(
      "sessions_hosted",
      cachedGlobalStat("sessions_hosted", () => countHostedSessions(supabase)),
      { count: null, error: new Error("deadline_exceeded"), data: null, stale: false },
    ),
    // Index 11 — post-session recap. Over-budget reads are omitted (null), never
    // replaced with a guessed card.
    userId
      ? withDeadline<PostSessionRecap | null>(
          "post_session_recap",
          getLatestPostSessionRecap(supabase, userId, new Date(nowIso), supabaseAdmin),
          null,
        )
      : Promise.resolve(null),
    // Index 12 — A90 public validated-session metric (distinct from hosted and
    // open). This is the same service-only, QA-excluding snapshot used by /play.
    withDeadline<{ count: number | null; error: unknown; data: null; stale: boolean }>(
      "sessions_validated",
      getValidatedSessionSnapshot({ asOf: new Date(nowIso) }).then((snapshot) => ({
        count: snapshot.validatedSessions.value,
        error: snapshot.validatedSessions.state === "error"
          ? new Error("validated_sessions_unavailable") : null,
        data: null,
        stale: snapshot.validatedSessions.state === "stale",
      })),
      { count: null, error: new Error("deadline_exceeded"), data: null, stale: false },
    ),
  ]);

  const sessions = safe<any[]>("sessions", results[0], []);
  const clubs = safe<any[]>("clubs", results[1], []);
  const productRows = safe<any[]>("products", results[2], []).filter(isPublicCatalogueEligible);
  // Follow-up hydration already raced the batch (see RT-07 note above) —
  // await the three chained promises here. Each resolved to its fallback on
  // failure, so no extra try/catch is needed.
  // These are decoration on top of the feed (artwork, capacity hints, host row).
  // Without a deadline a slow `sessions` read pushes them past the client's 7s.
  const [byProduct, joinedCounts, hostMap] = await Promise.all([
    withDeadline("product_images", productImagesQ, new Map<string, any[]>()),
    withDeadline("joined_counts", participantCountsQ, {} as Record<string, number>),
    withDeadline("host_profiles", hostProfilesQ, {} as Record<string, any>),
  ]);
  const products = productRows.map((p: any) => ({
    ...p,
    product_images: byProduct.get(p.id) ?? [],
  }));
  const sponsors = safe<any[]>("sponsors", results[3], []);
  const whatsapp = safe<any[]>("whatsapp", results[4], []);
  const profile = safe<any>("profile", results[5], null);
  // For head:true count queries, the count lives on the value, not on data.
  const myJoinsCount =
    results[6].status === "fulfilled" && !(results[6].value as any)?.stale
      ? ((results[6].value as any)?.count ?? null)
      : null;
  // Index 6 resolves to the mapper's `{count, error, stale}` (see the snapshot read above),
  // NOT to the raw OpenSessionSnapshot. A stale value is shown as a count; an error or an
  // unresolved read becomes null so the tile reports "unknown" instead of a confident zero.
  const openSessionsRead = results[6].status === "fulfilled" ? (results[6].value as any) : null;
  const openSessionsCount =
    openSessionsRead && openSessionsRead.error == null ? (openSessionsRead.count ?? null) : null;
  const mvpCount =
    results[7].status === "fulfilled" && !(results[7].value as any)?.stale
      ? ((results[7].value as any)?.count ?? null)
      : null;
  const featuredTournament = safe<any>("tournament", results[8], null);
  const myClubsCount =
    results[9].status === "fulfilled" && !(results[9].value as any)?.stale
      ? ((results[9].value as any)?.count ?? null)
      : null;
  // Index 10 — hosted sessions. A rejected or errored read is "error" with no count, never zero.
  const hostedRead = results[10].status === "fulfilled" ? (results[10].value as any) : null;
  const hostedSessionsCount =
    hostedRead && !hostedRead.stale && hostedRead.error == null ? (hostedRead.count ?? null) : null;
  const hostedSessionsState: "error" | "stale" | null =
    results[10].status === "rejected" || hostedRead?.error != null
      ? "error"
      : hostedRead?.stale
        ? "stale"
        : null;
  const recapResult = results[11];
  const latestPostSessionRecap = recapResult.status === "fulfilled" ? recapResult.value : null;
  const validatedRead = results[12].status === "fulfilled" ? (results[12].value as any) : null;
  const validatedSessionsCount =
    validatedRead && !validatedRead.stale && validatedRead.error == null
      ? (validatedRead.count ?? null) : null;
  const validatedSessionsState: "error" | "stale" | null =
    results[12].status === "rejected" || validatedRead?.error != null
      ? "error"
      : validatedRead?.stale ? "stale" : null;

  // live sessions = starting within next 90 minutes
  const cutoff = Date.now() + 90 * 60 * 1000;
  const live = sessions.filter((s: any) => s?.start_at && new Date(s.start_at).getTime() <= cutoff);

  const enrichedSessions = sessions.map((s: any) => {
    const h = s?.host_id ? hostMap[s.host_id] : null;
    return {
      ...s,
      host_name: h?.name ?? null,
      host_avatar_url: h?.avatar ?? null,
      host_tier: h?.tier ?? null,
      host_is_verified: h?.verified ?? false,
      host_verified_trigger: h?.verified_trigger ?? null,
    };
  });

  return {
    sessions: enrichedSessions,
    joinedCounts,
    preferredDistanceKm: null as number | null,
    liveCount: live.length,
    liveSessionId: live[0]?.id ?? null,
    clubs,
    products,
    sponsors,
    whatsapp,
    profile,
    latestPostSessionRecap,
    // 021 FR-003 — `openSessions` is the APP-WIDE public count (the shared snapshot).
    // `sessions` stays the personal joined count it has always been; the proof tile
    // must read `openSessions`, never a personal number under a public label.
    // "validatedSessions" alone feeds Home's attendance-verified proof tile.
    // "hostedSessions" remains available for separate hosting/admin reporting.
    stats: { sessions: myJoinsCount, mvps: mvpCount, clubs: myClubsCount, openSessions: openSessionsCount,
      openSessionsState: openSessionsRead?.error != null ? "error" : openSessionsRead?.stale ? "stale" : null,
      hostedSessions: hostedSessionsCount, hostedSessionsState,
      validatedSessions: validatedSessionsCount, validatedSessionsState },
    featuredTournament,
  };
});
