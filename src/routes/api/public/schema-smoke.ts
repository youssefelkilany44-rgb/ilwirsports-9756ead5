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

type Check = { name: string; ok: boolean; error?: string };

async function runChecks(): Promise<Check[]> {
  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !anon) {
    return [{ name: "env", ok: false, error: "SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY missing" }];
  }
  const sb = createClient<Database>(url, anon, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });

  // Each probe covers a specific regression we've hit before.
  // The query must be cheap AND must reference every "sensitive" column
  // on the target table so a phantom-column or missing-grant regression
  // surfaces immediately.
  // Anon-safe probes only — every check MUST succeed under the anon key.
  // Auth-only tables (memberships, reports, session_call_attempts, ...) are
  // covered by the phantom-column scanner (`npm run audit:schema-refs`) and
  // the DB grants audit (`npm run audit:db-access`).
  const probes: Array<[string, () => PromiseLike<{ error: { message: string } | null }>]> = [
    // Home store carousel → products (regressed twice: missing anon GRANT, then phantom `name` col)
    ["products.anon_select", () => sb.from("products").select("id,slug,title,price_cents").limit(1)],
    // Home MVP count → tournament_matches (missing anon GRANT SELECT)
    ["tournament_matches.anon_select", () => sb.from("tournament_matches").select("id").limit(1)],
    // Public profile lookups need display_tier (was `tier`)
    ["profiles.display_tier", () => sb.from("profiles").select("id,display_name,avatar_url,display_tier").limit(1)],
    // Public leagues + reserved_slugs (recently granted TO anon)
    ["leagues.anon_select", () => sb.from("leagues").select("id,slug").limit(1)],
    ["reserved_slugs.anon_select", () => sb.from("reserved_slugs").select("slug").limit(1)],
  ];

  const checks: Check[] = [];
  for (const [name, run] of probes) {
    try {
      const { error } = await run();
      checks.push({ name, ok: !error, ...(error ? { error: error.message } : {}) });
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
