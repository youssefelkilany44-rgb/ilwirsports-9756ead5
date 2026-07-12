import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Staff/self debug: list every session_participants row for the current
 * viewer whose status is in the dropout set (left / kicked / cancelled),
 * regardless of whether the session has ended. Used by the dropout debug
 * page to prove My Sessions no longer clings to left/kicked sessions and
 * that the correct banner text will render.
 */
export const listMyDropoutSessions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({})
      .optional()
      .parse(d ?? {}),
  )
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    // Staff-only: verify admin or moderator role before returning any data.
    const [adminRes, modRes] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
      supabase.rpc("has_role", { _user_id: userId, _role: "moderator" }),
    ]);
    const isStaff = adminRes.data === true || modRes.data === true;
    if (!isStaff) {
      throw new Response("Forbidden: staff role required", { status: 403 });
    }

    const { data, error } = await supabase
      .from("session_participants")
      .select(
        "status, joined_at, moderated_at, session:session_id(id,title,status,start_at,end_at,sports(name,slug))",
      )
      .eq("user_id", userId)
      .in("status", ["left", "kicked", "cancelled"] as unknown as ("left" | "kicked")[]);
    if (error) throw error;
    type Row = {
      status: "left" | "kicked" | "cancelled" | string;
      joined_at: string | null;
      moderated_at: string | null;
      session: {
        id: string;
        title: string | null;
        status: string | null;
        start_at: string | null;
        end_at: string | null;
        sports: { name: string | null; slug: string | null } | null;
      } | null;
    };
    const rows = ((data ?? []) as unknown as Row[])
      .filter(
        (r): r is Row & { session: NonNullable<Row["session"]> } => !!r.session && !!r.session.id,
      )
      .map((r) => ({
        session_id: r.session.id,
        title: r.session.title ?? "Untitled session",
        sport: r.session.sports?.name ?? null,
        session_status: r.session.status,
        start_at: r.session.start_at,
        end_at: r.session.end_at,
        my_status: r.status as "left" | "kicked" | "cancelled",
        updated_at: r.moderated_at ?? r.joined_at,
      }));

    const counts = {
      left: rows.filter((r) => r.my_status === "left").length,
      kicked: rows.filter((r) => r.my_status === "kicked").length,
      cancelled: rows.filter((r) => r.my_status === "cancelled").length,
      total: rows.length,
    };
    return { rows, counts };
  });
