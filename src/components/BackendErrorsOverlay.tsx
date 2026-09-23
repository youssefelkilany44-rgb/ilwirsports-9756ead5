import { useEffect, useState } from "react";
import { isDatabaseAccessFailure, parseBackendFailure } from "@/lib/backend-diagnostics";
import { reportClientError } from "@/lib/error-reporter";

/**
 * Dev-only "live preview verification" overlay.
 *
 * Intercepts `window.fetch` and surfaces any backend call that returns a
 * 4xx/5xx status code, with a user-readable message, the HTTP status, and
 * the route path the call originated on. Helps diagnose per-tab breakage
 * (RLS, 403, 401, 5xx) without needing devtools open.
 *
 * Activation: `import.meta.env.DEV` ONLY. Client-controlled signals
 * (localStorage flags, `?debug=` query strings) MUST NOT enable this panel:
 * it renders table names, policy/grant rules, PostgREST codes and hints, and
 * any visitor who could flip it on in production would read backend
 * internals. Operator signal is preserved server-side — database-access
 * failures are still reported via `reportClientError` telemetry.
 */

type Failure = {
  id: number;
  status: number;
  method: string;
  url: string;
  path: string;
  tab: string;
  message: string;
  table: string | null;
  rule: string | null;
  code: string | null;
  hint: string | null;
  rawMessage: string;
  ts: number;
};

const MAX = 12;
let counter = 0;

function shortUrl(u: string) {
  try {
    const url = new URL(u, typeof location !== "undefined" ? location.href : undefined);
    return url.pathname + (url.search ? "?…" : "");
  } catch {
    return u.slice(0, 80);
  }
}

function tabFromPath(p: string) {
  const seg = p.split("/").filter(Boolean)[0];
  return seg ? `/${seg}` : "/";
}

/**
 * Pure activation predicate — DEV builds only. Exported for the production
 * negative test: no combination of query strings, localStorage values, or
 * caller-supplied flags may enable backend-internals rendering outside DEV.
 */
export function shouldEnableDiagnostics(env: { isDev: boolean }): boolean {
  return env.isDev === true;
}

function isEnabled() {
  if (typeof window === "undefined") return false;
  return shouldEnableDiagnostics({ isDev: !!import.meta.env?.DEV });
}

