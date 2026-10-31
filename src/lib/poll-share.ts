/**
 * Spec 028 T069: Share a session poll directly to WhatsApp with the standard ILWIR template.
 */
import { openWhatsAppShare, type OpenExternalResult } from "@/lib/external-open";

export type SharePollInput = {
  slug: string;
  pollId: string;
  sessionTitle: string;
  question: string;
};

export function buildPollShareText({
  slug,
  pollId,
  sessionTitle,
  question,
}: SharePollInput): string {
  return [
    "📊 *ILWIR SQUAD POLL*",
    `⚽ *${sessionTitle}*`,
    `❓ *${question}*`,
    "👉 *Vote live in 1 tap:*",
    `https://ilwirsports.app/sessions/${slug}?tab=polls#poll-${pollId}`,
    "_No ego. Just ILWIR._",
  ].join("\n");
}

export function sharePollToWhatsApp(input: SharePollInput): OpenExternalResult {
  const text = buildPollShareText(input);
  return openWhatsAppShare(text, {
    context: "session_poll_share",
  });
}
