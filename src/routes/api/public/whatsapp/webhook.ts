/**
 * 026 T054 — the WhatsApp webhook route.
 *
 * The handlers live in `src/lib/whatsapp/webhook.server.ts` so they can be
 * executed directly by the test; this file only maps HTTP verbs onto them.
 */
import { createFileRoute } from "@tanstack/react-router";
import { handleWhatsAppEvent, handleWhatsAppVerification } from "@/lib/whatsapp/webhook.server";

export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  server: {
    handlers: {
      GET: ({ request }) => handleWhatsAppVerification(request),
      POST: ({ request }) => handleWhatsAppEvent(request),
    },
  },
});
