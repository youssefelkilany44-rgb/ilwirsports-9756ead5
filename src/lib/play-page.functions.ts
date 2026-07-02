import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { recordAdminAudit } from "@/lib/admin-audit.server";
import { parseAdsterraSnippet } from "@/lib/play-page-helpers";

/** Throws "Forbidden: admin only" if user lacks admin role. */
async function assertPlayPageAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error || data !== true) throw new Error("Forbidden: admin only");
}


export type PlayPageStats = {
  playerCount: number | null;
  sessionCount: number | null;
  degraded?: boolean;
} | null;

/**
 * Public, unauthenticated stats for the /play landing page.
 *
 * Failure policy: this fn must NEVER throw. /play is a public marketing
 * surface and a 500 here would crash the route. On Supabase / network
 * failures we log a structured line and return either a partial result
 * (one count present, the other null + `degraded: true`) or `null`.
 */
export const getPlayPageStats = createServerFn({ method: "GET" }).handler(
  async (): Promise<PlayPageStats> => {
    const startedAt = Date.now();
    try {
      // Dynamic import keeps service-role bundle out of the client graph.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const [players, sessions] = await Promise.all([
        supabaseAdmin.from("profiles").select("*", { count: "exact", head: true }),
        supabaseAdmin.from("sessions").select("*", { count: "exact", head: true }),
      ]);

      const playerErr = players.error;
      const sessionErr = sessions.error;

      if (playerErr || sessionErr) {
        // eslint-disable-next-line no-console
        console.error(
          JSON.stringify({
            kind: "play_stats_partial_error",
            at: new Date().toISOString(),
            ms: Date.now() - startedAt,
            playerError: playerErr
              ? { message: playerErr.message, code: (playerErr as any).code ?? null }
              : null,
            sessionError: sessionErr
              ? { message: sessionErr.message, code: (sessionErr as any).code ?? null }
              : null,
          }),
        );
        // Partial fallback: render whatever side succeeded.
        if (playerErr && sessionErr) return null;
        return {
          playerCount: playerErr ? null : players.count ?? 0,
          sessionCount: sessionErr ? null : sessions.count ?? 0,
          degraded: true,
        };
      }

      return {
        playerCount: players.count ?? 0,
        sessionCount: sessions.count ?? 0,
      };
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error(
        JSON.stringify({
          kind: "play_stats_failure",
          at: new Date().toISOString(),
          ms: Date.now() - startedAt,
          error: err instanceof Error ? err.message : String(err),
          stack: err instanceof Error ? err.stack ?? null : null,
        }),
      );
      // Silent fallback — /play renders without the stats row.
      return null;
    }
  },
);

/**
 * Public: read all play_page_config rows as a plain key→value map.
 * Failure-safe — returns `{}` on any error so /play and admin still render.
 */
export const getPlayPageConfig = createServerFn({ method: "GET" }).handler(
  async () => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await supabaseAdmin
        .from("play_page_config")
        .select("key, value");
      if (error) {
        // eslint-disable-next-line no-console
        console.error("[play-page] getPlayPageConfig error", error.message);
        return {} as Record<string, any>;
      }
      const config: Record<string, any> = {};
      data?.forEach((r) => {
        config[r.key as string] = (r as { value: any }).value;
      });
      return config;
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error("[play-page] getPlayPageConfig threw", err);
      return {} as Record<string, any>;
    }
  },
);

export type PlayPageSponsor = {
  id: string;
  name: string;
  tagline: string | null;
  description: string | null;
  logo_url: string | null;
  website: string | null;
  tier: string | null;
  glow_color: string | null;
  play_page_order: number;
};

/**
 * Public: sponsors that admin has toggled visible on /play, ordered by
 * `play_page_order`. Failure-safe — returns `[]` on any error.
 */
export const listPlayPageSponsors = createServerFn({ method: "GET" }).handler(
  async (): Promise<PlayPageSponsor[]> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data, error } = await supabaseAdmin
        .from("sponsors")
        .select(
          "id,name,tagline,description,logo_url,website,tier,glow_color,play_page_order",
        )
        .eq("active", true)
        .eq("show_on_play_page", true)
        .order("play_page_order", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(24);
      if (error) {
        console.error("[play-page] listPlayPageSponsors error", error.message);
        return [];
      }
      return (data ?? []) as PlayPageSponsor[];
    } catch (err) {
      console.error("[play-page] listPlayPageSponsors threw", err);
      return [];
    }
  },
);

