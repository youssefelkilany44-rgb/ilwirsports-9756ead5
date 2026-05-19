import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Gather everything we have about the current user into one JSON blob so they
 * can download it ("export my data"). Runs as the authenticated user — RLS
 * applies, so we only ever read what they're allowed to see.
 */
export const exportMyData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;

    const [profile, profilePrivate, sessions, notifications, blocks, reports] =
      await Promise.all([
        supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
        supabase.from("profiles_private").select("*").eq("id", userId).maybeSingle(),
        supabase
          .from("session_participants")
          .select("session_id, status, joined_at")
          .eq("user_id", userId),
        supabase
          .from("notifications")
          .select("id, type, title, body, link, created_at, read_at")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(500),
        supabase.from("user_blocks").select("blocked_id, reason, created_at"),
        supabase
          .from("reports")
          .select("id, kind, status, created_at")
          .eq("reporter_id", userId),
      ]);

    return {
      generated_at: new Date().toISOString(),
      user_id: userId,
      profile: profile.data ?? null,
      profile_private: profilePrivate.data ?? null,
      session_history: sessions.data ?? [],
      notifications: notifications.data ?? [],
      blocked_users: blocks.data ?? [],
      reports: reports.data ?? [],
    };
  });

/**
 * Mark the account for deletion. We don't hard-delete — we set
 * deletion_requested_at and let the user recover by signing back in within
 * 30 days. A separate purge job can pick these up after the grace period.
 */
export const requestAccountDeletion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z.object({ confirm: z.literal("DELETE") }).parse(input),
  )
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("profiles_private")
      .update({ deletion_requested_at: new Date().toISOString() } as any)
      .eq("id", userId);
    if (error) throw new Error(error.message);
    return { ok: true, grace_days: 30 };
  });

export const cancelAccountDeletion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("profiles_private")
      .update({ deletion_requested_at: null } as any)
      .eq("id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getDeletionStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data } = await supabase
      .from("profiles_private")
      .select("deletion_requested_at")
      .eq("id", userId)
      .maybeSingle();
    const requestedAt = (data as any)?.deletion_requested_at ?? null;
    if (!requestedAt) return { requested: false as const };
    const requested = new Date(requestedAt);
    const purgeAt = new Date(requested.getTime() + 30 * 24 * 60 * 60 * 1000);
    return {
      requested: true as const,
      requested_at: requested.toISOString(),
      purge_at: purgeAt.toISOString(),
      days_remaining: Math.max(
        0,
        Math.ceil((purgeAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000)),
      ),
    };
  });
