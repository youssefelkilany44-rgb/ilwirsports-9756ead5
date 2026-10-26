/* eslint-disable @typescript-eslint/no-explicit-any -- session_attendance_claims is not in the generated Database types yet; the admin client is read loosely */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * 023 — the players a host can see as "played (review)".
 *
 * A claim is a labelled record that a joined player reviewed the session. It is NOT QR attendance and
 * it never counts toward attendance, MVP, golden, payouts or article indexing. The host roster shows it
 * as a quiet pill, separate from the attendance chips.
 *
 * Host or staff only, checked on the server. Returns user ids and nothing else: never the review text,
 * stars, reviewer email, or the review id.
 */
const STAFF_ROLES = [
  "admin",
  "super_admin",
  "moderator",
  "store_manager",
  "tournament_manager",
] as const;

const claimsInput = z.object({ session_id: z.string().uuid() }).strict();

export const getSessionAttendanceClaims = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => claimsInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    if (!userId) throw new Error("authentication_required");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: session, error: sessionError } = await admin
      .from("sessions")
      .select("host_id")
      .eq("id", data.session_id)
      .maybeSingle();
    if (sessionError) throw new Error(sessionError.message);
    if (!session) throw new Error("session_not_found");

    let allowed = String(session.host_id) === userId;
    if (!allowed) {
      const checks = await Promise.all(
        STAFF_ROLES.map((role) => supabase.rpc("has_role", { _user_id: userId, _role: role })),
      );
      allowed = checks.some((check: { data: unknown }) => Boolean(check?.data));
    }
    if (!allowed) throw new Error("session_host_only");

    const { data: rows, error } = await admin
      .from("session_attendance_claims")
      .select("user_id")
      .eq("session_id", data.session_id);
    if (error) throw new Error(error.message);

    return {
      userIds: ((rows ?? []) as Array<{ user_id: string }>).map((row) => String(row.user_id)),
    };
  });
