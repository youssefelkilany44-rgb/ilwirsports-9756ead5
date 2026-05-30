import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Lightweight tracking endpoint pinged by the FCM service worker when a
 * notification is opened or clicked. We just bump the relevant counter on
 * the campaign row — no per-user PII is recorded here.
 */
export const Route = createFileRoute("/api/public/push-track")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return new Response("Bad request", { status: 400 });
        }
        const parsed = z
          .object({
            campaignId: z.string().uuid(),
            type: z.enum(["opened", "clicked"]),
          })
          .safeParse(body);
        if (!parsed.success) return new Response("Bad request", { status: 400 });

        const col = parsed.data.type === "clicked" ? "clicked_count" : "opened_count";
        // Best-effort increment via raw SQL through RPC fallback: use a direct
        // update with raw SQL via the REST API.
        const { data: row } = await supabaseAdmin
          .from("push_campaigns")
          .select(`id,${col}`)
          .eq("id", parsed.data.campaignId)
          .maybeSingle();
        if (!row) return Response.json({ ok: true });
        const current = ((row as unknown as Record<string, number>)[col] as number) ?? 0;
        await supabaseAdmin
          .from("push_campaigns")
          .update({ [col]: current + 1 } as never)
          .eq("id", parsed.data.campaignId);
        return Response.json({ ok: true });
      },
    },
  },
});
