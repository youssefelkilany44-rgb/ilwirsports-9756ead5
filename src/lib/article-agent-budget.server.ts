/**
 * Durable, race-safe daily AI spending claims.
 *
 * Each day/kind has up to ten distinct slots. PostgreSQL UNIQUE(day,kind,slot)
 * rejects racing workers; the rejected worker advances to the next slot.
 * A failed/claimed/completed slot is NOT reusable. Only historical "skipped"
 * pre-provider reservations may be reclaimed atomically.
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
    if (error?.code === "23505") {
      // One old source-scan tick could have reserved the day's slot without
      // charging AI. Reclaim this *only* if the persisted receipt is skipped.
      const prior = await db.from("article_agent_runs" as never)
        .update({ status: "claimed", claimed_at: new Date().toISOString(), finished_at: null, detail: null } as never)
        .eq("run_day", day).eq("kind", kind).eq("slot", slot).eq("status", "skipped")
        .select("id").maybeSingle();
      if (prior.error) throw new Error("Unspent AI slot could not be safely reclaimed");
      if (prior.data) return { id: (prior.data as { id: string }).id, slot };
    }
  }
  return null;
}
