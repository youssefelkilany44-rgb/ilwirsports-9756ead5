import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { requireCronAuth } from "@/lib/cron-auth.server";
import { processPendingSessionArticles } from "@/lib/session-article/automation.server";

export const Route = createFileRoute("/api/public/hooks/session-articles")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const gate = await requireCronAuth(request);
        if (gate) return gate;
        try {
          const result = await processPendingSessionArticles(supabaseAdmin as any);
          return Response.json({ ok: true, ...result });
        } catch (error) {
          console.warn("[session-articles] processing failed", {
            code: (error as any)?.code ?? "unknown",
          });
          return Response.json({ ok: false, error: "Session articles could not be processed." }, { status: 500 });
        }
      },
    },
  },
});
