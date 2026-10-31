/**
 * 023 T27 — marketing email sender (server half, behind a server function).
 *
 * Named `.functions.ts`, not `.server.ts`, because a route imports it: the repo's
 * client-reachability guard (scripts/review-diff.cjs R2) refuses a `.server`
 * import from a route, and `createServerFn` is what makes this module safe to
 * name from a route.
 *
 * Wires the pure flow in `marketing-send.ts` to the real ledger, the real
 * provider and the real secret. Two things are deliberately different from the
 * transactional dispatcher:
 *
 *   1. This module is never imported by `send.server.ts`, and `send.server.ts`
 *      is never imported here. The two streams share only the sender identity
 *      (SITE_NAME / SENDER_DOMAIN / FROM_DOMAIN) exported from `send-email.ts`.
 *   2. The ledger write goes through the service role because
 *      `marketing_email_deliveries` is service_role-only by grant. Consent is
 *      read with the CALLER's client, so RLS still limits it to their own row.
 *
 * The only user-facing entry point is a test-send: it takes no recipient, reads
 * the caller's own verified address, and refuses when the caller has not opted
 * in. There is no campaign blast in this file — a campaign needs an owner
 * decision and a reviewed audience, and inventing one here would be the exact
 * mass-mailing risk the spec forbids.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { EmailAPIError, sendLovableEmail } from "@lovable.dev/email-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { reportServerError } from "@/lib/error-reporter.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { FROM_DOMAIN, SENDER_DOMAIN, SITE_NAME } from "@/lib/email-templates/send-email";
import { DOMAIN_DICTIONARIES } from "@/lib/i18n-domain-resources";
import type { Locale } from "@/lib/i18n";
import {
  signUnsubscribeToken,
  unsubscribeUrlFor,
  type MarketingConsentRow,
} from "@/lib/email/marketing-consent";
import {
  deliverMarketingEmail,
  marketingFooter,
  type MarketingLedger,
  type MarketingSendResult,
  type MarketingTransport,
} from "@/lib/email/marketing-send";

/** Postgres unique-violation. The partial index from 20261029120000 raises it. */
const UNIQUE_VIOLATION = "23505";

const ledger: MarketingLedger = {
  async claim({ campaignId, userId }) {
    // Insert-first: the database decides, so two workers racing on the same
    // (campaign, user) cannot both get "claimed".
    const { error } = await supabaseAdmin
      .from("marketing_email_deliveries")
      .insert({ campaign_id: campaignId, user_id: userId, status: "queued" });
    if (!error) return "claimed";
    if (error.code === UNIQUE_VIOLATION) return "duplicate";
    throw new Error(`marketing_ledger_claim_failed:${error.code ?? "unknown"}`);
  },

  async settle({ campaignId, userId, status, providerMessageId, errorCode }) {
    // Scoped to the `queued` row we claimed, so a late settle can never
    // overwrite a different delivery.
    const { error } = await supabaseAdmin
      .from("marketing_email_deliveries")
      .update({
        status,
        provider_message_id: providerMessageId ?? null,
        error_code: errorCode ?? null,
      })
      .eq("campaign_id", campaignId)
      .eq("user_id", userId)
      .eq("status", "queued");
    if (error) {
      // A settle that fails leaves the row `queued`, which blocks a retry.
      // That is an operator problem, so it goes to the error reporter rather
      // than a console line nobody reads.
      await reportServerError({
        source: "marketing.settle",
        message: `ledger settle failed: ${error.code ?? "unknown"}`,
        context: { status },
      });
    }
  },
};

const transport: MarketingTransport = {
  async send(args) {
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) throw new Error("LOVABLE_API_KEY is not configured");
    try {
      const res = await sendLovableEmail(
        {
          to: args.to,
          from: `${SITE_NAME} <noreply@${FROM_DOMAIN}>`,
          sender_domain: SENDER_DOMAIN,
          subject: args.subject,
          html: args.html,
          text: args.text,
          purpose: args.purpose,
          label: args.label,
          // The managed API has no `headers` field: it attaches
          // List-Unsubscribe from this token. `args.headers` is produced by the
          // sender and is what a raw-SMTP transport would set verbatim.
          unsubscribe_token: args.unsubscribeToken,
          idempotency_key: args.idempotencyKey,
        },
        { apiKey, sendUrl: process.env.LOVABLE_SEND_URL },
      );
      if (!res.success) throw new Error("provider returned success=false");
      return { sent: true, messageId: res.message_id ?? args.idempotencyKey };
    } catch (error) {
      if (error instanceof EmailAPIError && error.code === "recipient_suppressed") {
        return { sent: false, reason: "recipient_suppressed" };
      }
      throw error;
    }
  },
};

function marketingOrigin(): string {
  return (process.env.PUBLIC_APP_ORIGIN ?? "").replace(/\/+$/, "") || "https://ilwirsports.app";
}

function footerLabel(
  locale: Locale,
  key: "marketing.footer.why" | "marketing.footer.unsubscribe",
): string {
  const dictionary = DOMAIN_DICTIONARIES[locale] as Record<string, string>;
  return dictionary[key] ?? DOMAIN_DICTIONARIES.en[key];
}

