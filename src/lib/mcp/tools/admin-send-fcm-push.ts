import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
} from "./_confirm-token";
import { fcmConfigStatus, sendFcmMessage } from "@/lib/fcm.server";

const MAX_TOKENS_PER_DISPATCH = 250;

function isSafeIlwirDeepLink(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//") && !trimmed.includes("\\");
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.origin === "https://ilwirsports.app";
  } catch {
    return false;
  }
}

/**
 * R161b — Closed-App / Lock-Screen FCM Push MCP Tool (Admin only, preview -> confirm_token).
 * Dispatches real Firebase Cloud Messaging HTTP v1 notifications (with 24h TTL so phones
 * wake and receive even when the app or screen is closed) while strictly enforcing
 * `profiles_private` category opt-outs (`notif_promos`, `notif_sessions`, `notif_deen`,
 * `notif_messages`, `notif_minimal_mode`), strict deep-link origin validation, and
 * exact token-ID cohort binding in the single-use confirm_token.
 */
export default defineTool({
  name: "admin_send_fcm_push",
  title: "Admin: send closed-app FCM push notification (preview -> confirm)",
  description:
    "Admin only. Two-step (preview -> confirm_token) closed-app / lock-screen FCM push dispatcher. Targets a single user_id, a city, or all active opted-in push tokens (max 250 tokens per run), honoring profiles_private opt-out preferences. Always call without confirm_token first to inspect recipient count and FCM readiness, then confirm with the returned confirm_token after explicit owner approval.",
  inputSchema: {
    target_mode: z.enum(["user", "city", "all_active_tokens"]),
    user_id: z.string().uuid().optional().describe("Required when target_mode='user'"),
    city: z.string().trim().min(2).max(80).optional().describe("Required when target_mode='city'"),
    title: z.string().trim().min(2).max(100),
    body: z.string().trim().min(4).max(240),
    deep_link: z.string().trim().min(1).max(300).default("/"),
    category: z.enum(["promos", "sessions", "deen", "messages"]).default("promos"),
    reason: z.string().trim().min(8).max(200).describe("Audit reason (minimum 8 characters)"),
    confirm_token: z.string().optional().describe("Single-use confirm_token from preview step"),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  handler: async (input, ctx) => {
    const guard = await requireAdmin(ctx);
    if (!guard.ok) return guardError(guard);

    if (input.target_mode === "user" && !input.user_id) {
      return errorResult("user_id is required when target_mode='user'.", "validation_error");
    }
    if (input.target_mode === "city" && !input.city) {
      return errorResult("city is required when target_mode='city'.", "validation_error");
    }
    if (!isSafeIlwirDeepLink(input.deep_link)) {
      return errorResult(
        "deep_link must be a single-slash app-relative path (not '//') or an exact https://ilwirsports.app URL.",
        "validation_error",
      );
    }

    const fcmStatus = fcmConfigStatus();
    if (!fcmStatus.serviceAccount || !fcmStatus.projectId) {
      return errorResult(
        `FCM is not configured on this server (${fcmStatus.serviceAccountErrorCode ?? "missing_env"}).`,
        "fcm_unconfigured",
      );
    }

    const sb = supabaseServiceRole() as any;

    let targetUserIds: string[] | null = null;
    if (input.target_mode === "user" && input.user_id) {
      targetUserIds = [input.user_id];
    } else if (input.target_mode === "city" && input.city) {
      const { data: cityProfiles, error: cityErr } = await sb
        .from("profiles")
        .select("id")
        .ilike("city", `%${input.city}%`)
        .limit(400);
      if (cityErr) {
        return errorResult(`Could not resolve city audience: ${cityErr.message}`, "db_error");
      }
      targetUserIds = (cityProfiles ?? []).map((p: any) => String(p.id));
    }

    let tokenQuery = sb
      .from("fcm_tokens")
      .select("id, user_id, token")
      .eq("is_active", true)
      .order("updated_at", { ascending: false })
      .limit(MAX_TOKENS_PER_DISPATCH);

    if (targetUserIds !== null) {
      if (targetUserIds.length === 0) {
        return jsonResult({
          mode: input.confirm_token ? "executed" : "preview",
          recipient_users: 0,
          active_tokens: 0,
          skipped_opted_out: 0,
          sent: 0,
          failed: 0,
          note: "No matching users with active FCM tokens.",
        });
      }
      tokenQuery = tokenQuery.in("user_id", targetUserIds);
    }

    const { data: tokens, error: tokErr } = await tokenQuery;
    if (tokErr) {
      return errorResult(`Could not load active FCM tokens: ${tokErr.message}`, "db_error");
    }

    const rawTokens = (tokens ?? []) as Array<{ id: string; user_id: string; token: string }>;
    const candidateUserIds = Array.from(new Set(rawTokens.map((t) => t.user_id)));

    // Enforce profiles_private opt-out preferences (never bypass user privacy settings)
    const optedOutUsers = new Set<string>();
    if (candidateUserIds.length > 0) {
      const { data: prefs, error: prefErr } = await sb
        .from("profiles_private")
        .select("user_id, notif_promos, notif_sessions, notif_deen, notif_messages, notif_minimal_mode")
        .in("user_id", candidateUserIds);
      if (prefErr) {
        return errorResult(`Could not verify notification preferences: ${prefErr.message}`, "db_error");
      }
      const prefCol = `notif_${input.category}` as const;
      for (const p of prefs ?? []) {
        const uid = String(p.user_id);
        if (p[prefCol] === false) {
          optedOutUsers.add(uid);
        } else if (input.category === "promos" && p.notif_minimal_mode === true) {
          optedOutUsers.add(uid);
        }
      }
    }

    const activeTokens = rawTokens.filter((t) => !optedOutUsers.has(t.user_id));
    const skippedOptedOut = rawTokens.length - activeTokens.length;
    const uniqueUsers = new Set(activeTokens.map((t) => t.user_id));
    const tokenIds = activeTokens.map((t) => t.id).sort();

    const targetKey =
      input.target_mode === "user"
        ? `user:${input.user_id}`
        : input.target_mode === "city"
          ? `city:${input.city?.toLowerCase()}`
          : "all_active_tokens";
    const fingerprint = fingerprintConfirmState({
      target_mode: input.target_mode,
      targetKey,
      title: input.title,
      body: input.body,
      deep_link: input.deep_link,
      category: input.category,
      tokenIds,
    });

    if (!input.confirm_token) {
      const confirm_token = issueConfirmToken({
        actorId: guard.userId,
        tool: "admin_send_fcm_push",
        target: targetKey,
        fingerprint,
      });
      return jsonResult({
        mode: "preview",
        fcm_configured: true,
        target_mode: input.target_mode,
        target: targetKey,
        recipient_users: uniqueUsers.size,
        active_tokens: activeTokens.length,
        skipped_opted_out: skippedOptedOut,
        capped_at: MAX_TOKENS_PER_DISPATCH,
        payload_preview: {
          title: input.title,
          body: input.body,
          deep_link: input.deep_link,
          category: input.category,
          ttl_seconds: 86400,
        },
        confirm_token,
        next_step: "Ask the owner to approve this push, then call admin_send_fcm_push again with the exact same arguments plus confirm_token.",
      });
    }

    const redeemed = await redeemConfirmTokens(sb, {
      actorId: guard.userId,
      tool: "admin_send_fcm_push",
      entries: [{ token: input.confirm_token, target: targetKey, fingerprint }],
    });
    if (!redeemed.ok) {
      return errorResult(`Confirmation rejected (${redeemed.code}). Run preview again.`, redeemed.code);
    }

    let sent = 0;
    let failed = 0;
    let invalidTokensDeactivated = 0;

    for (const row of activeTokens) {
      const res = await sendFcmMessage({
        token: row.token,
        title: input.title,
        body: input.body,
        url: input.deep_link,
        category: input.category,
        ttlSeconds: 86400,
      });
      if (res.ok) {
        sent += 1;
      } else {
        failed += 1;
        if (res.invalidToken) {
          await sb.from("fcm_tokens").update({ is_active: false }).eq("id", row.id);
          invalidTokensDeactivated += 1;
        }
      }
    }

    await sb.from("store_audit_log").insert({
      actor: guard.userId,
      action: "mcp.admin_send_fcm_push",
      entity: "fcm_push",
      entity_id: targetKey,
      after: {
        reason: input.reason,
        category: input.category,
        deep_link: input.deep_link,
        recipient_users: uniqueUsers.size,
        active_tokens: activeTokens.length,
        skipped_opted_out: skippedOptedOut,
        sent,
        failed,
        invalidTokensDeactivated,
      },
    });

    return jsonResult({
      mode: "executed",
      target: targetKey,
      recipient_users: uniqueUsers.size,
      active_tokens: activeTokens.length,
      skipped_opted_out: skippedOptedOut,
      sent,
      failed,
      invalid_tokens_deactivated: invalidTokensDeactivated,
    });
  },
});
