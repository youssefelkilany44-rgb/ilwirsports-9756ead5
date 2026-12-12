/**
 * Durable, race-safe daily AI spending claims.
 *
 * Each day/kind has up to ten distinct slots. PostgreSQL UNIQUE(day,kind,slot)
 * rejects racing workers; the rejected worker advances to the next slot.
 * A failed/claimed/completed slot is NOT reusable. An AI attempt marked
 * "skipped" AFTER provider generation is also spent and MUST NOT be reclaimed.
 * Only an explicitly documented, pre-provider source-scan reservation is
 * eligible for recovery. Status alone never proves that an attempt was free.
 *
 * Must be paired with migration 20261110043500; before migration callers
 * fail closed rather than creating expensive parallel requests.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type DailyArticleKind = "product" | "hub" | "review";
export type DailyArticleClaim = { id: string; slot: number };
export function malaysiaDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  const p = (kind: string) => parts.find((item) => item.type === kind)?.value ?? "";
  return `${p("year")}-${p("month")}-${p("day")}`;
}
export function boundedDailyLimit(value: number): number {
  return Math.min(10, Math.max(0, Number.isInteger(value) ? value : 0));
}
export async function claimDailyArticleSlot(
  db: typeof supabaseAdmin,
  kind: DailyArticleKind,
  day: string,
  limit: number,
): Promise<DailyArticleClaim | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("Invalid agent spending day");
  for (let slot = 1; slot <= boundedDailyLimit(limit); slot++) {
    const { data, error } = await db.from("article_agent_runs" as never)
      .insert({ run_day: day, kind, slot, status: "claimed" } as never)
      .select("id").maybeSingle();
    if (!error && data) return { id: (data as { id: string }).id, slot };
    if (error && error.code !== "23505") {
      throw new Error("Daily agent spending ledger unavailable or migration not applied");
    }
    if (kind === "product" && error?.code === "23505") {
      // Legacy product scans sometimes reserved a slot and only THEN found
      // no product candidate (without calling AI). Reclaim only that exact
      // receipt; "skipped" quality-gated AI guides are already CHARGED.
      // Never permit generic skipped status to bypass the daily spend cap.
      const prior = await db.from("article_agent_runs" as never)
        .update({ status: "claimed", claimed_at: new Date().toISOString(), finished_at: null, detail: null } as never)
        .eq("run_day", day).eq("kind", kind).eq("slot", slot).eq("status", "skipped")
        .eq("detail", "no_sourced_product_candidate")
        .select("id").maybeSingle();
      if (prior.error) throw new Error("Unspent AI slot could not be safely reclaimed");
      if (prior.data) return { id: (prior.data as { id: string }).id, slot };
    }
    if (error?.code === "23505") {
      // R236: a worker killed mid-generation (platform timeout, a deploy, a
      // provider hang) leaves its claim open with no finish and no detail.
      // Nothing else ever closes that row, so it silently eats one of the day's
      // slots for good; production carried a hub claim from 11 Dec 02:45 that
      // never finished. Reclaim ONLY an untouched claim old enough that no live
      // process can still be holding it, and record why, so the lost attempt
      // stays visible instead of looking like a normal run.
      const stalled = await db.from("article_agent_runs" as never)
        .update({
          status: "claimed", claimed_at: new Date().toISOString(),
          finished_at: null, detail: "reclaimed_after_stall",
        } as never)
        .eq("run_day", day).eq("kind", kind).eq("slot", slot).eq("status", "claimed")
        .is("finished_at", null).is("detail", null)
        .lt("claimed_at", new Date(Date.now() - 60 * 60_000).toISOString())
        .select("id").maybeSingle();
      if (stalled.error) throw new Error("Stalled AI slot could not be safely reclaimed");
      if (stalled.data) return { id: (stalled.data as { id: string }).id, slot };
    }
  }
  return null;
}

