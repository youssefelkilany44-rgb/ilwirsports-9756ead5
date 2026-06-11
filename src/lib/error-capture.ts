// Captures the original Error out-of-band so server.ts can recover the stack
// when h3 has already swallowed the throw into a generic 500 Response, AND
// — on the client — surfaces pre-React module-init crashes to the user
// (with a Reload button) plus best-effort report to `reportClientError`,
// falling back to POST /api/public/log-error when app code hasn't loaded.
//
// This module MUST stay dependency-free at module init so it can run before
// any app import succeeds.

let lastCapturedError: { error: unknown; at: number } | undefined;
const TTL_MS = 5_000;

function record(error: unknown) {
  lastCapturedError = { error, at: Date.now() };
}

// ---------------- shared client-side reporter ----------------

let clientFallbackShown = false;
const reportedKeys = new Set<string>();

function inBrowser(): boolean {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

function toReportable(error: unknown): { message: string; stack?: string } {
  if (error instanceof Error) return { message: error.message, stack: error.stack };
  if (typeof error === "string") return { message: error };
  try {
    return { message: JSON.stringify(error) };
  } catch {
    return { message: String(error) };
  }
}

function postFallback(payload: {
  message: string;
  stack?: string;
  source: string;
  phase: string;
}) {
  try {
    fetch("/api/public/log-error", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ...payload,
        url: typeof window !== "undefined" ? window.location.href : undefined,
        userAgent:
          typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 500) : undefined,
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* last resort: swallow */
  }
}

function reportClient(error: unknown, phase: "module-init" | "runtime") {
  const { message, stack } = toReportable(error);
  const key = `${phase}:${message.slice(0, 200)}`;
  if (reportedKeys.has(key)) return;
  reportedKeys.add(key);

  // Try the rich app reporter first (dynamic import — may itself fail if the
  // chunk is the thing that crashed). Fall back to the public endpoint.
  let reported = false;
  try {
    void import("@/lib/error-reporter")
      .then(({ reportClientError }) =>
        reportClientError({
          source: phase === "module-init" ? "module-init" : "global-error",
          message,
          stack: stack ?? null,
          context: { phase },
        }),
      )
      .then(() => {
        reported = true;
      })
      .catch(() => {
        postFallback({ message, stack, source: "module-init", phase });
      });
  } catch {
    postFallback({ message, stack, source: "module-init", phase });
  }
  // Safety net: if the dynamic import is still pending after a tick, also
  // fire the fallback so we never lose the report.
  setTimeout(() => {
    if (!reported) postFallback({ message, stack, source: "module-init", phase });
  }, 1500);
}

function showClientFallback(message: string) {
  if (!inBrowser() || clientFallbackShown) return;
  // Only paint the fallback if the React root looks empty — once the app
  // mounts, its own ErrorBoundary owns the UI.
  const root = document.getElementById("root");
  if (root && root.childElementCount > 0) return;
  clientFallbackShown = true;

  const host = document.createElement("div");
  host.id = "ilwir-bootstrap-error";
  host.setAttribute("role", "alert");
  host.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;background:#0b0b0e;color:#f6f5f1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;";
  host.innerHTML = `
    <div style="max-width:380px">
      <h1 style="font-size:22px;font-weight:700;margin:0 0 8px">Something went wrong</h1>
      <p style="font-size:15px;line-height:1.5;color:#bdbcb6;margin:0 0 20px">
        The app couldn't start. We've reported the issue. Please reload to try again.
      </p>
      <button id="ilwir-bootstrap-reload"
        style="min-height:44px;padding:0 20px;border-radius:9999px;border:0;background:#f6f5f1;color:#0b0b0e;font-weight:700;font-size:14px;letter-spacing:.04em;text-transform:uppercase;cursor:pointer">
        Reload app
      </button>
      <pre style="margin-top:16px;font-size:11px;color:#6b6a66;white-space:pre-wrap;word-break:break-word;max-height:120px;overflow:auto;text-align:left">${escapeHtml(
        message,
      )}</pre>
    </div>`;
  const append = () => {
    document.body.appendChild(host);
    host
      .querySelector("#ilwir-bootstrap-reload")
      ?.addEventListener("click", () => window.location.reload());
  };
  if (document.body) append();
  else document.addEventListener("DOMContentLoaded", append, { once: true });
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ---------------- listeners ----------------

if (typeof globalThis.addEventListener === "function") {
  globalThis.addEventListener("error", (event) => {
    const err = (event as ErrorEvent).error ?? event;
    record(err);
    if (inBrowser()) {
      const phase = document.readyState === "loading" ? "module-init" : "runtime";
      reportClient(err, phase);
      if (phase === "module-init") showClientFallback(toReportable(err).message);
    }
  });
  globalThis.addEventListener("unhandledrejection", (event) => {
    const reason = (event as PromiseRejectionEvent).reason;
    record(reason);
    if (inBrowser()) {
      const phase = document.readyState === "loading" ? "module-init" : "runtime";
      reportClient(reason, phase);
      if (phase === "module-init") showClientFallback(toReportable(reason).message);
    }
  });
}

export function consumeLastCapturedError(): unknown {
  if (!lastCapturedError) return undefined;
  if (Date.now() - lastCapturedError.at > TTL_MS) {
    lastCapturedError = undefined;
    return undefined;
  }
  const { error } = lastCapturedError;
  lastCapturedError = undefined;
  return error;
}
