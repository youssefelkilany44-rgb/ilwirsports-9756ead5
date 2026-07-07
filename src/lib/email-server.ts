/**
 * Server-side templated email enqueue.
 *
 * Mirrors `/lovable/email/transactional/send` but skips the user-JWT auth
 * gate so server-internal triggers (webhooks, schedulers) can send
 * transactional emails. Uses the service role (`supabaseAdmin`) and the
 * shared transactional pgmq queue.
 *
 * Fail-silent: any internal error is logged and returns `{ ok: false }`;
 * callers MUST treat email as best-effort (never block business logic on it).
 */
import * as React from "react";
import { render } from "@react-email/components";
import { TEMPLATES } from "@/lib/email-templates/registry";

const SITE_NAME = "ilwirsports";
const SENDER_DOMAIN = "system.ilwirsports.app";
const FROM_DOMAIN = "system.ilwirsports.app";

function generateToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export interface SendServerEmailInput {
  templateName: string;
  recipientEmail: string;
  idempotencyKey: string;
  templateData?: Record<string, any>;
}

export interface SendServerEmailResult {
  ok: boolean;
  reason?: string;
  messageId?: string;
}

export async function sendTemplatedEmailServer(
  input: SendServerEmailInput,
): Promise<SendServerEmailResult> {
  try {
    const tpl = TEMPLATES[input.templateName];
    if (!tpl) return { ok: false, reason: "template_missing" };
    const to = tpl.to || input.recipientEmail;
    if (!to) return { ok: false, reason: "no_recipient" };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Suppression
    const { data: suppressed } = await supabaseAdmin
      .from("suppressed_emails")
      .select("id")
      .eq("email", to.toLowerCase())
      .maybeSingle();
    if (suppressed) return { ok: false, reason: "suppressed" };

    // Unsubscribe token (reuse or create)
    let unsubscribeToken: string | null = null;
    const { data: existingToken } = await supabaseAdmin
      .from("email_unsubscribe_tokens")
      .select("token, used_at")
      .eq("email", to.toLowerCase())
      .maybeSingle();
    if (existingToken && !existingToken.used_at) {
      unsubscribeToken = existingToken.token;
    } else {
      unsubscribeToken = generateToken();
      await supabaseAdmin
        .from("email_unsubscribe_tokens")
        .upsert(
          { token: unsubscribeToken, email: to.toLowerCase() },
          { onConflict: "email", ignoreDuplicates: true },
        );
      const { data: stored } = await supabaseAdmin
        .from("email_unsubscribe_tokens")
        .select("token")
        .eq("email", to.toLowerCase())
        .maybeSingle();
      if (stored?.token) unsubscribeToken = stored.token;
    }

    // Render
    const element = React.createElement(tpl.component, input.templateData ?? {});
    const html = await render(element);
    const text = await render(element, { plainText: true });
    const subject =
      typeof tpl.subject === "function"
        ? tpl.subject(input.templateData ?? {})
        : tpl.subject;

    const messageId = crypto.randomUUID();

    await supabaseAdmin.from("email_send_log").insert({
      message_id: messageId,
      template_name: input.templateName,
      recipient_email: to,
      status: "pending",
    });

    const { error: enqueueError } = await supabaseAdmin.rpc("enqueue_email", {
      queue_name: "transactional_emails",
      payload: {
        message_id: messageId,
        to,
        from: `${SITE_NAME} <noreply@${FROM_DOMAIN}>`,
        sender_domain: SENDER_DOMAIN,
        subject,
        html,
        text,
        purpose: "transactional",
        label: input.templateName,
        idempotency_key: input.idempotencyKey,
        unsubscribe_token: unsubscribeToken,
        queued_at: new Date().toISOString(),
      },
    });

    if (enqueueError) {
      await supabaseAdmin.from("email_send_log").insert({
        message_id: messageId,
        template_name: input.templateName,
        recipient_email: to,
        status: "failed",
        error_message: enqueueError.message ?? "enqueue_failed",
      });
      return { ok: false, reason: "enqueue_failed" };
    }

    return { ok: true, messageId };
  } catch (e) {
    console.warn("[email-server] send failed", (e as Error)?.message);
    return { ok: false, reason: "exception" };
  }
}