/** Admin: upsert a single play_page_config row. */
export const updatePlayPageConfig = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ key: z.string().min(1).max(64), value: z.unknown() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertPlayPageAdmin(supabase, userId);

    // Server-side validation for AdSense slot ID — reject placeholders / bad formats
    // even if the client is bypassed. Empty string is allowed (clears the value).
    if (data.key === "google_ad_slot_id") {
      const raw = typeof data.value === "string" ? data.value.trim() : "";
      if (raw.length > 0) {
        const isPlaceholder = raw.startsWith("REPLACE_") || /^(your|slot|xxx+)/i.test(raw);
        const isFormatOk = /^\d{9,11}$/.test(raw);
        if (isPlaceholder || !isFormatOk) {
          throw new Error("Invalid AdSense slot ID — must be 9–11 numeric digits and not a placeholder.");
        }
      }
      data = { ...data, value: raw };
    }

    // Server-side validation for Adsterra fields. Snippet paste flow writes
    // BOTH `adsterra_script_url` and `adsterra_container_id` atomically via
    // `saveAdsterraSnippet` below; direct writes to those keys are gated to
    // the exact vendor shape (or empty to clear).
    if (data.key === "adsterra_script_url") {
      const raw = typeof data.value === "string" ? data.value.trim() : "";
      if (raw.length > 0) {
        try {
          const u = new URL(raw);
          if (!/^https?:$/.test(u.protocol)) throw new Error("bad-proto");
        } catch {
          throw new Error("Invalid Adsterra script URL — must be a full https:// URL from Adsterra's snippet.");
        }
      }
      data = { ...data, value: raw };
    }
    if (data.key === "adsterra_container_id") {
      const raw = typeof data.value === "string" ? data.value.trim() : "";
      if (raw.length > 0 && !/^container-[A-Za-z0-9_-]{4,}$/.test(raw)) {
        throw new Error("Invalid Adsterra container id — expected `container-<hash>` from Adsterra's snippet.");
      }
      data = { ...data, value: raw };
    }
    // Legacy: bare `ad_script_id` — kept for back-compat with previously-saved
    // configs. New saves should use the snippet flow (`saveAdsterraSnippet`).
    if (data.key === "ad_script_id") {
      const raw = typeof data.value === "string" ? data.value.trim() : "";
      if (raw.length > 0) {
        const isPlaceholder =
          raw.startsWith("REPLACE_") || /^(your|paste|xxx+|abc123)/i.test(raw);
        const isFormatOk = /^[A-Za-z0-9_-]{4,64}$/.test(raw);
        if (isPlaceholder || !isFormatOk) {
          throw new Error(
            "Invalid Adsterra Script ID — expected 4–64 chars of A–Z, a–z, 0–9, '-' or '_' and not a placeholder.",
          );
        }
      }
      data = { ...data, value: raw };
    }



    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("play_page_config")
      .upsert({
        key: data.key,
        value: data.value as never,
        updated_at: new Date().toISOString(),
      });
    if (error) throw new Error(error.message);
    await recordAdminAudit({
      actorId: userId,
      actorEmail: null,
      action: "play_page.config.update",
      resourceType: "play_page_config",
      resourceId: data.key,
      metadata: { value: data.value },
    }).catch(() => {});
    return { ok: true as const };
  });

/**
 * Admin: parse a pasted Adsterra Native Banner snippet and atomically upsert
 * BOTH `adsterra_script_url` and `adsterra_container_id`. Rejects the write
 * with a clear error if the snippet doesn't contain a recognizable
 * `<script src="…">` and matching `<div id="container-…">`.
 */
export const saveAdsterraSnippet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z.object({ snippet: z.string().max(4000) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertPlayPageAdmin(supabase, userId);
    const parsed = parseAdsterraSnippet(data.snippet);
    if (!parsed) {
      throw new Error(
        'Invalid Adsterra snippet — paste the FULL code from your Adsterra dashboard (a <script src="…invoke.js"> tag AND a matching <div id="container-…">).',
      );
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    const { error } = await supabaseAdmin.from("play_page_config").upsert([
      { key: "adsterra_script_url", value: parsed.scriptUrl as never, updated_at: now },
      { key: "adsterra_container_id", value: parsed.containerId as never, updated_at: now },
    ]);
    if (error) throw new Error(error.message);
    await recordAdminAudit({
      actorId: userId,
      actorEmail: null,
      action: "play_page.adsterra.snippet",
      resourceType: "play_page_config",
      resourceId: "adsterra",
      metadata: parsed,
    }).catch(() => {});
    return { ok: true as const, ...parsed };
  });



/** Admin: update a sponsor's /play-page visibility and order. */
export const updateSponsorPlayPage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        show_on_play_page: z.boolean().optional(),
        play_page_order: z.number().int().min(1).max(99).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    await assertPlayPageAdmin(supabase, userId);
    const patch: { show_on_play_page?: boolean; play_page_order?: number } = {};
    if (data.show_on_play_page !== undefined) patch.show_on_play_page = data.show_on_play_page;
    if (data.play_page_order !== undefined) patch.play_page_order = data.play_page_order;
    if (Object.keys(patch).length === 0) return { ok: true as const };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("sponsors")
      .update(patch)
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    await recordAdminAudit({
      actorId: userId,
      actorEmail: null,
      action: "play_page.sponsor.update",
      resourceType: "sponsor",
      resourceId: data.id,
      metadata: patch,
    }).catch(() => {});
    return { ok: true as const };
  });

