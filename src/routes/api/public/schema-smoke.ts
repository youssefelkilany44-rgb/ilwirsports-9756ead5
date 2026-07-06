/**
 * Startup / on-demand schema + grant smoke test.
 *
 * Public GET endpoint that runs a handful of "known-broken-before" queries
 * against the Data API using the anon key and reports which ones fail.
 * Purpose: fail loudly the next time a migration drops a column or revokes
 * a grant, instead of silently breaking a home/admin surface.
 *
 * Call from a health-check, CI probe, or paste into the browser to verify:
 *   GET /api/public/schema-smoke
 *
 * Response shape:
 *   { ok: boolean, checks: [{ name, ok, error? }] }
 */
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Check = { name: string; ok: boolean; error?: string; note?: string };

// Expected outcomes:
//   "ok"          — must return no error under anon (public surface)
//   "col-exists"  — probe references a column on an auth-only table. Under anon
//                   we expect "permission denied" (grants correct). "column ...
//                   does not exist" means the column was dropped/renamed.
type Expect = "ok" | "col-exists";

async function runChecks(): Promise<Check[]> {
  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !anon) {
    return [{ name: "env", ok: false, error: "SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY missing" }];
  }
  const sb = createClient<Database>(url, anon, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });

  const probes: Array<[string, Expect, () => PromiseLike<{ error: { message: string } | null }>]> = [
    // --- Anon-must-succeed surfaces ---
    // Home store carousel
    ["products.anon_select", "ok", () => sb.from("products").select("id,slug,title,price_cents").limit(1)],
    // Home MVPs counter
    ["tournament_matches.anon_select", "ok", () => sb.from("tournament_matches").select("id").limit(1)],
    // Public profile lookups (display_tier replaced tier)
    ["profiles.display_tier", "ok", () => sb.from("profiles").select("id,display_name,avatar_url,display_tier").limit(1)],
    ["leagues.anon_select", "ok", () => sb.from("leagues").select("id,slug").limit(1)],
    ["reserved_slugs.anon_select", "ok", () => sb.from("reserved_slugs").select("slug").limit(1)],

    // --- Auth-only surfaces: probe column existence via anon (permission denied = pass) ---
    // Leave flow: session_participants status + moderation_status must exist
    ["session_participants.leave_cols", "col-exists", () =>
      sb.from("session_participants").select("id,session_id,user_id,status,moderation_status,joined_at").limit(1)],
    // RSVP flow: rsvp_status + rsvp_at + rsvp_eta_min
    ["session_participants.rsvp_cols", "col-exists", () =>
      sb.from("session_participants").select("id,rsvp_status,rsvp_at,rsvp_eta_min").limit(1)],
    // Wrap-up: MVP awards + votes
    ["session_mvp_awards.core_cols", "col-exists", () =>
      sb.from("session_mvp_awards").select("id,session_id,user_id,category,awarded_by").limit(1)],
    ["session_mvp_votes.core_cols", "col-exists", () =>
      sb.from("session_mvp_votes").select("id,session_id,voter_user_id,nominee_user_id,game_number").limit(1)],
    // Admin AI-calls history: session_call_attempts real columns (no phantom transcript)
    ["session_call_attempts.list_cols", "col-exists", () =>
      sb.from("session_call_attempts").select("id,session_id,user_id,status,summary,answer,bland_call_id,try_number,created_at").limit(1)],
    // Staff surfaces
    ["memberships.period_end", "col-exists", () =>
      sb.from("memberships").select("user_id,status,period_end").limit(1)],
    ["reports.target_id", "col-exists", () =>
      sb.from("reports").select("id,target_type,target_id").limit(1)],
  ];

  const checks: Check[] = [];
  for (const [name, expect, run] of probes) {
    try {
      const { error } = await run();
      if (expect === "ok") {
        checks.push({ name, ok: !error, ...(error ? { error: error.message } : {}) });
      } else {
        // col-exists: any "does not exist" is a real failure; permission-denied means grants held.
        const msg = error?.message ?? "";
        const isMissingCol = /column .* does not exist|does not exist$/i.test(msg);
        if (!error) {
          checks.push({ name, ok: true, note: "anon read succeeded (table is public)" });
        } else if (isMissingCol) {
          checks.push({ name, ok: false, error: msg });
        } else {
          checks.push({ name, ok: true, note: `expected denial: ${msg.slice(0, 80)}` });
        }
      }
    } catch (e) {
      checks.push({ name, ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  }
  return checks;
}

export const Route = createFileRoute("/api/public/schema-smoke")({
  server: {
    handlers: {
      GET: async () => {
        const checks = await runChecks();
        const ok = checks.every((c) => c.ok);
        return new Response(JSON.stringify({ ok, checks }, null, 2), {
          status: ok ? 200 : 500,
          headers: { "content-type": "application/json" },
        });
      },
    },
  },
});
