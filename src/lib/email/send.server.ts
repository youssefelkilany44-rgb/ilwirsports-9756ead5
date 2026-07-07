/**
 * Server-side transactional email dispatcher.
 *
 * Used by server functions, cron hooks, and the central notify pipeline to
 * enqueue ILWIR transactional emails WITHOUT going through the HTTP
 * /lovable/email/transactional/send route (which requires a user JWT).
 *
 * Pipeline:
 *   1. Suppression check (suppressed_emails)
 *   2. Get/create unsubscribe token (one per email)
 *   3. Render template + subject
 *   4. Enqueue to transactional_emails pgmq via enqueue_email RPC
 *
 * Server-only — never import from client code.
 */
import * as React from "react";
import { render } from "@react-email/components";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { TEMPLATES } from "@/lib/email-templates/registry";
import { MAIL_DOMAIN, assertRouting, fromAddressFor, categoryFor } from "@/lib/email/router";
import { isValidProductUrl } from "@/lib/product-urls";

const SITE_NAME = "ILWIR";
// Single-domain policy: ALL email (auth + transactional) is sent from
// mail.ilwirsports.app via Lovable Emails. See src/lib/email/router.ts.
const SENDER_DOMAIN = MAIL_DOMAIN;
const FROM_DOMAIN = MAIL_DOMAIN;

function generateToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function redactEmail(email?: string | null) {
  if (!email) return "***";
  const [l, d] = email.split("@");
  if (!l || !d) return "***";
  return `${l[0]}***@${d}`;
}

export type SendResult =
  | { sent: true; messageId: string }
  | { sent: false; reason: string };

export interface SendServerEmailArgs {
  templateName: string;
  recipientEmail: string;
  templateData?: Record<string, any>;
  idempotencyKey?: string;
}

export async function sendTransactionalEmailServer(
  args: SendServerEmailArgs,
): Promise<SendResult> {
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
    // Structured log — greppable, single-line JSON.
    console.error(
      JSON.stringify({
        evt: "email.block",
        reason: "invalid_product_url",
        template: args.templateName,
        recipient: redactEmail(args.recipientEmail),
        offending_value: offending,
      }),
    );
    // Persist to admin-visible list.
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

  const normalized = recipient.toLowerCase();
  const messageId =
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const idempotencyKey = args.idempotencyKey ?? messageId;

  // 1. Suppression
  const { data: suppressed, error: supErr } = await supabaseAdmin
    .from("suppressed_emails")
    .select("id")
    .eq("email", normalized)
    .maybeSingle();
  if (supErr) {
    console.error("[email] suppression check failed", supErr);
    return { sent: false, reason: "suppression_check_failed" };
  }
  if (suppressed) {
    await supabaseAdmin.from("email_send_log").insert({
      message_id: messageId,
      template_name: args.templateName,
      recipient_email: recipient,
      status: "suppressed",
    });
    return { sent: false, reason: "suppressed" };
  }

  // 2. Token (reuse existing unused)
  let unsubscribeToken: string;
  const { data: existing } = await supabaseAdmin
    .from("email_unsubscribe_tokens")
    .select("token, used_at")
    .eq("email", normalized)
    .maybeSingle();
  if (existing && !existing.used_at) {
    unsubscribeToken = existing.token;
  } else if (!existing) {
    unsubscribeToken = generateToken();
    await supabaseAdmin
      .from("email_unsubscribe_tokens")
      .upsert(
        { token: unsubscribeToken, email: normalized },
        { onConflict: "email", ignoreDuplicates: true },
      );
    const { data: stored } = await supabaseAdmin
      .from("email_unsubscribe_tokens")
      .select("token")
      .eq("email", normalized)
      .maybeSingle();
    if (!stored) return { sent: false, reason: "token_storage_failed" };
    unsubscribeToken = stored.token;
  } else {
    return { sent: false, reason: "token_used_no_suppression" };
  }

  // 3. Render
  const element = React.createElement(template.component as any, args.templateData ?? {});
  const html = await render(element);
  const text = await render(element, { plainText: true });
  const subject =
    typeof template.subject === "function"
      ? template.subject(args.templateData ?? {})
      : template.subject;

  // 4. Enqueue
  await supabaseAdmin.from("email_send_log").insert({
    message_id: messageId,
    template_name: args.templateName,
    recipient_email: recipient,
    status: "pending",
  });

  const { error: enqErr } = await supabaseAdmin.rpc("enqueue_email", {
    queue_name: "transactional_emails",
    payload: {
      message_id: messageId,
      to: recipient,
      from: `${SITE_NAME} <noreply@${FROM_DOMAIN}>`,
      sender_domain: SENDER_DOMAIN,
      subject,
      html,
      text,
      purpose: "transactional",
      label: args.templateName,
      idempotency_key: idempotencyKey,
      unsubscribe_token: unsubscribeToken,
      queued_at: new Date().toISOString(),
    },
  });
  if (enqErr) {
    console.error("[email] enqueue failed", {
      recipient: redactEmail(recipient),
      err: enqErr.message,
    });
    await supabaseAdmin.from("email_send_log").insert({
      message_id: messageId,
      template_name: args.templateName,
      recipient_email: recipient,
      status: "failed",
      error_message: enqErr.message,
    });
    return { sent: false, reason: `enqueue_failed:${enqErr.message}` };
  }
  return { sent: true, messageId };
}
