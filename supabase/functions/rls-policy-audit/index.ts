// Returns the list of public tables with RLS enabled and their policy counts.
// Auth: caller must present `x-audit-token` matching the `RLS_AUDIT_TOKEN`
// edge-function secret. Comparison is constant-time over SHA-256 digests so
// the response is identical for "wrong token" vs "right token, no data".
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-audit-token, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

async function sha256(s: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
}
function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });

  const expected = Deno.env.get("RLS_AUDIT_TOKEN");
  if (!expected) {
    return new Response(JSON.stringify({ error: "RLS_AUDIT_TOKEN not configured" }), {
      status: 500,
      headers: { ...CORS, "content-type": "application/json" },
    });
  }
  const provided = req.headers.get("x-audit-token") ?? "";
  const [a, b] = await Promise.all([sha256(provided), sha256(expected)]);
  if (!timingSafeEqual(a, b)) {
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401,
      headers: { ...CORS, "content-type": "application/json" },
    });
  }

  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const sb = createClient(url, serviceKey, { auth: { persistSession: false } });

  const { data, error } = await sb.rpc("audit_zero_policy_tables");
  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...CORS, "content-type": "application/json" },
    });
  }

  const rows = (data ?? []) as Array<{
    relname: string;
    policy_count: number;
    rls_enabled: boolean;
  }>;
  return new Response(
    JSON.stringify({ generatedAt: new Date().toISOString(), totalRlsTables: rows.length, rows }),
    { status: 200, headers: { ...CORS, "content-type": "application/json" } },
  );
});
