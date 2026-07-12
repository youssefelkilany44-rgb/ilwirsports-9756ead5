/**
 * Public hook called by pg_cron to enqueue weekly (Pro+) and monthly (Free) payouts.
 * The handler verifies the Supabase publishable apikey, then computes payouts
 * for the appropriate window without dry-run.
 */
import { createFileRoute } from "@tanstack/react-router";

function periodForCadence(cadence: "weekly" | "monthly"): { start: string; end: string } {
  const now = new Date();
  if (cadence === "weekly") {
    // Last full Mon→Sun window (UTC)
    const end = new Date(now);
    end.setUTCHours(0, 0, 0, 0);
    const day = end.getUTCDay() || 7; // 1-7 (Mon=1..Sun=7)
    end.setUTCDate(end.getUTCDate() - day); // last Sunday
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - 6); // Mon of that week
    return {
      start: start.toISOString().slice(0, 10),
      end: end.toISOString().slice(0, 10),
    };
  }
  // monthly: previous calendar month
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

export const Route = createFileRoute("/api/public/hooks/payout-cron")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apikey = request.headers.get("apikey") ?? "";
        if (apikey !== (process.env.SUPABASE_PUBLISHABLE_KEY ?? "")) {
          return new Response("unauthorized", { status: 401 });
        }
        let body: any = {};
        try {
          body = await request.json();
        } catch {}
        const cadence = (body?.cadence as "weekly" | "monthly") ?? "weekly";
        const { start, end } = periodForCadence(cadence);

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        // Get organizers matching this cadence's tier set
        const { data: tierRows } = await supabaseAdmin
          .from("memberships")
          .select("user_id,tier,status")
          .in("status", ["active", "cancelled"]);
        const tiersByUser = new Map<string, string>();
        for (const r of (tierRows ?? []) as any[]) {
          // last write wins, but active preferred
          if (!tiersByUser.has(r.user_id) || r.status === "active") {
            tiersByUser.set(r.user_id, r.tier);
          }
        }

        // Aggregate confirmed registrations in the window
        const { data: rows } = await supabaseAdmin
          .from("tournament_registrations")
          .select(
            "organizer_user_id,amount_cents,commission_cents,net_to_organizer_cents,updated_at",
          )
          .eq("status", "confirmed")
          .not("organizer_user_id", "is", null)
          .gte("updated_at", `${start}T00:00:00Z`)
          .lte("updated_at", `${end}T23:59:59Z`);

        const targetTiers = cadence === "weekly" ? ["pro", "elite"] : ["free", "plus"];
        const { data: minRow } = await supabaseAdmin
          .from("app_secrets")
          .select("value")
          .eq("key", "min_payout_cents")
          .maybeSingle();
        const minCents = Number((minRow as any)?.value ?? 5000);

        const agg = new Map<
          string,
          { gross: number; commission: number; net: number; count: number }
        >();
        for (const r of (rows ?? []) as any[]) {
          const orgTier = tiersByUser.get(r.organizer_user_id) ?? "free";
          if (!targetTiers.includes(orgTier)) continue;
          const cur = agg.get(r.organizer_user_id) ?? { gross: 0, commission: 0, net: 0, count: 0 };
          cur.gross += r.amount_cents ?? 0;
          cur.commission += r.commission_cents ?? 0;
          cur.net += r.net_to_organizer_cents ?? 0;
          cur.count += 1;
          agg.set(r.organizer_user_id, cur);
        }

        let inserted = 0;
        let skipped = 0;
        for (const [orgId, v] of agg.entries()) {
          if (v.net < minCents) {
            skipped += 1;
            continue;
          }
          const { error } = await supabaseAdmin.from("organizer_payouts").upsert(
            {
              organizer_user_id: orgId,
              period_start: start,
              period_end: end,
              gross_cents: v.gross,
              commission_cents: v.commission,
              net_cents: v.net,
              order_count: v.count,
              status: "pending",
            },
            { onConflict: "organizer_user_id,period_start,period_end", ignoreDuplicates: true },
          );
          if (!error) inserted += 1;
        }

        return new Response(
          JSON.stringify({
            cadence,
            periodStart: start,
            periodEnd: end,
            inserted,
            skipped,
            minCents,
          }),
          { headers: { "Content-Type": "application/json" } },
        );
      },
    },
  },
});
