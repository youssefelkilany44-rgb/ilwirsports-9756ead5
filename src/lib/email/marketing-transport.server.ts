import { EmailAPIError, sendLovableEmail } from "@lovable.dev/email-js";
import { FROM_DOMAIN, SENDER_DOMAIN, SITE_NAME } from "@/lib/email-templates/send-email";
import type { MarketingTransport } from "@/lib/email/marketing-send";
export const marketingTransport: MarketingTransport = {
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
      if (!res.message_id) throw new Error("provider_receipt_missing");
      return { sent: true, messageId: res.message_id };
    } catch (error) {
      if (error instanceof EmailAPIError && error.code === "recipient_suppressed") {
        return { sent: false, reason: "recipient_suppressed" };
      }
      throw error;
    }
  },
};
