/** R201 / R122: private one-use ticket; V2 charges only after bytes are ready. */
import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { PRIVATE_DOWNLOAD_HEADERS, streamPrivateDigitalAsset } from "@/lib/store/digital-download-proxy.server";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function deny(status: number, reason: string): Response {
  return Response.json({ error: reason }, { status, headers: PRIVATE_DOWNLOAD_HEADERS });
}
type Args = { request: Request; params: { ticketId: string } };
type Grant = { allowed: true; storage_path: string; filename: string; mime: string; bytes: number; version?: number };
function grantFrom(value: unknown, deferred: boolean): Grant | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<Grant>;
  if (v.allowed !== true || typeof v.storage_path !== "string" || typeof v.filename !== "string" ||
      typeof v.mime !== "string" || typeof v.bytes !== "number" ||
      (deferred && (!Number.isSafeInteger(v.version) || Number(v.version) < 1))) return null;
  return {allowed:true,storage_path:v.storage_path,filename:v.filename,mime:v.mime,bytes:v.bytes,
    ...(deferred ? {version:v.version} : {})};
}
function deniedGrant(value: unknown): Response {
  const reason = (value as {reason?:string}|null)?.reason;
  if (reason === "revoked") return deny(410,"revoked");
  if (reason === "limit_reached") return deny(429,"limit_reached");
  return deny(404,"not_found");
}
async function deferredGrant(ticket: string, commitId: string | null, prepared: Grant | null) {
  return supabaseAdmin.rpc("authorize_store_download_ticket_v2" as any, {
    p_ticket: ticket, p_commit_id: commitId, p_prepared: prepared,
  });
}
async function privateResponse(grant: Grant): Promise<Response> {
  return streamPrivateDigitalAsset({
    storagePath: grant.storage_path, filename: grant.filename, mime: grant.mime, bytes: grant.bytes,
  });
}

export const Route = createFileRoute("/api/store/ticket/$ticketId")({
  server: {
    handlers: {
      GET: async ({ request, params }: Args) => {
        const ticket = String(params.ticketId ?? "");
        if (!UUID_RE.test(ticket)) return deny(404,"not_found");
        const purpose = request.headers.get("sec-purpose") ?? request.headers.get("purpose") ?? "";
        if (/prefetch|prerender/i.test(purpose)) return deny(425,"not_ready");
        try {
          const prepared = await deferredGrant(ticket,null,null);
          if (prepared.error) return deny(503,"delivery_unavailable");
          // Only an explicit legacy verdict from the trusted SQL may use R201.
          if ((prepared.data as {reason?:string}|null)?.reason === "legacy_ticket") {
            const {data,error} = await supabaseAdmin.rpc("redeem_store_download_ticket" as any,{p_ticket:ticket});
            if (error) return deny(404,"not_found");
            const grant = grantFrom(data,false);
            return grant ? await privateResponse(grant) : deniedGrant(data);
          }
          const grant = grantFrom(prepared.data,true);
          if (!grant) return deniedGrant(prepared.data);
          // Proxy fully buffers and checks byte length before returning a response.
          const response = await privateResponse(grant);
          if (response.status !== 200) return response;
          if (request.signal.aborted) {
            void response.body?.cancel().catch(()=>undefined);
            return deny(409,"delivery_unavailable");
          }
          const commitId = crypto.randomUUID();
          // Retry ONLY this internal commit nonce on an uncertain RPC envelope.
          for (let attempt=0;attempt<2;attempt++) {
            try {
              const result = await deferredGrant(ticket,commitId,grant);
              if (!result.error) {
                const committed = grantFrom(result.data,true);
                if (committed && JSON.stringify(committed) === JSON.stringify(grant)) return response;
                if ((result.data as {allowed?:boolean}|null)?.allowed === false) {
                  void response.body?.cancel().catch(()=>undefined);
                  return deniedGrant(result.data);
                }
              }
            } catch { /* same-commit recovery only */ }
          }
          void response.body?.cancel().catch(()=>undefined);
          return deny(503,"delivery_unavailable");
        } catch {
          return deny(503,"delivery_unavailable");
        }
      },
    },
  },
});
