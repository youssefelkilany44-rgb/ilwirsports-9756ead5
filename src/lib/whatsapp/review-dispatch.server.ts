/**
 * 026 T053 — the one WhatsApp send in the review pipeline.
 *
 * The pipeline already delivers a push claim, a bell row and an email. This adds
 * a fourth, optional channel for the first player ask only, and it is built so
 * that its absence changes nothing:
 *
 *   - a blocked send is a reason, not a throw, and the push/email already sent
 *     stand on their own;
 *   - the log row is claimed BEFORE the send, so a second run for the same
 *     (user, session, template) finds the unique row and stops. That is what
 *     makes the dispatch idempotent without trusting the planner;
 *   - the row is the record of what happened: `queued` → `sent` with the
 *     provider id, or `failed`/`skipped`. Nothing is deleted, so the monthly
 *     cap keeps counting a message that was attempted.
 *
 * No phone number and no message body is ever logged or returned.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  evaluateWhatsAppPolicy,
  whatsappDailyCap,
  whatsappFlagEnabled,
  whatsappMonthlyCap,
  type WhatsAppBlockReason,
} from "@/lib/whatsapp/policy.server";
import {
  deliverWhatsAppTemplate,
  whatsappConnectorConfigured,
  type WhatsAppGatewayResult,
} from "@/lib/whatsapp/gateway.server";
import type { WhatsAppAdapterFailure, WhatsAppTemplate } from "@/lib/whatsapp/adapter.server";

/** The approved template (see specs/026-owner-requests-1028/whatsapp-template.md). */
export const REVIEW_WHATSAPP_TEMPLATE = "session_review_request";
/** Log `kind` for this message class. */
export const REVIEW_WHATSAPP_KIND = "session_review";

export type ReviewWhatsAppRequest = {
  userId: string;
  sessionId: string;
  sessionTitle: string;
  /** Full review URL, e.g. https://ilwirsports.app/sessions/<id>/review */
  reviewUrl: string;
  displayName: string | null;
  /** Verified phone, or null. A null phone never becomes an empty recipient. */
  phone: string | null;
  optedIn: boolean;
  /** Messages already counted this month, before this one. */
  sentThisMonth: number;
  /** Optional messages already counted today (MYT), before this one (028 T090). */
  sentToday?: number;
};

export type ReviewWhatsAppOutcome =
  | { outcome: "sent"; providerMessageId: string | null }
  | { outcome: "already" }
  | { outcome: "skipped"; reason: WhatsAppBlockReason | "no_phone" | "feature_pending_migration" }
  | { outcome: "failed"; reason: "log_failed" | WhatsAppAdapterFailure };

type DeliverFn = (to: string, template: WhatsAppTemplate) => Promise<WhatsAppGatewayResult>;

/** `{name}`: the first word of the display name, never an identifier. */
export function whatsappNameParam(displayName: string | null): string {
  const first = (displayName ?? "").trim().split(/\s+/)[0] ?? "";
  return first || "there";
}

/** `{session}`: the host's title, cut at 60 characters on a word boundary. */
export function whatsappSessionParam(title: string | null, maxLength = 60): string {
  const clean = (title ?? "").replace(/\s+/g, " ").trim() || "your session";
  if (clean.length <= maxLength) return clean;
  const cut = clean.slice(0, maxLength);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 20 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

function isUniqueViolation(error: { code?: string } | null): boolean {
  return error?.code === "23505";
}

function isMissingMigrationError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205" || error.code === "42703") return true;
  return /relation .*whatsapp_(preferences|message_log).* does not exist/i.test(
    String(error.message ?? ""),
  );
}

/**
 * Whether the optional channel could send at all right now. The pipeline asks
 * this once per run so that, while the feature is off (today's default), it does
 * not read consent, phones or the month's count for nobody.
 */
export function reviewWhatsAppAvailable(): boolean {
  return whatsappFlagEnabled() && whatsappConnectorConfigured();
}

export async function dispatchReviewWhatsApp(
  request: ReviewWhatsAppRequest,
  options: { deliver?: DeliverFn } = {},
): Promise<ReviewWhatsAppOutcome> {
  const decision = evaluateWhatsAppPolicy({
    flagEnabled: whatsappFlagEnabled(),
    connectorConfigured: whatsappConnectorConfigured(),
    templateName: REVIEW_WHATSAPP_TEMPLATE,
    optedIn: request.optedIn,
    sentToday: request.sentToday,
    dailyCap: request.sentToday !== undefined ? whatsappDailyCap() : undefined,
    sentThisMonth: request.sentThisMonth,
    monthlyCap: whatsappMonthlyCap(),
  });
  if (!decision.allowed) return { outcome: "skipped", reason: decision.reason };

  const claim = await supabaseAdmin.from("whatsapp_message_log").insert({
    kind: REVIEW_WHATSAPP_KIND,
    session_id: request.sessionId,
    user_id: request.userId,
    template: REVIEW_WHATSAPP_TEMPLATE,
    status: "queued",
  });
  if (claim.error) {
    if (isUniqueViolation(claim.error)) return { outcome: "already" };
    if (isMissingMigrationError(claim.error)) {
      return { outcome: "skipped", reason: "feature_pending_migration" };
    }
    return { outcome: "failed", reason: "log_failed" };
  }

  const mark = async (status: "sent" | "failed" | "skipped", providerMessageId?: string | null) => {
    const { error } = await supabaseAdmin
      .from("whatsapp_message_log")
      .update({ status, provider_message_id: providerMessageId ?? null })
      .eq("user_id", request.userId)
      .eq("session_id", request.sessionId)
      .eq("template", REVIEW_WHATSAPP_TEMPLATE);
    if (error) {
      // The message outcome is already decided; a failed bookkeeping write must
      // not turn a sent message into an exception.
      console.warn("[whatsapp] log status not recorded", { status });
    }
  };

  if (!request.phone) {
    await mark("skipped");
    return { outcome: "skipped", reason: "no_phone" };
  }

  const deliver = options.deliver ?? ((to, template) => deliverWhatsAppTemplate(to, template));
  const result = await deliver(request.phone, {
    name: REVIEW_WHATSAPP_TEMPLATE,
    languageCode: "en",
    parameters: [
      whatsappNameParam(request.displayName),
      whatsappSessionParam(request.sessionTitle),
      request.reviewUrl,
    ],
  });

  if (result.status === "sent") {
    await mark("sent", result.providerMessageId);
    return { outcome: "sent", providerMessageId: result.providerMessageId };
  }
  if (result.status === "not_configured") {
    await mark("skipped");
    return { outcome: "skipped", reason: "not_configured" };
  }
  await mark("failed");
  return { outcome: "failed", reason: result.code };
}
