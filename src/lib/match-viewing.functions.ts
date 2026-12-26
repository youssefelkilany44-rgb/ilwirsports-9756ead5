/**
 * Server functions for the Match Centre "Where to Watch" viewing directory.
 *
 * Public reads return only verified + active rows and never expose internal
 * notes. Admin reads/writes require an authenticated admin and use the
 * service-role client after the role assertion.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertAdmin } from "@/lib/require-admin.server";
import type { MatchViewingEntry } from "@/lib/match-viewing";

const PUBLIC_COLUMNS =
  "id, competition_id, country_code, country_name_en, country_name_ar, broadcaster_name_en, broadcaster_name_ar, link_kind, platform_en, platform_ar, url, match_id, verified, active, last_checked_on";

function adminTable() {
  return (supabaseAdmin as any).from("match_viewing_directory");
}

export const getMatchViewingDirectory = createServerFn({ method: "GET" }).handler(
  async (): Promise<MatchViewingEntry[]> => {
    const { data, error } = await adminTable()
      .select(PUBLIC_COLUMNS)
      .eq("active", true)
      .eq("verified", true)
      .order("country_name_en", { ascending: true })
      .order("broadcaster_name_en", { ascending: true })
      .order("platform_en", { ascending: true });
    if (error) {
      console.warn("[match-viewing] public directory read failed:", error.message);
      return [];
    }
    return (data ?? []) as MatchViewingEntry[];
  },
);

export const listMatchViewingAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.userId);
    const { data, error } = await adminTable()
      .select("*")
      .order("country_name_en", { ascending: true })
      .order("broadcaster_name_en", { ascending: true })
      .order("platform_en", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as MatchViewingEntry[];
  });

const entrySchema = z.object({
  id: z.string().uuid().optional(),
  competition_id: z.string().trim().max(32).nullable().optional(),
  country_code: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/, "Country code must be 2 letters (ISO code)")
    .transform((value) => value.toUpperCase()),
  country_name_en: z.string().trim().min(1).max(80),
  country_name_ar: z.string().trim().min(1).max(80),
  broadcaster_name_en: z.string().trim().min(1).max(120),
  broadcaster_name_ar: z.string().trim().min(1).max(120),
  link_kind: z.enum(["channel", "live_event"]),
  platform_en: z.string().trim().max(120).optional(),
  platform_ar: z.string().trim().max(120).optional(),
  url: z
    .string()
    .trim()
    .url("Enter a valid URL")
    .refine((value) => value.startsWith("https://"), "Only https:// links are allowed"),
  match_id: z.string().trim().max(64).nullable().optional(),
  verified: z.boolean(),
  active: z.boolean(),
  last_checked_on: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Last checked must be YYYY-MM-DD"),
  notes: z.string().trim().max(1000).nullable().optional(),
});

// A live_event row must point at one fixture (also enforced by a DB check).
export const upsertMatchViewingEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => entrySchema.parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    if (data.link_kind === "live_event" && !(data.match_id ?? "").trim()) {
      throw new Error("A live_event link needs the match id it belongs to");
    }
    const now = new Date().toISOString();
    const row: Record<string, unknown> = {
      competition_id: data.competition_id?.trim() || null,
      country_code: data.country_code,
      country_name_en: data.country_name_en,
      country_name_ar: data.country_name_ar,
      broadcaster_name_en: data.broadcaster_name_en,
      broadcaster_name_ar: data.broadcaster_name_ar,
      link_kind: data.link_kind,
      platform_en: data.platform_en ?? "",
      platform_ar: data.platform_ar ?? "",
      url: data.url,
      match_id: data.link_kind === "live_event" ? (data.match_id ?? "").trim() : null,
      verified: data.verified,
      active: data.active,
      last_checked_on: data.last_checked_on,
      notes: data.notes?.trim() || null,
      updated_by: context.userId,
      updated_at: now,
    };
    if (data.id) row.id = data.id;
    if (!data.id) row.created_by = context.userId;

    const { data: out, error } = await adminTable()
      .upsert(row)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return out as MatchViewingEntry;
  });

export const deleteMatchViewingEntry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { id: string }) =>
    z.object({ id: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.userId);
    const { error } = await adminTable().delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
