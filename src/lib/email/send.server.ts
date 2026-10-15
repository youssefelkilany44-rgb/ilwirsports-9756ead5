/**
 * Server-side transactional email dispatcher.
 *
 * Sends ILWIR transactional emails synchronously through Lovable's managed
 * email API (see `@/lib/email-templates/send-email`). Delivery, retries,
 * rate limits, suppression, and unsubscribe are handled by Lovable.
 *
 * This wrapper keeps ILWIR-specific behavior:
 *   1. Routing guard (auth-category templates must not go out here)
 *   2. Product URL guard (+ email_send_blocks audit row)
 *   3. email_send_log audit rows (sent / suppressed / failed)
 *
 * Server-only — never import from client code.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendTemplateEmail } from "@/lib/email-templates/send-email";
import { TEMPLATES } from "@/lib/email-templates/registry";
import { assertRouting, fromAddressFor, categoryFor } from "@/lib/email/router";
import { isValidProductUrl } from "@/lib/product-urls";

function redactEmail(email?: string | null) {
  if (!email) return "***";
  const [l, d] = email.split("@");
  if (!l || !d) return "***";
  return `${l[0]}***@${d}`;
}

export type SendResult = { sent: true; messageId: string } | { sent: false; reason: string };

export interface SendServerEmailArgs {
  templateName: string;
  recipientEmail: string;
  templateData?: Record<string, any>;
  idempotencyKey?: string;
  /**
   * QA mode — the send is a test and MUST reach a test inbox only.
   * When true, the recipient domain must be on the allowlist or the send
   * is refused (fail-closed) and an email_send_blocks audit row is written.
   */
  qaOnly?: boolean;
}

/**
 * T034 QA guard — QA/test sends must never reach real inboxes.
 * Domains come from `ILWIR_QA_EMAIL_DOMAINS` (comma-separated, lowercased).
 * Fail-closed: an empty/missing list means NO domain is allowed.
 */
export function qaRecipientAllowed(recipientEmail: string | null | undefined): {
  allowed: boolean;
  domain: string | null;
} {
  const raw = (recipientEmail ?? "").trim().toLowerCase();
  const at = raw.lastIndexOf("@");
  const domain = at > 0 ? raw.slice(at + 1) : null;
  const configured = (process.env.ILWIR_QA_EMAIL_DOMAINS ?? "")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  if (!domain || configured.length === 0) return { allowed: false, domain };
  return { allowed: configured.includes(domain), domain };
}

/**
 * C-MAIL — allow-listed suppression reasons for the operator log.
 *
 * `sendTemplateEmail` returns a closed set of reasons. Only a value in this map
 * is persisted verbatim; anything else becomes a fixed code, so a provider
 * message (which may embed an address or message content) can never reach
 * `email_send_log.error_message`. The code names the suppression itself — it
 * does NOT claim a bounce versus an unsubscribe, because the generic
 * `recipient_suppressed` result does not carry that distinction.
 */
const SUPPRESSION_REASONS: Record<string, string> = {
  recipient_suppressed: "recipient_suppressed",
};

function suppressionReason(result: { reason?: string }): string {
  const reason = typeof result?.reason === "string" ? result.reason : "";
  return SUPPRESSION_REASONS[reason] ?? "recipient_suppressed_unspecified";
}

async function logSend(row: {  message_id: string | null;
  template_name: string;
  recipient_email: string;
  status: "sent" | "suppressed" | "failed";
  error_message?: string;
}) {
  const { error } = await supabaseAdmin.from("email_send_log").insert(row);
  if (error) {
    console.error("[email] failed to write email_send_log", {
      status: row.status,
      code: error.code,
      message: error.message,
    });
  }
}

