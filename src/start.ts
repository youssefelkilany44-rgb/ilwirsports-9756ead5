// P0 (audit 9.1): arm globalThis error + unhandledrejection listeners FIRST,
// before any other import. This guarantees pre-React module-init crashes (and
// server-side bootstrap failures) reach `reportClientError`/the captured-error
// buffer instead of being swallowed by the Worker host.
import "./lib/error-capture";
import { createStart, createMiddleware } from "@tanstack/react-start";

import "./lib/tanstack-version-check";
import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuthHeader } from "./integrations/supabase/server-fn-headers";
import { normalizeMcpToolErrorResponse } from "./lib/mcp/_protocol-errors";

const errorMiddleware = createMiddleware().server(async ({ next, request }) => {
  // Email/cron/webhook routes self-authenticate and must bypass the error
  // wrapper, login redirects, locale rewrites, and CSRF guards.
  if (request) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/lovable/")) {
      return next();
    }
  }
  try {
    const response = await next();
    // D9 (2026-10-20): src/routes/mcp.ts is plugin-generated, so the
    // schema-invalid tool-call rewrite lives here at the request layer.
    if (request && response instanceof Response) {
      const url = new URL(request.url);
      if (url.pathname === "/mcp") {
        return normalizeMcpToolErrorResponse(request, response);
      }
    }
    return response;
  } catch (error) {
    // Structured logging for `requireSupabaseAuth` failures and any other
    // thrown Response. Surfaces the exact status / headers / body that the
    // client only sees as the opaque "[object Response]" error message.
    if (typeof Response !== "undefined" && error instanceof Response) {
      try {
        const cloned = error.clone();
        const body = await cloned.text().catch(() => "<unreadable>");
        const headers: Record<string, string> = {};
        error.headers.forEach((v, k) => {
          headers[k] = v;
        });
        console.error(
          "[server-fn] thrown Response",
          JSON.stringify({
            status: error.status,
            statusText: error.statusText,
            headers,
            body: body.slice(0, 500),
          }),
        );
      } catch (logErr) {
        console.error("[server-fn] thrown Response (log failed)", error.status, logErr);
      }
      throw error;
    }
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

export const startInstance = createStart(() => ({
  requestMiddleware: [errorMiddleware],
  functionMiddleware: [attachSupabaseAuthHeader],
}));
