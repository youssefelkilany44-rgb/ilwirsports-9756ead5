import { createFileRoute } from "@tanstack/react-router";

/**
 * Public one-tap action endpoint (Lane C — signed-action primitive, hardened
 * at integration per Astra review).
 *
 * Unauthenticated BY DESIGN: FCM notification actions and email links
 * arrive without a session. The `token` query param IS the credential —
 * server-minted, HMAC-signed, expiring, single-action, one-time.
 *
 * GET NEVER MUTATES: mail scanners, link prefetchers and push-bot crawlers
 * routinely follow emailed/pushed URLs. GET only verifies the signature +
 * expiry and renders an HTML confirmation page ("Confirm you're in" /
 * "Release your spot") whose button POSTs the same token back. POST claims
 * the nonce, re-checks live authorization/state, mutates idempotently,
 * audits, then 302s to the session page.
 *
 * Invalid/expired/unverifiable tokens get JSON errors (GET) or a plain
 * error redirect (POST has no trusted routing target either, so it lands
 * on / with ?signed=error — never on the session, where a flag could imply
 * a state change that did not happen). The service-role client never
 * leaves this handler: the URL/body carry ONLY the token.
 */

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, private",
  "Pragma": "no-cache",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

function invalidJson() {
  return Response.json({ ok: false, error: "INVALID" }, { status: 400, headers: NO_STORE_HEADERS });
}

function redirectWithFlag(request: Request, path: string, flag: string): Response {
  const location = new URL(`${path}?signed=${encodeURIComponent(flag)}`, request.url).toString();
  return new Response(null, { status: 302, headers: { ...NO_STORE_HEADERS, Location: location } });
}

function errorFlagRedirect(request: Request, error: string, sessionPath?: string): Response {
  const flag =
    error === "SESSION_CLOSED"
      ? "closed"
      : error === "NOT_PARTICIPANT" || error === "NOT_JOINED"
        ? "not_joined"
      : error === "MODERATED"
          ? "restricted"
          : error === "CONSUMED_FAILED"
            ? "consumed_failed"
          : "error";
  return redirectWithFlag(request, sessionPath ?? "/", flag);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function confirmPage(args: { token: string; action: string; sessionLabel: string }): Response {
  const actionWord = args.action === "rsvp_yes" ? "Confirm you're in" : "Release your spot";
  const actionCopy =
    args.action === "rsvp_yes"
      ? "Tap confirm to lock in your RSVP."
      : "Tap confirm to free your seat — the next waitlister is promoted.";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${actionWord} — ILWIR Sports</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0f0e;color:#f2efe4;font-family:system-ui,-apple-system,sans-serif;padding:24px}main{max-width:420px;width:100%;text-align:center;border:1px solid rgba(212,175,55,.25);border-radius:20px;padding:32px 24px;background:rgba(255,255,255,.03)}h1{font-size:22px;margin:0 0 8px}p{color:#9aa39d;font-size:14px;margin:0 0 24px}button{width:100%;padding:14px;border:0;border-radius:14px;font-size:16px;font-weight:700;background:linear-gradient(135deg,#0e9f6e,#34d399);color:#04110b;cursor:pointer}button:active{transform:scale(.98)}a{color:rgba(212,175,55,.8);font-size:13px;display:inline-block;margin-top:16px}</style></head><body><main><h1>${actionWord}</h1><p>${actionCopy}</p><form method="POST" action="/api/public/signed-action"><input type="hidden" name="token" value="${escapeHtml(args.token)}"><button type="submit">${actionWord}</button></form><a href="${escapeHtml(args.sessionLabel)}">View session details instead</a></main></body></html>`;
  return new Response(html, {
    status: 200,
    headers: {
      ...NO_STORE_HEADERS,
      "content-type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'",
    },
  });
}

async function tokenFromRequest(request: Request, method: string): Promise<string | null> {
  try {
    if (method === "GET") {
      return new URL(request.url).searchParams.get("token");
    }
    const ct = request.headers.get("content-type") ?? "";
    if (ct.includes("application/x-www-form-urlencoded")) {
      const form = await request.formData();
      const v = form.get("token");
      return typeof v === "string" ? v : null;
    }
    const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
    return typeof body?.token === "string" ? body.token : null;
  } catch {
    return null;
  }
}

export const Route = createFileRoute("/api/public/signed-action")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = await tokenFromRequest(request, "GET");
        if (!token) return invalidJson();

        const { verifySignedActionSignature } = await import(
          "@/lib/signed-action.server"
        );
        const pre = await verifySignedActionSignature(token);
        if (!pre.ok) {
          const status = pre.error === "EXPIRED" ? 410 : pre.error === "CONFIG" ? 503 : 400;
          return Response.json({ ok: false, error: pre.error }, { status, headers: NO_STORE_HEADERS });
        }
        // Signature-verified read-only context: render the confirm page.
        // The nonce is NOT claimed here — scanners may GET freely; only the
        // human POST consumes the token.
        const { session_id, allowed_action } = pre.payload;
        return confirmPage({
          token,
          action: allowed_action,
          sessionLabel: `/sessions/${session_id}`,
        });
      },
      POST: async ({ request }) => {
        const token = await tokenFromRequest(request, "POST");
        if (!token) return invalidJson();

        const { verifySignedActionSignature, consumeSignedAction } = await import(
          "@/lib/signed-action.server"
        );
        const pre = await verifySignedActionSignature(token);
        if (!pre.ok) return errorFlagRedirect(request, pre.error);
        // session_id comes from a signature-verified payload, so it is
        // safe routing context (the mutation re-verifies everything).
        const { session_id } = pre.payload;

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const result = await consumeSignedAction(token, { admin: supabaseAdmin as never });

        const sessionPath = `/sessions/${session_id}`;
        if (result.ok) {
          const flag =
            result.action === "rsvp_yes"
              ? result.deduped
                ? "already"
                : "confirmed"
              : result.deduped
                ? "already"
                : "released";
          return redirectWithFlag(request, sessionPath, flag);
        }
        if (result.error === "REPLAY") {
          // Already recorded — idempotent display, not an error page.
          return redirectWithFlag(request, sessionPath, "already");
        }
        return errorFlagRedirect(request, result.error, sessionPath);
      },
    },
  },
});
