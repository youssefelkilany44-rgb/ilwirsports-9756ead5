/**
 * Spec036 R201: GET /api/store/ticket/$ticketId
 * A 60-second, one-use bearer ticket minted only after a server-side download
 * authorization. SQL atomically redeems it and re-checks CURRENT entitlement
 * and asset status at request time. No signed storage URLs leave this server.
 */
import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  PRIVATE_DOWNLOAD_HEADERS,
  streamPrivateDigitalAsset,
} from "@/lib/store/digital-download-proxy.server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function deny(status: number, reason: string): Response {
  return Response.json({ error: reason }, {
    status, headers: PRIVATE_DOWNLOAD_HEADERS,
  });
}
type Args = { request: Request; params: { ticketId: string } };

export const Route = createFileRoute("/api/store/ticket/$ticketId" as never)({
  server: {
    handlers: {
      GET: async ({ request, params }: Args) => {
        const ticket = String(params.ticketId ?? "");
        if (!UUID_RE.test(ticket)) return deny(404, "not_found");

        // Browser/link prefetch must never consume a one-use download ticket.
        const purpose = request.headers.get("sec-purpose") ??
          request.headers.get("purpose") ?? "";
        if (/prefetch|prerender/i.test(purpose)) return deny(425, "not_ready");

        // Only the service client can redeem. This SQL function performs an
        // atomic used-once update and checks entitlement revocation and the
        // unchanged CURRENT product asset in the same transaction.
        const { data, error } = await supabaseAdmin.rpc(
          "redeem_store_download_ticket" as any,
          { p_ticket: ticket },
        );
        const grant = data as {
          allowed?: boolean;
          reason?: string;
          storage_path?: string;
          filename?: string;
          mime?: string;
          bytes?: number;
        } | null;
        if (error || grant?.allowed !== true) {
          return deny(grant?.reason === "revoked" ? 410 : 404,
            grant?.reason === "revoked" ? "revoked" : "not_found");
        }
        if (
          typeof grant.storage_path !== "string" ||
          typeof grant.filename !== "string" ||
          typeof grant.mime !== "string" ||
          typeof grant.bytes !== "number"
        ) {
          return deny(404, "asset_unavailable");
        }
        return streamPrivateDigitalAsset({
          storagePath: grant.storage_path,
          filename: grant.filename,
          mime: grant.mime,
          bytes: grant.bytes,
        });
      },
    },
  },
});
