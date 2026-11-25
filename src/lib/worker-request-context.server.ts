/**
 * C-RECEIPT — request-local continuation for caught, best-effort work.
 *
 * The free-claim rail commits the order, then tries to email a receipt within a
 * 3-second response budget. That send is caught and best-effort, but a caught
 * promise is still cancelled the moment the Workers response is returned —
 * which is exactly how a committed claim ended up with no receipt and no error.
 *
 * This module lets the existing `ctx.waitUntil` continue that work on ITS OWN
 * request, using the supported `node:async_hooks` AsyncLocalStorage from
 * `node:async_hooks` (already available under the repo's `nodejs_compat`).
 *
 * Deliberately NOT used: a process-wide `globalThis.__cfCtx` slot (two
 * concurrent requests would overwrite each other), `enterWith`/`disable`
 * (unsupported on Workers), and any durable-queue abstraction (not authorized
 * by this package).
 *
 * Honest limits: this is bounded best-effort continuation inside the platform's
 * post-response budget — NOT durable delivery and NOT an automatic retry. Work
 * that outlives that budget needs a queue, which is a separate design delta.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

type WaitUntil = (promise: Promise<unknown>) => void;

type RequestContext = { waitUntil?: WaitUntil; diagnosticId: string };
type RequestContextOptions = { diagnosticId?: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const requestContext = new AsyncLocalStorage<RequestContext>();

/**
 * Runs `fn` with `waitUntil` bound to the current request. When the runtime
 * supplies no receiver, `fn` still runs — every caller must keep working in a
 * context-less runtime.
 */
export function runWithRequestContext<T>(
  waitUntil: WaitUntil | null | undefined,
  fn: () => T,
  options: RequestContextOptions = {},
): T {
  // options is an internal server-entry seam, never a client header or claim.
  // A context without continuation support must still own its diagnostic ID.
  const diagnosticId =
    typeof options.diagnosticId === "string" && UUID.test(options.diagnosticId)
      ? options.diagnosticId.toLowerCase()
      : randomUUID();
  return requestContext.run(
    { waitUntil: typeof waitUntil === "function" ? waitUntil : undefined, diagnosticId },
    fn,
  );
}

/** Read-only opaque correlation, unrelated to authentication or operation IDs. */
export function getRequestDiagnosticId(): string | null {
  return requestContext.getStore()?.diagnosticId ?? null;
}

export type ContinuationOutcome = "registered" | "unsupported";

/**
 * Hands an ALREADY-CAUGHT promise to the enclosing request's `waitUntil`.
 *
 * Returns `"unsupported"` when there is no enclosing request or the receiver
 * refuses the promise, so the caller can report that honestly instead of
 * implying the work is durable. Never throws: a failure to register must not
 * change the response the caller already produced.
 */
export function continueAfterResponse(promise: Promise<unknown>): ContinuationOutcome {
  const context = requestContext.getStore();
  if (typeof context?.waitUntil !== "function") return "unsupported";
  try {
    context.waitUntil(promise);
    return "registered";
  } catch {
    return "unsupported";
  }
}
