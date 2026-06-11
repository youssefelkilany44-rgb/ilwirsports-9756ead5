/**
 * Tiny ingestion endpoint for service-worker runtime errors.
 *
 * The FCM service worker (`public/firebase-messaging-sw.js`) posts a small
 * JSON payload here when its `error` listener fires, so SW crashes show up
 * in our error stream alongside client/server reports. Follows the same
 * fire-and-forget pattern as `/api/public/push-track` — never throws, no
 * auth required (the SW has no user session), validates strictly with Zod,
 * and persists via `report_client_error` so it lands in the same table.
 */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

export const Route = createFileRoute("/api/public/sw-error")({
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
            message: z.string().min(1).max(2000),
            filename: z.string().max(500).optional(),
            lineno: z.number().int().optional(),
            colno: z.number().int().optional(),
            stack: z.string().max(8000).optional(),
            url: z.string().max(500).optional(),
            userAgent: z.string().max(500).optional(),
            swVersion: z.string().max(64).optional(),
            failedUrl: z.string().max(500).optional(),
            status: z.number().int().optional(),
            responseBody: z.string().max(500).optional(),
            permissionState: z.string().max(32).optional(),
            context: z.string().max(64).optional(),
            kind: z
              .enum([
                "error",
                "unhandledrejection",
                "fetch",
                "notificationclick",
                "backgroundmessage",
              ])
              .optional(),
          })
          .safeParse(body);
        if (!parsed.success) return new Response("Bad request", { status: 400 });

        try {
          const { supabaseAdmin } = await import(
            "@/integrations/supabase/client.server"
          );
          await supabaseAdmin.rpc("report_client_error", {
            _source: "firebase-sw",
            _message: parsed.data.message.slice(0, 2000),
            _stack: parsed.data.stack ? parsed.data.stack.slice(0, 8000) : null,
            _route: parsed.data.url ?? null,
            _user_agent: parsed.data.userAgent ?? "service-worker",
            _session_id: null,
            _context: {
              filename: parsed.data.filename ?? null,
              lineno: parsed.data.lineno ?? null,
              colno: parsed.data.colno ?? null,
              swVersion: parsed.data.swVersion ?? null,
              failedUrl: parsed.data.failedUrl ?? null,
              status: parsed.data.status ?? null,
              responseBody: parsed.data.responseBody ?? null,
              permissionState: parsed.data.permissionState ?? null,
              context: parsed.data.context ?? null,
              kind: parsed.data.kind ?? "error",
            } as never,
            _dedupe_key: `firebase-sw:${parsed.data.kind ?? "error"}:${parsed.data.message.slice(0, 120)}`,
          } as never);
        } catch (e) {
          // Best-effort: never throw from the ingestion endpoint.
          console.warn("[sw-error] failed to persist", e);
        }

        return Response.json({ ok: true });
      },
    },
  },
});
