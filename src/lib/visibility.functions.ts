/**
 * Third-party (community/club) competition visibility kill-switch.
 *
 * DECISION LOCK (do not change without owner approval):
 *   - `third_party_comps_visible` lives in public.feature_flags.
 *   - Default ON. Admin can flip OFF instantly; ILWIR-organized comps
 *     (organizer_user_id IS NULL) remain visible regardless.
 *   - The /compete filter is a UX surface, NOT a security boundary —
 *     RLS still returns community rows so organizers/admins can see them.
 *   - Organizers always see their own comps on /me/organizing.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";
import { dedupeAdminRecipients } from "@/lib/admin-recipients";

const FLAG_KEY = "third_party_comps_visible";

/**
 * Public, cache-friendly read. Defaults to TRUE (visible) on any failure
 * so we never accidentally hide all approved organizer comps on first deploy.
 */
export async function isThirdPartyCompsVisible(): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("feature_flags")
      .select("enabled")
      .eq("key", FLAG_KEY)
      .maybeSingle();
    if (error || !data) return true;
    return (data as any).enabled !== false;
  } catch {
    return true;
  }
}

export const getThirdPartyVisibility = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("feature_flags")
    .select("key, enabled, message, updated_at, updated_by")
    .eq("key", FLAG_KEY)
    .maybeSingle();
  return {
    visible: data ? (data as any).enabled !== false : true,
    updatedAt: (data as any)?.updated_at ?? null,
    updatedBy: (data as any)?.updated_by ?? null,
    message: (data as any)?.message ?? null,
  };
});

export const setThirdPartyVisibility = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { visible: boolean; reason?: string }) =>
    z.object({ visible: z.boolean(), reason: z.string().max(500).optional() }).parse(d),
  )
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (isAdmin !== true) throw new Error("Forbidden: admin role required");

    if (!data.visible && !data.reason?.trim()) {
      throw new Error("A reason is required when disabling visibility.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: before } = await supabaseAdmin
      .from("feature_flags")
      .select("*")
      .eq("key", FLAG_KEY)
      .maybeSingle();

    const { error } = await supabaseAdmin.from("feature_flags").upsert(
      {
        key: FLAG_KEY,
        enabled: data.visible,
        status: "ok",
        title: "Community competitions visibility",
        message:
          data.reason?.trim() || "Community/club-organized competitions are visible to the public.",
        updated_by: userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "key" },
    );
    if (error) throw error;

    const { data: after } = await supabaseAdmin
      .from("feature_flags")
      .select("*")
      .eq("key", FLAG_KEY)
      .maybeSingle();

    try {
      const { writeAdminAudit } = await import("@/lib/admin-audit.server");
      await writeAdminAudit({
        actorUserId: userId,
        action: "system.third_party_visibility_toggle",
        targetTable: "feature_flags",
        targetId: FLAG_KEY,
        before,
        after,
        metadata: { visible: data.visible, reason: data.reason ?? null },
      });
    } catch (e) {
      console.warn("[setThirdPartyVisibility] audit failed", e);
    }

    // Notify other admins
    try {
      const { data: admins } = await supabaseAdmin
        .from("user_roles")
        .select("user_id, role")
        .in("role", ADMIN_AUTHORITY_ROLES);
      const recipients = dedupeAdminRecipients((admins ?? []) as Array<{ user_id: string; role: string }>)
        .filter((id) => id !== userId);
      if (recipients.length) {
        await supabaseAdmin.from("notifications").insert(
          recipients.map((uid) => ({
            user_id: uid,
            type: "admin.visibility_toggle",
            title: data.visible
              ? "Community comps visibility ON"
              : "Community comps visibility OFF",
            body: data.visible
              ? "An admin re-enabled community competition visibility."
              : `An admin hid community competitions. Reason: ${data.reason}`,
          })) as any,
        );
      }
    } catch (e) {
      console.warn("[setThirdPartyVisibility] notify failed", e);
    }

    return { ok: true, visible: data.visible };
  });
