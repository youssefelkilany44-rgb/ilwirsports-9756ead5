/**
 * C-RECEIPT — a caught receipt promise must be registered on ITS OWN Workers
 * request context, so the email can finish inside the platform's post-response
 * budget instead of being cancelled with the response.
 *
 * The defect this guards: the free-claim rail created the send promise and
 * raced it against a 3-second timeout, but never told the runtime to keep it
 * alive. The promise was therefore cancelled the moment the response was
 * returned — the shopper's claim committed and no receipt was ever delivered,
 * with no error anywhere to show it.
 *
 * These tests drive the REAL wrapper (`src/server.ts` default export) with a
 * mocked server entry, then run two overlapped requests and assert each
 * `ctx.waitUntil` receiver saw only its own promise. A standalone helper-only
 * test would not prove the integration.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  /** Resolvers the fake server entry uses to simulate slow work. */
  pending: [] as Array<{ request: Request; settle: () => void }>,
}));

vi.mock("@tanstack/react-start/server-entry", () => ({
  default: {
    fetch: async (request: Request) => {
      const { continueAfterResponse } = await import("@/lib/worker-request-context.server");
      const label = new URL(request.url).pathname;
      let settle!: () => void;
      const work = new Promise<void>((resolve) => {
        settle = resolve;
      });
      state.pending.push({ request, settle });
      const outcome = continueAfterResponse(work.then(() => undefined));
      return new Response(JSON.stringify({ label, outcome }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  },
}));

vi.mock("@/lib/error-capture", () => ({ consumeLastCapturedError: () => null }));
vi.mock("@/lib/error-page", () => ({ renderErrorPage: () => "<html>error</html>" }));
vi.mock("@/lib/error-reporter.server", () => ({
  reportServerError: async () => undefined,
  toReport: (error: unknown) => ({ message: String(error), stack: "" }),
}));
vi.mock("@/lib/server-fn-debug", () => ({ recordServerFnFailure: () => undefined }));
vi.mock("@/lib/tanstack-version-check", () => ({
  tanstackVersions: {},
  getTanstackMinorMismatch: () => null,
  getTanstackRuntimePreflight: () => ({ ok: true }),
}));
vi.mock("@/lib/ssr-error-sanitizer", () => ({ sanitizeSsrHtmlResponse: async (r: Response) => r }));
vi.mock("@/lib/client-only-shell-guard", () => ({
  guardClientOnlyShell: async (_path: string, _refetch: unknown, first: Response) => first,
}));

import { continueAfterResponse, runWithRequestContext } from "@/lib/worker-request-context.server";
import server from "@/server";

function ctxSpy() {
  const seen: Array<Promise<unknown>> = [];
  return { seen, ctx: { waitUntil: (promise: Promise<unknown>) => seen.push(promise) } };
}

beforeEach(() => {
  state.pending = [];
});

describe("request-local continuation helper", () => {
  it("registers a promise on the enclosing request's own waitUntil receiver", async () => {
    const a = ctxSpy();
    const promise = Promise.resolve("work");
    const outcome = runWithRequestContext(a.ctx.waitUntil, () => continueAfterResponse(promise));
    expect(outcome).toBe("registered");
    expect(a.seen).toEqual([promise]);
  });

  it("reports unsupported outside a request instead of pretending the work is durable", () => {
    expect(continueAfterResponse(Promise.resolve())).toBe("unsupported");
  });

  it("reports unsupported when the runtime hands no waitUntil", () => {
    expect(runWithRequestContext(undefined, () => continueAfterResponse(Promise.resolve()))).toBe(
      "unsupported",
    );
    expect(
      runWithRequestContext(null as unknown as undefined, () =>
        continueAfterResponse(Promise.resolve()),
      ),
    ).toBe("unsupported");
  });

  it("never throws when the receiver itself rejects or throws", () => {
    expect(
      runWithRequestContext(
        () => {
          throw new Error("receiver exploded");
        },
        () => continueAfterResponse(Promise.resolve()),
      ),
    ).toBe("unsupported");
  });

  it("keeps a rejecting task from surfacing as an unhandled rejection", async () => {
    const a = ctxSpy();
    const task = Promise.reject(new Error("mailer 503")).catch(() => undefined);
    expect(runWithRequestContext(a.ctx.waitUntil, () => continueAfterResponse(task))).toBe(
      "registered",
    );
    await expect(a.seen[0]).resolves.toBeUndefined();
  });

  it("keeps nested scopes isolated (a promise never crosses requests)", async () => {
    const outer = ctxSpy();
    const inner = ctxSpy();
    const outerPromise = Promise.resolve("outer");
    const innerPromise = Promise.resolve("inner");
    runWithRequestContext(outer.ctx.waitUntil, () => {
      continueAfterResponse(outerPromise);
      runWithRequestContext(inner.ctx.waitUntil, () => {
        continueAfterResponse(innerPromise);
      });
      // Back in the outer scope the inner receiver is gone.
      continueAfterResponse(outerPromise);
      return undefined;
    });
    expect(outer.seen).toEqual([outerPromise, outerPromise]);
    expect(inner.seen).toEqual([innerPromise]);
  });
});

describe("src/server.ts wrapper integration", () => {
  it("gives two overlapped requests their own continuation receiver", async () => {
    const a = ctxSpy();
    const b = ctxSpy();
    const [resA, resB] = await Promise.all([
      server.fetch(new Request("https://ilwirsports.app/a"), {}, a.ctx),
      server.fetch(new Request("https://ilwirsports.app/b"), {}, b.ctx),
    ]);
    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);
    expect(await resA.json()).toMatchObject({ label: "/a", outcome: "registered" });
    expect(await resB.json()).toMatchObject({ label: "/b", outcome: "registered" });
    expect(a.seen).toHaveLength(1);
    expect(b.seen).toHaveLength(1);
    expect(a.seen[0]).not.toBe(b.seen[0]);
  });

  it("preserves the runtime receiver when waitUntil requires its original context", async () => {
    const seen: Array<Promise<unknown>> = [];
    const ctx = {
      waitUntil(promise: Promise<unknown>) {
        if (this !== ctx) throw new TypeError("Illegal invocation");
        seen.push(promise);
      },
    };
    const response = await server.fetch(new Request("https://ilwirsports.app/bound"), {}, ctx);
    expect(await response.json()).toMatchObject({ outcome: "registered" });
    expect(seen).toHaveLength(1);
  });

  it("still serves the request when the runtime provides no context (control)", async () => {
    const response = await server.fetch(new Request("https://ilwirsports.app/c"), {}, {});
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ label: "/c", outcome: "unsupported" });
  });
});