export function BackendErrorsOverlay() {
  const [items, setItems] = useState<Failure[]>([]);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    if (!isEnabled() || typeof window === "undefined") return;
    const orig = window.fetch;
    if ((orig as any).__ilwirWrapped) return;

    const wrapped: typeof fetch = async (input, init) => {
      const method =
        (init?.method ??
          (typeof input !== "string" && "method" in (input as any)
            ? (input as Request).method
            : "GET")) ||
        "GET";
      const url = typeof input === "string" ? input : ((input as Request).url ?? String(input));
      let res: Response;
      try {
        res = await orig(input as any, init);
      } catch (err) {
        // Silently ignore expected/benign failures:
        // - AbortError from component unmounts / StrictMode double-effects
        // - Third-party APIs (overpass, open-meteo, aladhan) — handled by callers
        const name = err instanceof Error ? err.name : "";
        const msg = err instanceof Error ? err.message : "";
        const isAbort = name === "AbortError" || /aborted/i.test(msg);
        let isThirdParty = false;
        try {
          const u = new URL(url, typeof location !== "undefined" ? location.href : undefined);
          isThirdParty = typeof location !== "undefined" && u.origin !== location.origin;
        } catch {
          // ignore
        }
        if (!isAbort && !isThirdParty) {
          push({
            status: 0,
            method,
            url,
            message: err instanceof Error ? err.message : "Network error",
          });
        }
        throw err;
      }
      if (!res.ok && res.status >= 400) {
        let responsePath = "";
        try {
          responsePath = new URL(url, location.href).pathname;
        } catch {
          responsePath = url;
        }
        const isTelemetryFailure = responsePath === "/api/public/log-error";
        const isExpectedAuthProbe =
          res.status === 401 &&
          (location.pathname === "/admin/login" ||
            location.pathname === "/admin/forgot-password" ||
            location.pathname === "/admin/reset-password");
        if (isTelemetryFailure || isExpectedAuthProbe) return res;
        const bodyText = await res
          .clone()
          .text()
          .catch(() => "");
        const diagnostic = parseBackendFailure({ status: res.status, method, url, bodyText });
        push({
          status: res.status,
          method,
          url,
          message: diagnostic.userMessage,
          table: diagnostic.table,
          rule: diagnostic.rule,
          code: diagnostic.code,
          hint: diagnostic.hint,
          rawMessage: diagnostic.rawMessage,
        });
        if (isDatabaseAccessFailure(diagnostic)) {
          void reportClientError({
            source: "backend-fetch-diagnostics",
            message: diagnostic.userMessage,
            route: location.pathname,
            context: {
              kind: diagnostic.kind,
              status: diagnostic.status,
              method: diagnostic.method,
              url: diagnostic.url,
              table: diagnostic.table,
              rule: diagnostic.rule,
              code: diagnostic.code,
              hint: diagnostic.hint,
              rawMessage: diagnostic.rawMessage,
            },
          });
        }
      }
      return res;
    };
    (wrapped as any).__ilwirWrapped = true;
    window.fetch = wrapped;

    // Also surface console.error so any uncaught runtime error in the app
    // shows in the same preview overlay (not just backend 4xx/5xx).
    const origConsoleError = console.error;
    if (!(origConsoleError as any).__ilwirWrapped) {
      const wrappedConsole = (...args: unknown[]) => {
        try {
          const msg = args
            .map((a) => (a instanceof Error ? a.message : typeof a === "string" ? a : ""))
            .filter(Boolean)
            .join(" ")
            .slice(0, 220);
          // Skip React DevTools / hydration noise that isn't user-actionable.
          if (msg && !msg.includes("Download the React DevTools")) {
            push({
              status: 0,
              method: "CONSOLE",
              url: "console.error",
              message: msg || "console.error",
            });
          }
        } catch {
          // ignore
        }
        return origConsoleError.apply(console, args as []);
      };
      (wrappedConsole as any).__ilwirWrapped = true;
      console.error = wrappedConsole as typeof console.error;
    }

    // Catch unhandled promise rejections — almost always a missed await.
    const onRejection = (e: PromiseRejectionEvent) => {
      const reason = (e.reason as any)?.message ?? String(e.reason ?? "Unhandled rejection");
      push({
        status: 0,
        method: "PROMISE",
        url: "unhandledrejection",
        message: String(reason).slice(0, 220),
      });
    };
    window.addEventListener("unhandledrejection", onRejection);

    function push(
      f: Omit<
        Failure,
        "id" | "ts" | "path" | "tab" | "table" | "rule" | "code" | "hint" | "rawMessage"
      > &
        Partial<Pick<Failure, "table" | "rule" | "code" | "hint" | "rawMessage">>,
    ) {
      const path = location.pathname;
      const entry: Failure = {
        table: null,
        rule: null,
        code: null,
        hint: null,
        rawMessage: f.message,
        ...f,
        id: ++counter,
        ts: Date.now(),
        path,
        tab: tabFromPath(path),
      };
      setItems((prev) => [entry, ...prev].slice(0, MAX));
    }

    return () => {
      window.removeEventListener("unhandledrejection", onRejection);
      // Don't restore fetch/console — leaving wrapped is harmless and avoids re-wrap races.
    };
  }, []);

  if (!isEnabled() || items.length === 0) return null;

  // Group by tab so it's obvious which screen is breaking.
  const grouped = items.reduce<Record<string, Failure[]>>((acc, it) => {
    (acc[it.tab] ??= []).push(it);
    return acc;
  }, {});

  const retryHint = (status: number) => {
    if (status === 0) return "Network — check connection, then retry.";
    if (status === 401 || status === 403) return "Auth/RLS — sign in again.";
    if (status === 408 || status === 429) return "Throttled — wait a moment and retry.";
    if (status >= 500) return "Server hiccup — safe to retry.";
    return null;
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-auto fixed bottom-24 right-3 z-[9999] max-w-[380px] rounded-lg border border-red-500/40 bg-black/85 text-[11px] text-pearl shadow-xl backdrop-blur-md"
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 font-semibold uppercase tracking-wider text-red-300"
      >
        <span>Backend errors · {items.length}</span>
        <span className="flex gap-2">
          <span
            onClick={(e) => {
              e.stopPropagation();
              setItems([]);
            }}
            className="text-mist hover:text-pearl"
          >
            clear
          </span>
          <span>{open ? "−" : "+"}</span>
        </span>
      </button>
      {open && (
        <div className="max-h-[45vh] overflow-auto border-t border-white/10">
          {Object.entries(grouped).map(([tab, list]) => (
            <section key={tab} className="border-b border-white/10">
              <header className="sticky top-0 bg-black/90 px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-amber-300">
                {tab} · {list.length}
              </header>
              <ul>
                {list.map((it) => {
                  const hint = retryHint(it.status);
                  return (
                    <li key={it.id} className="border-t border-white/5 px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded bg-red-500/20 px-1.5 py-0.5 font-mono text-[10px] text-red-200">
                          {it.status || "ERR"}
                        </span>
                        <span className="truncate text-mist">{it.method}</span>
                      </div>
                      <div className="mt-1 text-pearl">{it.message}</div>
                      {(it.table || it.rule || it.code) && (
                        <div className="mt-1 space-y-0.5 font-mono text-[10px] text-amber-100/90">
                          {it.table && <div>table: {it.table}</div>}
                          {it.rule && <div>rule: {it.rule}</div>}
                          {it.code && <div>code: {it.code}</div>}
                        </div>
                      )}
                      <div className="mt-0.5 truncate text-mist" title={it.url}>
                        {shortUrl(it.url)}
                      </div>
                      {it.hint && <div className="mt-0.5 text-amber-200/90">hint: {it.hint}</div>}
                      {hint && <div className="mt-0.5 text-emerald-300/90">↻ {hint}</div>}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
