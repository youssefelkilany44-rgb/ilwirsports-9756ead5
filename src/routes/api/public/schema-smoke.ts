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
 *   { ok: boolean, checks: [{ name, ok, surface, error?, hint?, note? }] }
 */
import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Check = {
  name: string;
  ok: boolean;
  surface?: string;
  error?: string;
  note?: string;
  hint?: string;
};

// Expected outcomes:
//   "ok"          — must return no error under anon (public surface)
//   "col-exists"  — probe references a column on an auth-only table. Under anon
//                   we expect "permission denied" (grants correct). "column ...
//                   does not exist" means the column was dropped/renamed.
type Expect = "ok" | "col-exists";

type Probe = {
  name: string;
  expect: Expect;
  surface: string; // user-facing surface that breaks if this probe fails
  hint: string; // what to check first when it does
  run: () => PromiseLike<{ error: { message: string } | null }>;
};

async function runChecks(): Promise<Check[]> {
  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !anon) {
    return [{ name: "env", ok: false, error: "SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY missing" }];
  }
  const sb = createClient<Database>(url, anon, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });

  const probes: Probe[] = [
    // --- Anon-must-succeed surfaces ---
    {
      name: "products.anon_select",
      expect: "ok",
      surface: "Home → store carousel",
      hint: "Missing GRANT SELECT on public.products to anon, or products.title/slug/price_cents renamed.",
      // Anon must reach the public catalogue CONTRACT, never the raw table.
      run: () => sb.from("store_public_products").select("id,slug,title,price_cents").limit(1),
    },
    {
      name: "tournament_matches.anon_select",
      expect: "ok",
      surface: "Home → MVP count widget",
      hint: "Missing GRANT SELECT on public.tournament_matches to anon.",
      run: () => sb.from("tournament_matches").select("id").limit(1),
    },
    {
      name: "profiles.display_tier",
      expect: "ok",
      surface: "Public profile cards / leaderboards",
      hint: "profiles.display_tier renamed or reverted to legacy `tier`.",
      run: () => sb.from("profiles").select("id,display_name,avatar_url,display_tier").limit(1),
    },
    {
      name: "leagues.anon_select",
      expect: "ok",
      surface: "Public leagues list / share links",
      hint: "Missing GRANT SELECT on public.leagues to anon.",
      run: () => sb.from("leagues").select("id,slug").limit(1),
    },
    {
      name: "reserved_slugs.anon_select",
      expect: "ok",
      surface: "Signup slug validation",
      hint: "Missing GRANT SELECT on public.reserved_slugs to anon.",
      run: () => sb.from("reserved_slugs").select("slug").limit(1),
    },

    // --- Auth-only surfaces: probe column existence via anon (permission denied = pass) ---
    {
      name: "session_participants.leave_cols",
      expect: "col-exists",
      surface: "Leave / remove-from-session + 'You left this session' banner",
      hint: "session_participants must expose status + moderation_status + joined_at for the leave banner and My Sessions filter.",
      run: () =>
        sb
          .from("session_participants")
          .select("id,session_id,user_id,status,moderation_status,joined_at")
          .limit(1),
    },
    {
      name: "session_participants.rsvp_cols",
      expect: "col-exists",
      surface: "RSVP (Coming / Maybe / Can't make it) + ETA chip",
      hint: "session_participants must expose rsvp_status + rsvp_at + rsvp_eta_min for the RSVP sheet to load and submit.",
      run: () =>
        sb.from("session_participants").select("id,rsvp_status,rsvp_at,rsvp_eta_min").limit(1),
    },
    {
      name: "session_mvp_awards.core_cols",
      expect: "col-exists",
      surface: "Session wrap-up → MVP awards render",
      hint: "session_mvp_awards must expose session_id + user_id + category + awarded_by for the wrap-up screen.",
      run: () =>
        sb.from("session_mvp_awards").select("id,session_id,user_id,category,awarded_by").limit(1),
    },
    {
      name: "user_pillar_badges.core_cols",
      expect: "col-exists",
      surface: "Profile → Pillars row (earned pillar badges)",
      hint: "user_pillar_badges must expose user_id + pillar + tier + earned_at. Missing table = migration 20261208190000 not applied; the Pillars row hides itself until it is.",
      run: () =>
        (sb as any).from("user_pillar_badges").select("user_id,pillar,tier,earned_at").limit(1),
    },
    {
      name: "session_mvp_votes.core_cols",
      expect: "col-exists",
      surface: "Session wrap-up → MVP voting",
      hint: "session_mvp_votes must expose voter_user_id + nominee_user_id + game_number.",
      run: () =>
        sb
          .from("session_mvp_votes")
          .select("id,session_id,voter_user_id,nominee_user_id,game_number")
          .limit(1),
    },
    {
      name: "session_call_attempts.list_cols",
      expect: "col-exists",
      surface: "Admin → AI Calls history page",
      hint: "session_call_attempts must expose id/session_id/user_id/status/summary/answer/bland_call_id/try_number/created_at. Do NOT reintroduce the phantom `transcript` column.",
      run: () =>
        sb
          .from("session_call_attempts")
          .select("id,session_id,user_id,status,summary,answer,bland_call_id,try_number,created_at")
          .limit(1),
    },
    {
      name: "memberships.period_end",
      expect: "col-exists",
      surface: "Staff surfaces → membership expiry timeline",
      hint: "memberships.period_end must exist (replaces legacy expires_at).",
      run: () => sb.from("memberships").select("user_id,status,period_end").limit(1),
    },
    {
      name: "reports.target_id",
      expect: "col-exists",
      surface: "Moderation queue → reports list",
      hint: "reports must expose target_type + target_id.",
      run: () => sb.from("reports").select("id,target_type,target_id").limit(1),
    },
  ];

  const checks: Check[] = [];
  for (const p of probes) {
    try {
      const { error } = await p.run();
      const msg = error?.message ?? "";
      if (p.expect === "ok") {
        if (!error) {
          checks.push({ name: p.name, ok: true, surface: p.surface });
        } else {
          checks.push({
            name: p.name,
            ok: false,
            surface: p.surface,
            hint: p.hint,
            error: `[${p.surface}] ${msg} — ${p.hint}`,
          });
        }
      } else {
        const isMissingCol = /column .* does not exist|does not exist$/i.test(msg);
        if (!error) {
          checks.push({
            name: p.name,
            ok: true,
            surface: p.surface,
            note: "anon read succeeded (table is public)",
          });
        } else if (isMissingCol) {
          checks.push({
            name: p.name,
            ok: false,
            surface: p.surface,
            hint: p.hint,
            error: `[${p.surface}] ${msg} — ${p.hint}`,
          });
        } else {
          checks.push({
            name: p.name,
            ok: true,
            surface: p.surface,
            note: `expected denial: ${msg.slice(0, 80)}`,
          });
        }
      }
    } catch (e) {
      checks.push({
        name: p.name,
        ok: false,
        surface: p.surface,
        hint: p.hint,
        error: `[${p.surface}] ${e instanceof Error ? e.message : String(e)} — ${p.hint}`,
      });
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
        for (const c of checks) {
          if (!c.ok) console.error("[schema-smoke]", c.name, c.error);
        }
        // Public response: pass/fail only — no raw database errors or schema hints.
        const publicChecks = checks.map((c) => ({ name: c.name, ok: c.ok }));
        return new Response(JSON.stringify({ ok, checks: publicChecks }, null, 2), {
          status: ok ? 200 : 500,
          headers: { "content-type": "application/json" },
        });
      },
    },
  },
});
