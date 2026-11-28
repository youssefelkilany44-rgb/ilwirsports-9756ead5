/**
 * Spec 015 T022 (FR-C03) — GET /api/store/download/$entitlementId
 *
 * The authorised download endpoint. The caller must be EITHER a signed-in
 * owner (bearer token) OR a guest holding the unguessable `orders.guest_token`
 * that owns the order. The entitlement id alone proves nothing.
 *
 * SECURITY: a client-supplied user id (`?user_id=`, an `x-user-id` header, a
 * body field) is NEVER read. Identity comes only from the bearer token here,
 * or from the guest token that must match the entitlement's own order. Every
 * decision is audited server-side by `authorizeDownload`.
 *
 * Responses: 200 private attachment streamed by the server on success;
 * 401 no identity; 404 missing/not-owner (anti-enumeration)/missing asset;
 * 410 revoked; 429 over limit. No external signed URL is redirected to a browser.
 * The server keeps its service-role identity and object access private.
 */
import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { authorizeDownload } from "@/lib/store/digital-delivery.server";
import { streamPrivateDigitalAsset } from "@/lib/store/digital-download-proxy.server";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, private",
  Pragma: "no-cache",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function deny(status: number, reason: string): Response {
  return Response.json({ error: reason }, { status, headers: NO_STORE_HEADERS });
}

type DownloadHandlerArgs = { request: Request; params: { entitlementId: string } };

// The path literal is cast because `src/routeTree.gen.ts` (auto-generated, owned
// by the router build — not edited here) has not been regenerated for this new
// route yet; the runtime path is unchanged and the cast disappears on regen.
export const Route = createFileRoute("/api/store/download/$entitlementId")({
  server: {
    handlers: {
      GET: async ({ request, params }: DownloadHandlerArgs) => {
        const entitlementId = String(params.entitlementId ?? "");
        if (!UUID_RE.test(entitlementId)) return deny(404, "not_found");

        const url = new URL(request.url);
        // Guest proof. `token` is the repo-wide convention (receipt links);
        // `guest_token` is accepted as an alias. Never a user id.
        const guestToken =
          url.searchParams.get("token") ?? url.searchParams.get("guest_token") ?? null;

        // Identity from the bearer token ONLY. An invalid/absent token leaves
        // the caller anonymous; any `?user_id=` the client sends is ignored.
        let userId: string | null = null;
        const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;
        if (bearer) {
          const { data, error } = await supabaseAdmin.auth.getUser(bearer);
          if (!error && data?.user?.id) userId = data.user.id;
        }

        if (url.searchParams.get("intent") === "read") {
          const { readPrivateLibraryPdf } = await import("@/lib/store/library-read.server");
          return readPrivateLibraryPdf(entitlementId,userId);
        }
        const decision = await authorizeDownload({ entitlementId, userId, guestToken });

        if (decision.allowed) {
          // R201: the guest/bearer route downloads privately on the server.
          // No 302 to a shareable Supabase Storage signed URL.
          return streamPrivateDigitalAsset({
            storagePath: decision.storagePath,
            filename: decision.filename,
            mime: decision.mime,
            bytes: decision.bytes,
          });
        }
        return deny(decision.status, decision.reason);
      },
    },
  },
});
