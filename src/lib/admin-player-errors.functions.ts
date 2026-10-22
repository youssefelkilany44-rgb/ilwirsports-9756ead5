/**
 * Admin/staff-only: one player's client errors for today (022 / lane DX / T151).
 *
 * WHY `client_error_occurrences` AND NOT `client_errors`
 * ------------------------------------------------------
 * `client_errors.user_id` exists and is written, but it is NOT a per-user
 * key. The dedupe key is `source::message::normalisedStack`, which is
 * user-INDEPENDENT, so two players hitting the same error land on ONE row
 * and the upsert keeps `user_id = coalesce(excluded.user_id,
 * client_errors.user_id)` — i.e. whoever reported it first. Counting
 * `client_errors` by `user_id` would attribute a shared crash to the wrong
 * player and show zero for everybody else, which is a wrong number on a
 * member's profile and therefore worse than no panel.
 *
 * `client_error_occurrences` is one row per occurrence with
 * `user_id = auth.uid()` every time (migration 20260702184222), indexed by
 * `ceo_user_idx`. That is the key that actually identifies the player.
 *
 * PRIVACY BOUNDARY
 * ----------------
 * The reporter accepts arbitrary client text, so `source`, `message` and
 * `route` are untrusted even though staff reads the rows. The query selects
 * only those cause fields plus the timestamp; `groupErrorCauses` returns
 * allowlisted source/message labels and a static route root, replacing all
 * unknown values with generic labels. It never returns the requested userId.
 * `stack`, `context`, `user_agent_summary` and `browser_instance_hash` are
 * never selected. The occurrences table has no stack column, so "no stack"
 * is structural rather than a promise a future edit could break by adding a
 * join.
 *
 * WHAT THIS COUNT CANNOT SEE (stated on the card, not hidden)
 * -----------------------------------------------------------
 *   - the legacy `report_client_error` fallback writes NO occurrence row;
 *   - the anonymous `/api/public/log-error` path writes NO occurrence row;
 *   - `prune_client_error_occurrences` deletes old rows by design.
 * So an empty panel is NOT proof the player never hit an error.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertStaffRole } from "@/lib/staff-guard.server";

const Input = z.object({ userId: z.string().uuid() });

/** One readable cause: what broke, where, how often, when it was last seen. */
export type PlayerErrorCause = {
  source: string;
  message: string;
  route: string | null;
  count: number;
  last_seen_at: string;
};

export type PlayerErrorSummary = {
  /** UTC day boundaries. The window is stated on the card so nobody reads a
   *  stale "today" as a live figure. */
  window: { from: string; to: string };
  totalToday: number;
  distinctCauses: number;
  causes: PlayerErrorCause[];
  /** True when more rows existed than the cap, so the count is a floor. */
  capped: boolean;
};

/** Rows pulled before grouping. Occurrences are pruned, so this is generous
 *  without being unbounded. */
const ROW_CAP = 500;

/** Only fixed, code-owned source labels may leave this function. The reporter
 * accepts client input, so even its `source` field is not trusted. */
const SAFE_SOURCES = new Set([
  "react",
  "react-query",
  "react-query-boundary",
  "mutation",
  "fcm",
  "fcm-registration",
  "router.defaultErrorComponent",
  "backend-fetch-diagnostics",
  "session-expired-sheet.signin",
  "admin-article-hero-status",
  "admin-article-link-readiness",
  "media-upload",
  "presence-heartbeat",
  "admin-nav-preferences",
  "admin-diagnostics-preference",
  "auth-fallback",
  "auth-boot",
  "oauth-callback",
  "clubs.new.resumeDraft",
  "chunk-load",
  "dm-media-storage",
  "module-init",
  "global-error",
  "image-compression",
  "native-bridge-misuse",
  "root-error-boundary",
  "root-react-boundary",
  "dm-chat-tab",
  "invite-deep-link",
  "session-detail",
  "home-feed",
  "AiPlanCard",
  "clubs-tab",
  "sessions-tab",
  "store-tab",
  "store-promo-banner",
  "store-early-access",
  "store-membership-banner",
  "admin-activity-timeline",
  "clubs.team.new.resumeDraft",
  "compete.refresh-snapshot",
  "walkthrough.unknown_target",
  "walkthrough.cta_click",
  "walkthrough.cta_timeout",
  "walkthrough.cta_retry",
  "walkthrough.fetch_failed",
]);

