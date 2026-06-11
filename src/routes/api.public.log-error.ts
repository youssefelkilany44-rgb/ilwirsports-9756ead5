/**
 * Fallback ingestion endpoint for pre-React module-init crashes. The
 * client-side capture in `src/lib/error-capture.ts` POSTs here when the
 * normal `reportClientError` (which itself imports app code) isn't loadable
 * yet. Mirrors `/api/public/sw-error` — no auth, strict Zod, fire-and-forget.
 */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

export const Route = createFileRoute("/api/public/log-error")({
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
            source: z.string().max(120).optional(),
            message: z.string().min(1).max(2000),
            stack: z.string().max(8000).optional(),
            url: z.string().max(500).optional(),
            userAgent: z.string().max(500).optional(),
            phase: z.string().max(120).optional(),
          })
          .safeParse(body);
        if (!parsed.success) return new Response("Bad request", { status: 400 });

        try {
          const { supabaseAdmin } = await import(
            "@/integrations/supabase/client.server"
          );
          await supabaseAdmin.rpc("report_client_error", {
            _source: parsed.data.source ?? "module-init",
            _message: parsed.data.message.slice(0, 2000),
            _stack: parsed.data.stack ? parsed.data.stack.slice(0, 8000) : null,
            _route: parsed.data.url ?? null,
            _user_agent: parsed.data.userAgent ?? "browser",
            _session_id: null,
            _context: { phase: parsed.data.phase ?? null } as never,
            _dedupe_key: `module-init:${parsed.data.message.slice(0, 120)}`,
          } as never);
        } catch (e) {
          console.warn("[log-error] failed to persist", e);
        }

        return Response.json({ ok: true });
      },
    },
  },
});
