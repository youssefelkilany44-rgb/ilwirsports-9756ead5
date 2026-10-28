/**
 * 023 T27 — marketing email sender (pure half).
 *
 * The consent, token and header primitives already live in `marketing-consent.ts`.
 * This file is the send path built on top of them, and it is deliberately
 * separate from the transactional dispatcher: nothing here is imported by
 * `send.server.ts`, and every mail it emits is labelled `marketing:`.
 *
 * The rules it encodes, in order — the order matters, because each step is a
 * reason not to send:
 *
 *   1. Consent is checked FIRST. No opt-in row means no ledger row and no
 *      provider call. A marketing send is never the thing that discovers a
 *      user has not consented.
 *   2. The (campaign, user) slot is claimed in the ledger before the provider is
 *      called. A duplicate claim returns without sending, so a retried job or a
 *      double-clicked button cannot deliver twice. The database backs this with
 *      a partial unique index (migration 20261029120000); the in-process claim
 *      is the fast path, the index is the guarantee.
 *   3. A `failed` row is settled, not deleted, so the operator can see the
 *      attempt — and so the slot becomes claimable again for a retry.
 *
 * Everything is injected (consent row, ledger, transport, clock-free), so the
 * whole flow is testable without an environment, a network or a database.
 */
import {
  isMarketingOptedIn,
  marketingMailHeaders,
  type MarketingConsentRow,
} from "@/lib/email/marketing-consent";

/** The provider's own purpose field. Transactional mail sends `transactional`. */
export const MARKETING_PURPOSE = "marketing" as const;
/** Every marketing label starts here, so provider logs separate the two streams. */
export const MARKETING_LABEL_PREFIX = "marketing:";

export function marketingLabel(campaignId: string): string {
  return `${MARKETING_LABEL_PREFIX}${campaignId}`;
}

export type MarketingDeliveryStatus = "sent" | "failed" | "suppressed";

/** Closed set. A provider message never becomes a reason code. */
export type MarketingSendReason =
  | "not_opted_in"
  | "already_sent"
  | "suppressed"
  | "send_failed";

export type MarketingSendResult =
  | { sent: true; messageId: string }
  | { sent: false; reason: MarketingSendReason };

/** Claim-then-settle. Both calls are idempotent by contract. */
export interface MarketingLedger {
  /**
   * Reserve the (campaign, user) slot. `duplicate` means a live row already
   * exists — a `sent`, `queued` or `suppressed` delivery. A `failed` row is not
   * live, so it can be claimed again.
   */
  claim(args: { campaignId: string; userId: string }): Promise<"claimed" | "duplicate">;
  settle(args: {
    campaignId: string;
    userId: string;
    status: MarketingDeliveryStatus;
    providerMessageId?: string | null;
    errorCode?: string | null;
  }): Promise<void>;
}

export interface MarketingTransportArgs {
  to: string;
  subject: string;
  html: string;
  text: string;
  purpose: typeof MARKETING_PURPOSE;
  label: string;
  unsubscribeToken: string;
  /**
   * RFC 2369 / RFC 8058 headers. The managed transport forwards the token and
   * lets the provider attach the header; a raw-SMTP transport would set these
   * verbatim. Either way the sender produces them, so a transport cannot
   * silently ship marketing mail without an unsubscribe path.
   */
  headers: Record<string, string>;
  idempotencyKey: string;
}

export interface MarketingTransport {
  send(
    args: MarketingTransportArgs,
  ): Promise<{ sent: true; messageId: string } | { sent: false; reason: "recipient_suppressed" }>;
}

export interface MarketingFooterLabels {
  why: string;
  unsubscribe: string;
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Named entities, not numeric: mail clients render both, humans read these. */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
}

/**
 * The compliance footer: why this arrived, and the one link that stops it.
 * Both parts are plain text in the `text` alternative, because a link that only
 * exists in HTML is invisible to a text-only client.
 */
export function marketingFooter(args: {
  labels: MarketingFooterLabels;
  unsubscribeUrl: string;
}): { html: string; text: string } {
  const url = args.unsubscribeUrl;
  const html = [
    `<hr style="border:0;border-top:1px solid #e4e4e7;margin:24px 0" />`,
    `<p style="font-size:12px;color:#71717a;margin:0 0 8px">${escapeHtml(args.labels.why)}</p>`,
    `<p style="font-size:12px;margin:0"><a href="${escapeHtml(url)}" style="color:#047857">${escapeHtml(
      args.labels.unsubscribe,
    )}</a></p>`,
  ].join("");
  const text = `${args.labels.why}\n${args.labels.unsubscribe}: ${url}`;
  return { html, text };
}

/**
 * Deliver one marketing email to one user.
 *
 * `consent` must be the user's own consent row (or null). The caller is
 * responsible for having read it with the right authority; this function never
 * reads anything.
 */
export async function deliverMarketingEmail(args: {
  campaignId: string;
  userId: string;
  recipientEmail: string;
  subject: string;
  html: string;
  text: string;
  unsubscribeToken: string;
  /** Absolute https URL for the one-click unsubscribe. Validated before any claim. */
  unsubscribeUrl: string;
  consent: MarketingConsentRow | null | undefined;
  ledger: MarketingLedger;
  transport: MarketingTransport;
}): Promise<MarketingSendResult> {
  // 1. Consent first — a non-consenting user never reaches the ledger.
  if (!isMarketingOptedIn(args.consent)) return { sent: false, reason: "not_opted_in" };

  // Build the headers BEFORE claiming. A non-https URL throws here, so a
  // configuration mistake cannot burn the (campaign, user) slot and leave the
  // retry permanently blocked.
  const headers = marketingMailHeaders(args.unsubscribeUrl);

  // 2. Claim before send.
  const claim = await args.ledger.claim({ campaignId: args.campaignId, userId: args.userId });
  if (claim === "duplicate") return { sent: false, reason: "already_sent" };

  const label = marketingLabel(args.campaignId);
  // Stable per (campaign, user): a provider-side retry of the same logical send
  // dedupes even if this process restarted between the claim and the call.
  const idempotencyKey = `${MARKETING_LABEL_PREFIX}${args.campaignId}:${args.userId}`;

  let result: Awaited<ReturnType<MarketingTransport["send"]>>;
  try {
    result = await args.transport.send({
      to: args.recipientEmail,
      subject: args.subject,
      html: args.html,
      text: args.text,
      purpose: MARKETING_PURPOSE,
      label,
      unsubscribeToken: args.unsubscribeToken,
      headers,
      idempotencyKey,
    });
  } catch {
    // 3. Settle, never swallow. `failed` is retryable by the index predicate.
    await args.ledger.settle({
      campaignId: args.campaignId,
      userId: args.userId,
      status: "failed",
      errorCode: "transport_error",
    });
    return { sent: false, reason: "send_failed" };
  }

  if (!result.sent) {
    await args.ledger.settle({
      campaignId: args.campaignId,
      userId: args.userId,
      status: "suppressed",
      errorCode: "recipient_suppressed",
    });
    return { sent: false, reason: "suppressed" };
  }

  await args.ledger.settle({
    campaignId: args.campaignId,
    userId: args.userId,
    status: "sent",
    providerMessageId: result.messageId,
  });
  return { sent: true, messageId: result.messageId };
}