export async function sendTransactionalEmailServer(args: SendServerEmailArgs): Promise<SendResult> {
  const template = TEMPLATES[args.templateName];
  if (!template) {
    return { sent: false, reason: `unknown_template:${args.templateName}` };
  }
  // Routing guard — refuse to send any auth-category template through the
  // transactional dispatcher. Throws EmailRoutingError if violated.
  assertRouting({
    templateName: args.templateName,
    fromAddress: fromAddressFor(categoryFor(args.templateName)),
    provider: "lovable",
  });

  // Guard: any templateData.productUrl must point at /product/{slug} on
  // the canonical origin. Prevents regressions to /store/{slug}.
  const providedProductUrl = args.templateData?.productUrl;
  if (providedProductUrl != null && !isValidProductUrl(providedProductUrl)) {
    const offending =
      typeof providedProductUrl === "string"
        ? providedProductUrl
        : JSON.stringify(providedProductUrl);
    console.error(
      JSON.stringify({
        evt: "email.block",
        reason: "invalid_product_url",
        template: args.templateName,
        recipient: redactEmail(args.recipientEmail),
        offending_value: offending,
      }),
    );
    try {
      await supabaseAdmin.from("email_send_blocks").insert({
        template_name: args.templateName,
        recipient_email: args.recipientEmail ?? null,
        reason: "invalid_product_url",
        offending_value: offending.slice(0, 1000),
        context: {
          idempotency_key: args.idempotencyKey ?? null,
          template_data_keys: Object.keys(args.templateData ?? {}),
        },
      });
    } catch (e) {
      console.error("[email] failed to persist email_send_blocks row", e);
    }
    return { sent: false, reason: "invalid_product_url" };
  }

  const recipient = (template.to || args.recipientEmail)?.trim();
  if (!recipient) return { sent: false, reason: "missing_recipient" };

  // T034 QA guard — second line of defence for every transactional send.
  if (args.qaOnly) {
    const { allowed, domain } = qaRecipientAllowed(recipient);
    if (!allowed) {
      const offending = `qa recipient outside allowlist: ${redactEmail(recipient)}${
        domain ? "" : " (no parseable domain)"
      }`;
      console.error(
        JSON.stringify({
          evt: "email.block",
          reason: "qa_inbox_guard",
          template: args.templateName,
          recipient: redactEmail(recipient),
        }),
      );
      try {
        await supabaseAdmin.from("email_send_blocks").insert({
          template_name: args.templateName,
          recipient_email: recipient,
          reason: "qa_inbox_guard",
          offending_value: offending.slice(0, 1000),
          context: {
            idempotency_key: args.idempotencyKey ?? null,
            qa_only: true,
            recipient_domain: domain,
          },
        });
      } catch (e) {
        console.error("[email] failed to persist email_send_blocks row", e);
      }
      return { sent: false, reason: "qa_inbox_guard" };
    }
  }

  const messageId =
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const idempotencyKey = args.idempotencyKey ?? messageId;

  try {
    let result: Awaited<ReturnType<typeof sendTemplateEmail>>;
    try {
      result = await sendTemplateEmail(args.templateName, recipient, {
        templateData: args.templateData ?? {},
        idempotencyKey,
      });
    } catch (first) {
      // The provider answers 409 `run_failed` ("This email send already
      // failed. Send again with a new id") when a stable idempotency key is
      // reused after an earlier FAILED run. A failed run delivered nothing,
      // so one retry under a derived key cannot double-send. Any other
      // error is re-thrown unchanged.
      if (!isRunFailedConflict(first)) throw first;
      result = await sendTemplateEmail(args.templateName, recipient, {
        templateData: args.templateData ?? {},
        idempotencyKey: `${idempotencyKey}:r${Date.now().toString(36)}`,
      });
    }

    if (!result.sent) {
      await logSend({
        message_id: messageId,
        template_name: args.templateName,
        recipient_email: recipient,
        status: "suppressed",
        // C-MAIL — the provider already told us WHY. Discarding it made a
        // suppressed recipient indistinguishable from any other non-send in
        // the operator log. Only an allow-listed bounded code is persisted:
        // never raw provider text, an address, a body or a token.
        error_message: suppressionReason(result),
      });
      return { sent: false, reason: "suppressed" };
    }

    await logSend({
      message_id: messageId,
      template_name: args.templateName,
      recipient_email: recipient,
      status: "sent",
    });
    return { sent: true, messageId };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("[email] send failed", {
      recipient: redactEmail(recipient),
      template: args.templateName,
      err: message,
    });
    await logSend({
      message_id: messageId,
      template_name: args.templateName,
      recipient_email: recipient,
      status: "failed",
      error_message: message.slice(0, 1000),
    });
    return { sent: false, reason: `send_failed:${message}` };
  }
}

/** Provider 409 "run_failed": the idempotency key belongs to a failed run. */
export function isRunFailedConflict(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  return /\b409\b/.test(msg) && /run_failed|already failed/i.test(msg);
}
