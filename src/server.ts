import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { reportServerError, toReport } from "./lib/error-reporter.server";
import { recordServerFnFailure } from "./lib/server-fn-debug";
import {
  tanstackVersions,
  getTanstackMinorMismatch,
  getTanstackRuntimePreflight,
} from "./lib/tanstack-version-check";
import { sanitizeSsrHtmlResponse } from "./lib/ssr-error-sanitizer";
import { guardClientOnlyShell } from "./lib/client-only-shell-guard";
import { runWithRequestContext } from "./lib/worker-request-context.server";
import { withProductHtmlCache } from "./lib/product-html-cache.server";
import { brandedShortlinkRedirect } from "./lib/branded-shortlinks.server";
import { duplicateLocaleRedirect } from "./lib/duplicate-locale-redirect";

function decodeServerFnId(route: string): { file?: string; export?: string } | null {
  const m = route.match(/^\/_serverFn\/([A-Za-z0-9_-]+)/);
  if (!m) return null;
  try {
    const b64 = m[1].replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
    const json = (globalThis.atob ?? ((s: string) => Buffer.from(s, "base64").toString("utf8")))(
      b64 + pad,
    );
    return JSON.parse(typeof json === "string" ? json : String(json));
  } catch {
    return null;
  }
}

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m as { default?: ServerEntry }).default ?? (m as unknown as ServerEntry),
    );
  }
  return serverEntryPromise;
}

function brandedErrorResponse(): Response {
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function tanstackPreflightErrorResponse(preflight = getTanstackRuntimePreflight()): Response {
  return new Response(
    JSON.stringify({ error: "TANSTACK_RUNTIME_VERSION_MISMATCH", ...preflight }),
    {
      status: 500,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    },
  );
}

function isCatastrophicSsrErrorBody(body: string, responseStatus: number): boolean {
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return false;
  }

  if (!payload || Array.isArray(payload) || typeof payload !== "object") {
    return false;
  }

  const fields = payload as Record<string, unknown>;
  const expectedKeys = new Set(["message", "status", "unhandled"]);
  if (!Object.keys(fields).every((key) => expectedKeys.has(key))) {
    return false;
  }

  return (
    fields.unhandled === true &&
    fields.message === "HTTPError" &&
    (fields.status === undefined || fields.status === responseStatus)
  );
}

function isServerFnDispatcherCrash(err: unknown): boolean {
  const msg = (err as { message?: string } | undefined)?.message ?? "";
  const stack = (err as { stack?: string } | undefined)?.stack ?? "";
  return (
    msg.includes("Cannot read properties of undefined (reading 'method')") &&
    (stack.includes("server-functions-handler") || stack.includes("handleServerAction"))
  );
}

