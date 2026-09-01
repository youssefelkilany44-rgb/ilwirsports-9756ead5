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
}

async function logSend(row: {
  message_id: string | null;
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

  const messageId =
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const idempotencyKey = args.idempotencyKey ?? messageId;

  try {
    const result = await sendTemplateEmail(args.templateName, recipient, {
      templateData: args.templateData ?? {},
      idempotencyKey,
    });

    if (!result.sent) {
      await logSend({
        message_id: messageId,
        template_name: args.templateName,
        recipient_email: recipient,
        status: "suppressed",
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
