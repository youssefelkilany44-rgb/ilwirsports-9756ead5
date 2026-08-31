/**
 * Server-side templated email send.
 *
 * Sends through Lovable's managed email API for server-internal triggers
 * (webhooks, schedulers) that cannot use a user JWT.
 *
 * Fail-silent: any internal error is logged and returns `{ ok: false }`;
 * callers MUST treat email as best-effort (never block business logic on it).
 */
import { TEMPLATES } from "@/lib/email-templates/registry";
import { sendTemplateEmail } from "@/lib/email-templates/send-email";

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
  const tpl = TEMPLATES[input.templateName];
  if (!tpl) return { ok: false, reason: "template_missing" };
  const to = tpl.to || input.recipientEmail;
  if (!to) return { ok: false, reason: "no_recipient" };

  const messageId = crypto.randomUUID();

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const log = async (status: "sent" | "suppressed" | "failed", errorMessage?: string) => {
    const { error } = await supabaseAdmin.from("email_send_log").insert({
      message_id: messageId,
      template_name: input.templateName,
      recipient_email: to,
      status,
      ...(errorMessage ? { error_message: errorMessage.slice(0, 1000) } : {}),
    });
    if (error) {
      console.error("[email-server] failed to write email_send_log", {
        status,
        code: error.code,
        message: error.message,
      });
    }
  };

  try {
    const result = await sendTemplateEmail(input.templateName, to, {
      templateData: input.templateData ?? {},
      idempotencyKey: input.idempotencyKey,
    });

    if (!result.sent) {
      await log("suppressed");
      return { ok: false, reason: "suppressed" };
    }

    await log("sent");
    return { ok: true, messageId };
  } catch (e) {
    const message = (e as Error)?.message ?? "send_failed";
    console.warn("[email-server] send failed", message);
    try {
      await log("failed", message);
    } catch {
      /* best-effort */
    }
    return { ok: false, reason: "exception" };
  }
}
