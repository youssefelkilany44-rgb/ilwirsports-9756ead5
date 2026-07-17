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

    const [profile, profileSensitive, profilePrivate, sessions, notifications, blocks, reports] =
      await Promise.all([
        supabase
          .from("profiles")
          .select(
            "id,username,display_name,avatar_url,bio,bio_public,city,created_at,updated_at,display_tier,is_public,is_verified,onboarded,onboarded_at,can_organize,organizer_approved_at,verified_at,fit_pref,jersey_size",
          )
          .eq("id", userId)
          .maybeSingle(),
        (supabase.rpc as any)("get_my_profile_sensitive_fields"),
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
          .select("id, target_type, status, created_at")
          .eq("reporter_id", userId),
      ]);

    return {
      generated_at: new Date().toISOString(),
      user_id: userId,
      profile: profile.data ?? null,
      profile_sensitive:
        (Array.isArray(profileSensitive.data) ? profileSensitive.data[0] : profileSensitive.data) ??
        null,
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
  .inputValidator((input) => z.object({ confirm: z.literal("DELETE") }).parse(input))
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

/**
 * Reset every preference column on profiles_private back to its database
 * default. We deliberately skip identity, legal/consent, and the deletion
 * grace marker — those should never be wiped by a settings reset.
 */
export const resetAllSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ confirm: z.literal("RESET") }).parse(input))
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const defaults = {
      // Reminders
      reminders_enabled: true,
      reminder_frequency: "daily",
      reminder_time: "09:00:00",
      reminder_personality: "gentle",
      reward_expiry_alerts_enabled: true,
      expiry_alert_channel: "in_app",
      expiry_alert_days: 7,
      inactivity_pause_days: 14,
      prayer_streak_optin: false,
      prayer_reminders_enabled: true,
      checkin_reminders_enabled: true,
      // Notifications
      notif_sessions: true,
      notif_clubs: true,
      notif_messages: true,
      notif_mentions: true,
      notif_nearby: true,
      notif_silent_prayer: true,
      notif_drops: false,
      notif_achievements: true,
      notif_minimal_mode: false,
      notif_digest_mode: false,
      notif_quiet_start: null,
      notif_quiet_end: null,
      notif_session_emails: true,
      notif_promos: false,
      notif_orders: true,
      notif_deen: true,
      notif_host_updates: true,
      notif_referrals: true,
      // Privacy
      session_visibility: "public",
      online_status_visibility: "everyone",
      invite_permission: "open",
      // Barakah
      barakah_mode: true,
      ramadan_auto_detect: true,
      friday_reminder: true,
      glow_mode: false,
    };
    const { error } = await supabase
      .from("profiles_private")
      .update(defaults as any)
      .eq("id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