/** A plain, truthful test message. No offer, no price, no invented product. */
function testMessage(locale: Locale, unsubscribeUrl: string) {
  const footer = marketingFooter({
    labels: {
      why: footerLabel(locale, "marketing.footer.why"),
      unsubscribe: footerLabel(locale, "marketing.footer.unsubscribe"),
    },
    unsubscribeUrl,
  });
  const subject = "ILWIR SPORTS — marketing email test";
  const html = [
    `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#18181b">`,
    `<h1 style="font-size:20px;margin:0 0 12px">Marketing email test</h1>`,
    `<p style="font-size:14px;line-height:1.6;margin:0 0 12px">This is a test of the ILWIR SPORTS marketing email path, sent to your own address.</p>`,
    `<p style="font-size:14px;line-height:1.6;margin:0">It is not an offer and nothing in it can be bought.</p>`,
    footer.html,
    `</div>`,
  ].join("");
  const text = [
    "Marketing email test",
    "",
    "This is a test of the ILWIR SPORTS marketing email path, sent to your own address.",
    "It is not an offer and nothing in it can be bought.",
    "",
    footer.text,
  ].join("\n");
  return { subject, html, text };
}

const TestSendInput = z.object({
  /** The caller's own UI locale. Only affects the footer copy. */
  locale: z.enum(["en", "ms", "ar", "id", "tr", "ur", "fr"]).optional(),
});

/**
 * Send one marketing email to the signed-in admin's own address.
 *
 * - No recipient parameter exists, so this cannot be pointed at a player.
 * - Admin role is re-checked server-side before anything is read or sent.
 * - Consent is honoured, not bypassed: an admin who has not opted in gets
 *   `not_opted_in` and must turn the switch on first. The gate has no exception
 *   for testing, because an exception is how a gate stops being a gate.
 */
export const sendMarketingTestEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => TestSendInput.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as unknown as {
      userId: string;
      supabase: {
        rpc: (
          fn: string,
          args: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { message: string } | null }>;
        auth: {
          getUser: () => Promise<{
            data: { user: { email?: string | null } | null } | null;
          }>;
        };
        from: (table: string) => {
          select: (cols: string) => {
            eq: (
              col: string,
              val: string,
            ) => {
              maybeSingle: () => Promise<{
                data: MarketingConsentRow | null;
                error: { message: string } | null;
              }>;
            };
          };
        };
      };
    };

    const { data: isAdmin, error: roleErr } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (roleErr) throw new Error("role_check_failed");
    if (!isAdmin) throw new Error("Forbidden: admin role required");

    // The recipient is the caller's own verified address. It is read from the
    // session, never from the request, so this cannot be aimed at a player.
    const { data: auth } = await supabase.auth.getUser();
    const recipientEmail = auth?.user?.email as string | undefined;
    if (!recipientEmail) throw new Error("no_verified_email");

    const { data: consentRow } = await supabase
      .from("marketing_email_consent")
      .select("user_id, opted_in, opted_in_at, unsubscribed_at")
      .eq("user_id", userId)
      .maybeSingle();

    const origin = marketingOrigin();
    if (!/^https:\/\//.test(origin)) {
      throw new Error("Marketing email needs an https origin (set PUBLIC_APP_ORIGIN).");
    }

    const locale = (data?.locale ?? "en") as Locale;
    const campaignId = crypto.randomUUID();
    const unsubscribeToken = await signUnsubscribeToken({
      userId,
      secret: process.env.SIGNED_ACTION_SECRET,
      nowMs: Date.now(),
    });
    const unsubscribeUrl = unsubscribeUrlFor(origin, unsubscribeToken);
    const message = testMessage(locale, unsubscribeUrl);

    const result = await deliverMarketingEmail({
      campaignId,
      userId,
      recipientEmail,
      subject: message.subject,
      html: message.html,
      text: message.text,
      unsubscribeToken,
      unsubscribeUrl,
      consent: (consentRow as MarketingConsentRow | null) ?? null,
      ledger,
      transport,
    });
    return { ...result, campaignId };
  });

const CompliantCampaignInput = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(1000),
  url: z
    .string()
    .trim()
    .max(500)
    .refine(
      (u) => /^https:\/\//i.test(u) || (u.startsWith("/") && !u.startsWith("//") && !u.includes("\\")),
      { message: "URL must be https:// or a relative path starting with /" },
    )
    .nullable()
    .optional(),
  audience: z.record(z.string(), z.unknown()).optional(),
  scheduled_at: z.string().datetime({ offset: true }).nullable().optional(),
  confirm_token: z.string().max(512).nullable().optional(),
  locale: z.enum(["en", "ms", "ar", "id", "tr", "ur", "fr"]).optional(),
});

/**
 * Spec 028 T092 — Admin-only compliant marketing email campaign (preview -> confirm_token -> send).
 * Enforces `marketing_email_consent`, RFC 8058 `List-Unsubscribe` headers + footer link,
 * 22:00–08:00 MYT quiet-hours deferral, 1/day per-user frequency cap, and `notification_campaigns` logging.
 */
export const sendCompliantMarketingCampaign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => CompliantCampaignInput.parse(d ?? {}))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as unknown as {
      userId: string;
      supabase: {
        rpc: (
          fn: string,
          args: Record<string, unknown>,
        ) => Promise<{ data: unknown; error: { message: string } | null }>;
      };
    };
    const rpc = supabase.rpc.bind(supabase);
    const { data: isAdmin, error: roleErr } = await rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (roleErr) throw new Error("[role_check_failed] Could not verify admin authority.");
    if (!isAdmin) throw new Error("[forbidden] Admin role required.");

    const locale = (data.locale ?? "en") as Locale;
    const { runCompliantEmailCampaign } = await import("@/lib/email/campaign-compliance.server");
    return runCompliantEmailCampaign({
      actorId: userId,
      title: data.title,
      body: data.body,
      url: data.url ?? null,
      audience: data.audience as never,
      scheduledAt: data.scheduled_at ?? null,
      confirmToken: data.confirm_token ?? null,
      origin: marketingOrigin(),
      whyLabel: footerLabel(locale, "marketing.footer.why"),
      unsubscribeLabel: footerLabel(locale, "marketing.footer.unsubscribe"),
      ledger,
      transport,
    });
  });