/** Exact message allowlist. Arbitrary error text can contain user data, so an
 * unknown message becomes a useful but non-identifying generic cause. */
const SAFE_MESSAGES = new Map<string, string>([
  ["Failed to fetch", "Network request failed"],
  ["Network request failed", "Network request failed"],
  ["NetworkError when attempting to fetch resource.", "Network request failed"],
  ["Load failed", "Network request failed"],
  ["The operation was aborted.", "Request was cancelled"],
  ["AbortError", "Request was cancelled"],
  ["Token expired", "Authentication token expired"],
]);

const GENERIC_SOURCE = "client";
const GENERIC_MESSAGE = "Client error (details withheld)";
const GENERIC_ROUTE = "Other route";
const SAFE_ROUTE_ROOTS = new Set([
  "_tabs",
  "admin",
  "auth",
  "blog",
  "clubs",
  "deep",
  "dm",
  "journal",
  "leagues",
  "play",
  "profile",
  "sessions",
  "settings",
  "store",
  "tournaments",
]);

function safeSource(source?: string | null): string {
  return source && SAFE_SOURCES.has(source) ? source : GENERIC_SOURCE;
}

function safeMessage(message?: string | null): string {
  return (message && SAFE_MESSAGES.get(message)) || GENERIC_MESSAGE;
}

/** Keep only an allowlisted static route root; all dynamic path/query data is
 * discarded before the cause reaches the server-function result. */
function safeRoute(route?: string | null): string | null {
  if (!route) return null;
  const pathname = route.split(/[?#]/, 1)[0];
  if (pathname === "/") return "/";
  const root = pathname.split("/").filter(Boolean)[0];
  return root && SAFE_ROUTE_ROOTS.has(root) ? `/${root}` : GENERIC_ROUTE;
}

function startOfUtcToday(now: Date): Date {
  const d = new Date(now);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

/**
 * Normalize untrusted client fields into readable, allowlisted causes.
 *
 * The grouping key is `source::message` after allowlisting. `route` is
 * deliberately NOT part of it: the same cause reached from two routes is
 * one cause, and splitting it would hide the volume behind a longer list.
 * The route shown is the one from the most recent occurrence, which is the
 * one staff would reproduce first.
 *
 * Exported so the test can pin the grouping without a database.
 */
export function groupErrorCauses(
  rows: Array<{ source?: string | null; message?: string | null; route?: string | null; occurred_at?: string }>,
): PlayerErrorCause[] {
  const byKey = new Map<string, PlayerErrorCause>();
  for (const r of rows) {
    const source = safeSource(r.source);
    const message = safeMessage(r.message);
    const route = safeRoute(r.route);
    const at = r.occurred_at ?? new Date(0).toISOString();
    const key = `${source}::${message}`;
    const found = byKey.get(key);
    if (found) {
      found.count += 1;
      if (at >= found.last_seen_at) {
        found.last_seen_at = at;
        found.route = route;
      }
    } else {
      byKey.set(key, { source, message, route, count: 1, last_seen_at: at });
    }
  }
  // Busiest first, then most recent — a single repeated crash should be the
  // first thing staff reads.
  return [...byKey.values()].sort(
    (a, b) => b.count - a.count || (a.last_seen_at < b.last_seen_at ? 1 : -1),
  );
}

export const getPlayerErrorSummary = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => Input.parse(d ?? {}))
  .handler(async ({ data, context }): Promise<PlayerErrorSummary> => {
    const { supabase, userId: actorId } = context as any;
    await assertStaffRole(supabase, actorId, ["admin", "super_admin", "moderator"]);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date();
    const from = startOfUtcToday(now);

    const { data: rows, error } = await supabaseAdmin
      .from("client_error_occurrences")
      // No stack. No context. No user agent. No browser hash. See the header.
      .select("source, message, route, occurred_at")
      .eq("user_id", data.userId)
      .gte("occurred_at", from.toISOString())
      .lte("occurred_at", now.toISOString())
      .order("occurred_at", { ascending: false })
      .limit(ROW_CAP);

    if (error) throw new Error(error.message);

    const safe = (rows ?? []) as Array<{
      source: string | null;
      message: string | null;
      route: string | null;
      occurred_at: string;
    }>;
    const causes = groupErrorCauses(safe);

    return {
      window: { from: from.toISOString(), to: now.toISOString() },
      totalToday: safe.length,
      distinctCauses: causes.length,
      causes,
      capped: safe.length >= ROW_CAP,
    };
  });
