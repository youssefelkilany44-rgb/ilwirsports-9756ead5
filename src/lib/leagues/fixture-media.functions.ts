/**
 * Spec 024 T035/T036 (US5, FR-031, FR-032, FR-035): server functions for the League Admin Media panel.
 *
 * Every call runs on the caller's own session (context.supabase), so auth.uid() inside the RPCs is the real
 * caller and the RPC gate decides. Nothing here uses the service role. Links are validated here with the same
 * pure validator the form uses, and again in SQL (league_media_host_allowed, M3). No file input exists anywhere.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { LEAGUE_MEDIA_KINDS, validateLeagueMediaUrl } from "@/lib/leagues/media-url";

const uuid = z.string().uuid();

/** The caller's own session. Every RPC here runs as the caller, so auth.uid() is the real caller. */
interface CallerRpc {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export const listStaffFixtureMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ fixtureId: uuid }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context as unknown as { supabase: CallerRpc };
    const { data: rows, error } = await supabase.rpc("list_league_fixture_media_staff", {
      p_fixture_id: data.fixtureId,
    });
    if (error) throw new Error(error.message);
    return (rows ?? []) as Array<{
      id: string;
      kind: string;
      url: string;
      label: string;
      created_at: string;
    }>;
  });

export const addFixtureMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        fixtureId: uuid,
        kind: z.enum(LEAGUE_MEDIA_KINDS),
        url: z.string().min(1).max(2048),
        label: z.string().trim().min(1).max(60),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as unknown as { supabase: CallerRpc };
    // Defence in depth: the same rules as the form, then the RPC checks the host list again in SQL.
    const checked = validateLeagueMediaUrl({ url: data.url, label: data.label, kind: data.kind });
    if (!checked.ok) throw new Error(`The link was refused (${checked.reason}).`);
    const { data: id, error } = await supabase.rpc("staff_add_league_fixture_media", {
      p_fixture_id: data.fixtureId,
      p_kind: checked.kind,
      p_url: checked.url,
      p_label: checked.label,
    });
    if (error) throw new Error(error.message);
    return id as string;
  });

export const removeFixtureMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        mediaId: uuid,
        reason: z.string().trim().min(8).max(300),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as unknown as { supabase: CallerRpc };
    const { error } = await supabase.rpc("staff_remove_league_fixture_media", {
      p_media_id: data.mediaId,
      p_reason: data.reason,
    });
    if (error) throw new Error(error.message);
  });
