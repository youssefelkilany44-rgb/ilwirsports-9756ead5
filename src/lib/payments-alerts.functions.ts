import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { ADMIN_AUTHORITY_ROLES } from "@/lib/admin-authority-roles";
import { dedupeAdminRecipients } from "@/lib/admin-recipients";

/**
 * Verification alert thresholds — derived from the Stage 2 rollout doc:
 *  - ocr_failed > 10% of ocr_started over the window → investigate
 *  - tamper_flag + ai_flag combined volume above baseline → notify trust team
 *  - duplicate_hash any occurrence → manual review
 *
 * Tunable via env so we can dial them down per environment without a
 * code change.
 */
const ALERT_RULES = {
  windowHours: 1,
  ocrFailRatePct: Number(process.env.VERIFY_ALERT_OCR_FAIL_PCT ?? 10),
  ocrFailMinSample: 5,
  fraudFlagBurst: Number(process.env.VERIFY_ALERT_FRAUD_BURST ?? 5),
  duplicateHashAny: 1,
  cooldownMinutes: 30,
} as const;

type Bucket = { kind: string; severity: string; total: number };

function dedupeKey(rule: string) {
  return `verify-alert::${rule}`;
}

/**
 * Evaluate verification_events over the alert window and emit admin
 * notifications when thresholds are exceeded. Idempotent inside the cooldown
 * window via `notifications.dedupe`-style key embedded in the title.
 *
 * Designed to be called periodically (cron / scheduled task) or on-demand
 * from the admin Payments Health page.
 */
export const evaluateVerificationAlerts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { dryRun?: boolean }) =>
    z.object({ dryRun: z.boolean().optional() }).parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as any;

    // Admin only. (This was two identical has_role("admin") calls assigned to
    // `isAdmin` and `isSuper`; one call decides it.)
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: (context as any).userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Admin only");

    const since = new Date(Date.now() - ALERT_RULES.windowHours * 3600_000).toISOString();
    // Service-role: EXECUTE on verification_stats was revoked from
    // `authenticated` in 20260704045941, so the caller's own client gets
    // "permission denied for function verification_stats". Admin is checked above.
    const { data: rows } = await supabaseAdmin.rpc("verification_stats", {
      _since: since,
    });
    const stats: Bucket[] = (rows ?? []) as Bucket[];

    const totalOf = (kind: string) =>
      stats.filter((r) => r.kind === kind).reduce((acc, r) => acc + Number(r.total), 0);

    const ocrStarted = totalOf("ocr_started");
    const ocrFailed = totalOf("ocr_failed");
    const tamperFlag = totalOf("tamper_flag");
    const aiFlag = totalOf("ai_flag");
    const duplicateHash = totalOf("duplicate_hash");
    const fraudBurst = tamperFlag + aiFlag;

    const triggered: Array<{ rule: string; message: string }> = [];

    if (
      ocrStarted >= ALERT_RULES.ocrFailMinSample &&
      (ocrFailed / Math.max(1, ocrStarted)) * 100 >= ALERT_RULES.ocrFailRatePct
    ) {
      triggered.push({
        rule: "ocr_fail_rate",
        message: `OCR failure rate ${Math.round((ocrFailed / ocrStarted) * 100)}% (${ocrFailed}/${ocrStarted}) over the last ${ALERT_RULES.windowHours}h.`,
      });
    }
    if (fraudBurst >= ALERT_RULES.fraudFlagBurst) {
      triggered.push({
        rule: "fraud_flag_burst",
        message: `Fraud flag burst: ${fraudBurst} events (tamper=${tamperFlag}, ai=${aiFlag}) over the last ${ALERT_RULES.windowHours}h.`,
      });
    }
    if (duplicateHash >= ALERT_RULES.duplicateHashAny) {
      triggered.push({
        rule: "duplicate_hash",
        message: `${duplicateHash} duplicate-receipt event(s) detected — manual review needed.`,
      });
    }

    if (data.dryRun || triggered.length === 0) {
      return { since, triggered, delivered: 0, dryRun: !!data.dryRun };
    }

    // Deliver as in-app notifications to all admins, suppressing duplicate
    // alerts during the cooldown window via a check on the recent
    // notifications table (admin client bypasses RLS).
    const cooldownSince = new Date(Date.now() - ALERT_RULES.cooldownMinutes * 60_000).toISOString();
    const { data: admins } = await supabaseAdmin
      .from("user_roles")
      .select("user_id, role")
      .in("role", ADMIN_AUTHORITY_ROLES);
    const adminIds = dedupeAdminRecipients((admins ?? []) as Array<{ user_id: string; role: string }>);

    let delivered = 0;
    for (const t of triggered) {
      const key = dedupeKey(t.rule);
      const { data: recent } = await supabaseAdmin
        .from("notifications")
        .select("id")
        .eq("type", "verify_alert")
        .ilike("title", `${key}%`)
        .gte("created_at", cooldownSince)
        .limit(1);
      if ((recent ?? []).length > 0) continue;

      const inserts = adminIds.map((uid) => ({
        user_id: uid,
        type: "verify_alert",
        title: `${key} · ${t.rule}`,
        body: t.message,
        link: "/admin/payments-health",
      }));
      if (inserts.length) {
        await supabaseAdmin.from("notifications").insert(inserts);
      }

      // Also persist as a verification_event for the audit trail.
      await supabase.rpc("log_verification_event", {
        _session_id: null,
        _payment_id: null,
        _kind: "alert_fired",
        _severity: "warn",
        _message: t.message,
        _metadata: { rule: t.rule, window_hours: ALERT_RULES.windowHours },
      });

      // Optional: forward to Slack / webhook when configured.
      const webhook = process.env.VERIFY_ALERT_WEBHOOK_URL;
      if (webhook) {
        try {
          await fetch(webhook, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: `:rotating_light: *Payment verification alert* — ${t.rule}\n${t.message}`,
            }),
          });
        } catch (e) {
          console.error("[verify-alert] webhook failed:", (e as Error).message);
        }
      }

      delivered++;
    }

    return {
      since,
      triggered,
      delivered,
      cooldownMinutes: ALERT_RULES.cooldownMinutes,
      dryRun: false,
    };
  });
