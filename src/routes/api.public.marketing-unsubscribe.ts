import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { handleMarketingUnsubscribe, type ConsentStore } from "@/lib/email/marketing-consent";

/**
 * One-click marketing unsubscribe (RFC 8058). Mail clients POST here from the
 * `List-Unsubscribe-Post` header; humans reach it through the footer link (GET).
 * Only POST writes consent OFF (after verifying the signed `t` token). GET shows a
 * confirm button instead, because mail scanners prefetch every GET link and would
 * otherwise unsubscribe people who never clicked. No session needed.
 */
export const Route = createFileRoute("/api/public/marketing-unsubscribe")({
  server: { handlers: { GET: confirmPage, POST: handle } },
});

const consentStore: ConsentStore = {
  async unsubscribe(userId, nowIso) {
    // The consent table is new (migration 20261026130300) and not yet in the generated
    // Supabase types, so the client is loosely typed here until types are regenerated.
    const db = supabaseAdmin as unknown as {
      from: (t: string) => {
        upsert: (
          row: Record<string, unknown>,
          opts: { onConflict: string },
        ) => Promise<{ error: { message: string } | null }>;
      };
    };
    const { error } = await db
      .from("marketing_email_consent")
      .upsert(
        { user_id: userId, opted_in: false, unsubscribed_at: nowIso, updated_at: nowIso },
        { onConflict: "user_id" },
      );
    if (error) {
      // Name the row that failed, by id and reason. Without these, "I unsubscribed
      // and I am still getting email" has no trace to follow. user_id is a uuid,
      // not an address, so no email lands in the log.
      console.error("marketing unsubscribe write failed", { user_id: userId, error: error.message });
      return false;
    }
    return true;
  },
};

export function escapeAttr(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export async function confirmPage({ request }: { request: Request }) {
  const token = new URL(request.url).searchParams.get("t") ?? "";
  const action = `/api/public/marketing-unsubscribe?t=${encodeURIComponent(token)}`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Unsubscribe — ILWIR SPORTS</title></head><body style="margin:0;background:#0b0b0c;color:#f4f4f5;font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;padding:16px"><form method="post" action="${escapeAttr(action)}" style="max-width:360px;text-align:center"><h1 style="font-size:20px">Stop ILWIR SPORTS marketing emails?</h1><p style="color:#d4d4d8">Booking and payment emails still arrive.</p><button type="submit" style="min-height:44px;padding:0 20px;border:0;border-radius:8px;background:#10b981;color:#04130d;font-weight:600;font-size:16px">Unsubscribe</button></form></body></html>`;
  return new Response(html, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

async function handle({ request }: { request: Request }) {
  const token = new URL(request.url).searchParams.get("t");
  const result = await handleMarketingUnsubscribe({
    token,
    secret: process.env.SIGNED_ACTION_SECRET,
    nowMs: Date.now(),
    store: consentStore,
  });
  return new Response(result.body, {
    status: result.status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
