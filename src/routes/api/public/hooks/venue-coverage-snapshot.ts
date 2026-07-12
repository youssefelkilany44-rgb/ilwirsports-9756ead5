import { createFileRoute } from "@tanstack/react-router";
import { requireCronAuth } from "@/lib/cron-auth.server";

/**
 * Cron-callable endpoint that generates a venue coverage snapshot and
 * stores it in `coverage_reports`. Called by pg_cron (daily + monthly).
 *
 * Auth: requires Bearer cron secret (set by pg_cron via vault).
 */
export const Route = createFileRoute("/api/public/hooks/venue-coverage-snapshot")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const gate = await requireCronAuth(request);
        if (gate) return gate;

        let body: { kind?: "daily" | "monthly" | "manual" } = {};
        try {
          body = (await request.json()) as any;
        } catch {
          body = {};
        }
        const kind =
          body.kind === "monthly" ? "monthly" : body.kind === "manual" ? "manual" : "daily";

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        const insertQueued = await supabaseAdmin
          .from("coverage_reports" as any)
          .insert({ kind, status: "running", filters: {}, totals: {} } as any)
          .select("id")
          .single();
        const reportId = (insertQueued.data as any)?.id as string | undefined;

        try {
          const { data: venues, error: vErr } = await supabaseAdmin
            .from("venues")
            .select("id,ecosystem,country,state,city,is_active")
            .eq("is_active", true)
            .limit(10_000);
          if (vErr) throw vErr;

          const cityBucket = new Map<
            string,
            {
              ecosystem: string | null;
              country: string;
              state: string | null;
              city: string | null;
              venue_count: number;
            }
          >();
          for (const v of (venues ?? []) as any[]) {
            const eco = (v.ecosystem ?? null) as string | null;
            const c = String(v.country ?? "").toLowerCase() || "unknown";
            const st = (v.state ?? null) as string | null;
            const city = (v.city ?? null) as string | null;
            const key = `${eco ?? ""}|${c}|${st ?? ""}|${city ?? ""}`;
            const cur = cityBucket.get(key);
            if (cur) cur.venue_count += 1;
            else
              cityBucket.set(key, { ecosystem: eco, country: c, state: st, city, venue_count: 1 });
          }
          const rows = [...cityBucket.values()];
          const coveredCountries = new Set(rows.map((r) => r.country));
          const coveredCities = new Set(
            rows
              .filter((r) => r.city)
              .map((r) => `${r.country}|${(r.city as string).toLowerCase()}`),
          );

          const { data: targets } = await supabaseAdmin
            .from("country_sports")
            .select("country,name,default_city")
            .limit(500);

          const targetCountries = new Map<string, { name: string | null }>();
          for (const r of (targets ?? []) as any[]) {
            const code = String(r.country ?? "").toLowerCase();
            if (code) targetCountries.set(code, { name: r.name ?? null });
          }
          const empty_countries = [...targetCountries.entries()]
            .filter(([code]) => !coveredCountries.has(code))
            .map(([code, meta]) => ({ country: code, name: meta.name }));
          const empty_cities: Array<{ country: string; city: string }> = [];
          for (const r of (targets ?? []) as any[]) {
            const code = String(r.country ?? "").toLowerCase();
            const city = (r.default_city ?? "").toString().trim();
            if (!code || !city) continue;
            if (!coveredCities.has(`${code}|${city.toLowerCase()}`))
              empty_cities.push({ country: code, city });
          }

          const totals = {
            venues: (venues ?? []).length,
            cities_covered: coveredCities.size,
            countries_covered: coveredCountries.size,
            countries_in_target_market: targetCountries.size,
            countries_with_zero_coverage: empty_countries.length,
            cities_with_zero_coverage: empty_cities.length,
          };

          if (reportId) {
            await supabaseAdmin
              .from("coverage_reports" as any)
              .update({
                status: "completed",
                totals,
                report: { rows, empty_countries, empty_cities },
                generated_at: new Date().toISOString(),
              } as any)
              .eq("id", reportId);
          }

          return Response.json({ ok: true, kind, totals, report_id: reportId ?? null });
        } catch (err: any) {
          const message = err?.message ?? String(err);
          if (reportId) {
            await supabaseAdmin
              .from("coverage_reports" as any)
              .update({ status: "failed", error: message } as any)
              .eq("id", reportId);
          }
          console.error("[venue-coverage-snapshot]", err);
          return new Response(JSON.stringify({ ok: false, error: message }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          });
        }
      },
    },
  },
});
