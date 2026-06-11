/**
 * Client-side helper to invoke the transactional email server route.
 * Always passes the user's Supabase JWT so the route can authenticate.
 */
import { supabase } from "@/integrations/supabase/client";
import { currentSession } from "@/lib/current-user";

export interface SendTransactionalEmailParams {
  templateName: string;
  recipientEmail: string;
  idempotencyKey?: string;
  templateData?: Record<string, any>;
}

export async function sendTransactionalEmail(params: SendTransactionalEmailParams) {
  const session = await currentSession();
  const res = await fetch("/lovable/email/transactional/send", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(session?.access_token
        ? { Authorization: `Bearer ${session.access_token}` }
        : {}),
    },
    body: JSON.stringify({
      templateName: params.templateName,
      recipientEmail: params.recipientEmail,
      idempotencyKey: params.idempotencyKey,
      templateData: params.templateData,
    }),
  });
  if (!res.ok) throw new Error(`Email send failed: ${res.status}`);
  return res.json();
}