function serverFnLookupErrorResponse(route: string): Response {
  const decoded = decodeServerFnId(route);
  const mismatch = getTanstackMinorMismatch();
  const body = {
    error: "SERVER_FN_LOOKUP_FAILED",
    fallback: true,
    status: 500,
    message:
      "Server function dispatcher crashed resolving this call. This almost always means @tanstack/* package versions are out of sync. " +
      "Run `node scripts/align-tanstack-versions.mjs` (or `bun install --frozen-lockfile`) and redeploy.",
    route,
    routeKey: decoded ?? undefined,
    tanstackVersions,
    minorMismatch: mismatch,
    hint: "Payload format changes between @tanstack/* minor versions.",
  };
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function serverFnSoftFallbackResponse(
  route: string,
  body: string,
  responseStatus: number,
  error?: unknown,
): Response {
  const decoded = decodeServerFnId(route);
  const endpoint = decoded?.export?.replace(/_createServerFn_handler$/, "") ?? route;
  const message =
    error instanceof Error
      ? error.message
      : getServerFnFailureMessage(body || String(error ?? "Server function failed"));
  const payload = {
    fallback: true,
    error: "SERVER_FN_TRANSIENT_FAILURE",
    status: responseStatus || 500,
    endpoint,
    routeKey: decoded ?? undefined,
    message: "Temporary server issue. Retrying with a safe fallback.",
    debugMessage: message.slice(0, 240),
    at: new Date().toISOString(),
  };
  console.error(
    JSON.stringify({
      evt: "serverfn.soft_fallback",
      endpoint,
      route,
      status: responseStatus || 500,
      message: payload.debugMessage,
      routeKey: decoded,
      at: payload.at,
    }),
  );
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function getServerFnFailureMessage(body: string): string {
  if (body.includes("Seroval Error")) return "Seroval Error (step: 3)";
  if (body.includes("SERVER_FN_LOOKUP_FAILED")) return "SERVER_FN_LOOKUP_FAILED";
  try {
    const parsed = JSON.parse(body) as any;
    return (
      parsed?.error?.message ??
      parsed?.message ??
      `Server function returned 500: ${body.slice(0, 240)}`
    );
  } catch {
    return `Server function returned 500: ${body.slice(0, 240)}`;
  }
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(
  response: Response,
  request: Request,
): Promise<Response> {
  if (response.status < 500) return response;
  const route = (() => {
    try {
      return new URL(request.url).pathname;
    } catch {
      return "/";
    }
  })();
  const contentType = response.headers.get("content-type") ?? "";
  const body = await response
    .clone()
    .text()
    .catch(() => "");

  if (route.startsWith("/_serverFn/")) {
    recordServerFnFailure({
      source: "server-fn.dispatcher-response-500",
      request,
      error: new Error(getServerFnFailureMessage(body)),
      tanstackVersions,
      minorMismatch: getTanstackMinorMismatch(),
    });
    return serverFnSoftFallbackResponse(route, body, response.status);
  }

  if (!contentType.includes("application/json")) return response;

  if (!isCatastrophicSsrErrorBody(body, response.status)) {
    return response;
  }

  const captured = consumeLastCapturedError();
  const err = captured ?? new Error(`h3 swallowed SSR error: ${body}`);
  console.error(err);
  const { message, stack } = toReport(err);
  void reportServerError({
    source: "ssr.h3-swallowed",
    message,
    stack,
    route,
    context: { status: response.status },
  });
  if (route.startsWith("/_serverFn/") && isServerFnDispatcherCrash(err)) {
    return serverFnLookupErrorResponse(route);
  }
  return brandedErrorResponse();
}


/**
 * HTML is built per deploy: its asset names change with every build and it
 * carries no validator (no etag, no last-modified). With no directive at all a
 * browser is free to reuse its copy heuristically, which is how a member can be
 * shown a page from the previous build after a deploy. Every text/html response
 * the Worker returns gets `no-store`, including error pages and 404s.
 *
 * The product-page Worker cache is the one HTML cache we want, and it owns its
 * own header: it is stored with `public, max-age=0, s-maxage=...` and tagged
 * `x-ilwir-html-cache`, so a response carrying that tag is passed through
 * untouched and keeps winning for cookie-less requests.
 */
function noStoreHtml(response: Response): Response {
  if (response.headers.has("x-ilwir-html-cache")) return response;
  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (!contentType.startsWith("text/html")) return response;
  const headers = new Headers(response.headers);
  headers.set("cache-control", "no-store");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    // Branded short links (e.g. /25-duas): instant 302 before any SSR work.
    const shortlink = brandedShortlinkRedirect(request);
    if (shortlink) return shortlink;
    // Duplicate leading locale prefixes (/en-my/en-my, /ms-my/ms-my/store):
    // collapse to a single-locale 301 before any SSR work.
    const localeRedirect = duplicateLocaleRedirect(request);
    if (localeRedirect) return localeRedirect;
    // C-RECEIPT — bind this request's own `ctx.waitUntil` for the whole
    // invocation (including the retry and error paths below), so a caught
    // best-effort task such as the free-claim receipt can continue after the
    // response. A runtime without `ctx.waitUntil` keeps working unchanged.
    const runtimeContext = ctx as { waitUntil?: (promise: Promise<unknown>) => void } | null | undefined;
    const waitUntil = typeof runtimeContext?.waitUntil === "function"
      ? runtimeContext.waitUntil.bind(runtimeContext)
      : undefined;
    return runWithRequestContext(waitUntil, async () =>
      noStoreHtml(await withProductHtmlCache(request, runtimeContext, () => handleRequest(request, env, ctx))),
    );
  },
};

async function handleRequest(request: Request, env: unknown, ctx: unknown): Promise<Response> {
  const preflight = getTanstackRuntimePreflight();
  if (!preflight.ok) {
    console.error("[startup-preflight] TanStack runtime version mismatch", preflight);
    return tanstackPreflightErrorResponse(preflight);
  }
  try {
    const handler = await getServerEntry();
    const firstResponse = await handler.fetch(request.clone(), env, ctx);
    // Phase D v4 A-02: client-only shells (/admin/*) can be cut off by a
    // React streaming bug → black page. Verify and re-render if truncated.
    const pathname = (() => {
      try {
        return new URL(request.url).pathname;
      } catch {
        return "/";
      }
    })();
    // Dead sport-city URLs (/padel-tokyo, /en-my/futsal-osaka): an answered 404 becomes 410 Gone or a
    // 301 to a live hub. Only 404s are touched, so no URL that returns 200 can change.
    if (firstResponse.status === 404 && (request.method === "GET" || request.method === "HEAD")) {
      try {
        const { resolveDeadSportCity } = await import("./lib/dead-url-policy");
        const origin = new URL(request.url).origin;
        const decided = await resolveDeadSportCity(pathname, async (path) => {
          const probe = await handler.fetch(new Request(`${origin}${path}`, { method: "GET" }), env, ctx);
          void probe.body?.cancel();
          return probe.status;
        });
        if (decided) return decided;
      } catch (error) {
        console.error("[dead-url-policy] fell back to the original 404", error);
      }
    }
    const response =
      request.method === "GET"
        ? await guardClientOnlyShell(pathname, async () => handler.fetch(request.clone(), env, ctx), firstResponse)
        : firstResponse;
    const normalized = await normalizeCatastrophicSsrResponse(response, request);
    return await sanitizeSsrHtmlResponse(normalized);
  } catch (error) {
    console.error(error);
    const { message, stack } = toReport(error);
    const route = (() => {
      try {
        return new URL(request.url).pathname;
      } catch {
        return null;
      }
    })();
    void reportServerError({
      source: "ssr.wrapper-throw",
      message,
      stack,
      route,
    });
    if (route && route.startsWith("/_serverFn/") && isServerFnDispatcherCrash(error)) {
      recordServerFnFailure({
        source: "server-fn.dispatcher-throw",
        request,
        error,
        tanstackVersions,
        minorMismatch: getTanstackMinorMismatch(),
      });
      return serverFnLookupErrorResponse(route);
    }
    if (route && route.startsWith("/_serverFn/")) {
      recordServerFnFailure({
        source: "server-fn.wrapper-throw",
        request,
        error,
        tanstackVersions,
        minorMismatch: getTanstackMinorMismatch(),
      });
      return serverFnSoftFallbackResponse(route, "", 500, error);
    }
    return brandedErrorResponse();
  }
}
