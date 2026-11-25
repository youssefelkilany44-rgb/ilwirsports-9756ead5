import { describe, expect, it, vi } from "vitest";
import {
  createPublicDocumentVitals,
  type StandardWebVitals,
  type VitalsBoundary,
} from "@/lib/public-document-vitals";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
const base: VitalsBoundary = {
  pathname: "/store",
  authConfirmed: true,
  actorRevision: 0,
  userId: null,
  sessionUserId: null,
  consent: "granted",
};
const metric = { name: "LCP", value: 2345, id: "v6-123-456", navigationType: "navigate" };
type Callback = (metric: unknown) => void;
type BoundaryChange = { restoredWidth: number };
function fixture(
  options: {
    boundary?: Partial<VitalsBoundary>;
    documentPath?: string;
    width?: number;
    pending?: ReturnType<typeof deferred<StandardWebVitals>>;
  } = {},
) {
  let state = { ...base, ...options.boundary };
  let changed: ((event?: BoundaryChange) => void) | null = null;
  const callbacks: Partial<Record<"LCP" | "INP" | "CLS", Callback>> = {};
  const library: StandardWebVitals = {
    onLCP: vi.fn((callback) => {
      callbacks.LCP = callback;
    }),
    onINP: vi.fn((callback) => {
      callbacks.INP = callback;
    }),
    onCLS: vi.fn((callback) => {
      callbacks.CLS = callback;
    }),
  };
  const unsubscribe = vi.fn();
  const subscribe = vi.fn((callback: (event?: BoundaryChange) => void) => {
    changed = callback;
    return unsubscribe;
  });
  const emit = vi.fn();
  const load = vi.fn(() => options.pending?.promise ?? Promise.resolve(library));
  const capture = vi.fn(() => ({
    path: state.pathname,
    actorRevision: state.actorRevision,
    userId: state.userId,
  }));
  const controller = createPublicDocumentVitals({
    documentPath: options.documentPath ?? "/store",
    initialWidth: options.width ?? 375,
    readBoundary: () => state,
    subscribe,
    captureContext: capture,
    load,
    emit,
  });
  return {
    controller,
    callbacks,
    library,
    load,
    emit,
    capture,
    unsubscribe,
    change(patch: Partial<VitalsBoundary>, event?: BoundaryChange) {
      state = { ...state, ...patch };
      changed?.(event);
    },
    report(name: "LCP" | "INP" | "CLS", value: unknown = metric) {
      callbacks[name]?.(value);
    },
  };
}
async function ready() {
  await Promise.resolve();
  await Promise.resolve();
}

describe("one public document Web Vitals lifetime", () => {
  it("registers each standard observer once and retains the initial document context on public SPA navigation", async () => {
    const f = fixture();
    await ready();
    f.change({ pathname: "/product/real-kit" });
    f.change({ pathname: "/blog" });
    f.report("LCP");
    expect(f.load).toHaveBeenCalledTimes(1);
    for (const observer of [f.library.onLCP, f.library.onINP, f.library.onCLS]) {
      expect(observer).toHaveBeenCalledTimes(1);
      expect(observer).toHaveBeenCalledWith(expect.any(Function), {
        reportAllChanges: false,
        reportSoftNavs: false,
      });
    }
    expect(f.emit).toHaveBeenCalledWith(expect.objectContaining({ metric: "LCP", value: 2345 }), {
      path: "/store",
      actorRevision: 0,
      userId: null,
    });
    expect(Object.isFrozen(f.emit.mock.calls[0][1])).toBe(true);
    f.controller.dispose();
  });

  it("waits for initial auth confirmation and never emits on an optimistic identity", async () => {
    const f = fixture({ boundary: { authConfirmed: false } });
    await ready();
    expect(f.load).not.toHaveBeenCalled();
    f.change({
      authConfirmed: true,
      userId: "account-a",
      sessionUserId: "account-a",
      actorRevision: 1,
    });
    await ready();
    f.report("LCP");
    expect(f.emit).toHaveBeenCalledTimes(1);
    expect(f.emit.mock.calls[0][1]).toMatchObject({ userId: "account-a", actorRevision: 1 });
    f.controller.dispose();
  });

  it.each(["denied", "unset", "unavailable"] as const)(
    "never admits a late consent grant after initial %s",
    async (consent) => {
      const f = fixture({ boundary: { consent } });
      f.change({ consent: "granted" });
      await ready();
      expect(f.load).not.toHaveBeenCalled();
      expect(f.controller.getState()).toBe("closed");
      expect(f.unsubscribe).toHaveBeenCalledTimes(1);
    },
  );

  it("refuses a document that initially loaded a private route or already navigated before setup", async () => {
    const privateDocument = fixture({ documentPath: "/library" });
    const changedDocument = fixture({ boundary: { pathname: "/product/real-kit" } });
    await ready();
    expect(privateDocument.load).not.toHaveBeenCalled();
    expect(changedDocument.load).not.toHaveBeenCalled();
    expect(privateDocument.controller.getState()).toBe("closed");
    expect(changedDocument.controller.getState()).toBe("closed");
  });

  it.each(["/deen", "/chats", "/orders"])(
    "permanently suppresses callbacks after visiting %s and returning",
    async (pathname) => {
      const f = fixture();
      await ready();
      f.change({ pathname });
      f.change({ pathname: "/store" });
      f.report("LCP");
      expect(f.emit).not.toHaveBeenCalled();
      expect(f.unsubscribe).toHaveBeenCalledTimes(1);
      expect(f.controller.getState()).toBe("closed");
    },
  );

  it("fences a delayed library import across confirmed A-B-A without registering observers", async () => {
    const pending = deferred<StandardWebVitals>();
    const f = fixture({
      pending,
      boundary: { userId: "account-a", sessionUserId: "account-a", actorRevision: 1 },
    });
    f.change({ userId: "account-b", sessionUserId: "account-b", actorRevision: 2 });
    f.change({ userId: "account-a", sessionUserId: "account-a", actorRevision: 3 });
    pending.resolve(f.library);
    await ready();
    expect(f.library.onLCP).not.toHaveBeenCalled();
    expect(f.emit).not.toHaveBeenCalled();
    expect(f.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("closes on auth uncertainty, a session identity mismatch or consent withdrawal", async () => {
    for (const patch of [
      { authConfirmed: false },
      { sessionUserId: "different" },
      { consent: "denied" as const },
    ]) {
      const f = fixture();
      await ready();
      f.change(patch);
      f.report("LCP");
      expect(f.emit).not.toHaveBeenCalled();
      expect(f.controller.getState()).toBe("closed");
    }
  });

  it("deduplicates equal callbacks without suppressing a revised value for the same sample", async () => {
    const f = fixture();
    await ready();
    f.report("LCP");
    f.report("LCP");
    f.report("LCP", { ...metric, value: 2501 });
    expect(f.emit.mock.calls.map(([sample]) => sample.value)).toEqual([2345, 2501]);
    f.controller.dispose();
  });

  it("does not synthesize an INP sample when the library never reports an interaction", async () => {
    const f = fixture();
    await ready();
    f.report("CLS", { ...metric, name: "CLS", value: 0 });
    expect(f.emit).toHaveBeenCalledTimes(1);
    expect(f.emit.mock.calls[0][0]).toMatchObject({ metric: "CLS", value: 0 });
    f.controller.dispose();
  });

  it("captures the restored visit width/context and rejects stale pre-restore callbacks", async () => {
    const f = fixture();
    await ready();
    f.report("LCP", { ...metric, navigationType: "back-forward-cache" });
    expect(f.emit).not.toHaveBeenCalled();
    f.change({ pathname: "/product/real-kit" }, { restoredWidth: 1280 });
    f.report("LCP");
    expect(f.emit).not.toHaveBeenCalled();
    f.report("LCP", { ...metric, id: "v6-restored", navigationType: "back-forward-cache" });
    expect(f.emit).toHaveBeenCalledWith(
      expect.objectContaining({
        viewport: "desktop",
        navigation_type: "back-forward-cache",
        sample_id: "v6-restored",
      }),
      { path: "/product/real-kit", actorRevision: 0, userId: null },
    );
    expect(f.load).toHaveBeenCalledTimes(1);
    f.controller.dispose();
  });

  it("refuses a restore that happened before observer setup could establish the visit", async () => {
    const pending = deferred<StandardWebVitals>();
    const f = fixture({ pending });
    f.change({}, { restoredWidth: 375 });
    pending.resolve(f.library);
    await ready();
    expect(f.library.onLCP).not.toHaveBeenCalled();
    expect(f.controller.getState()).toBe("closed");
  });

  it("consumes a library failure and cleans up only its own boundary subscription", async () => {
    const pending = deferred<StandardWebVitals>();
    const f = fixture({ pending });
    pending.reject(new Error("Fixture optional module failure"));
    await ready();
    expect(f.emit).not.toHaveBeenCalled();
    expect(f.controller.getState()).toBe("closed");
    expect(f.unsubscribe).toHaveBeenCalledTimes(1);
    f.controller.dispose();
    expect(f.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("discards callbacks after explicit disposal without pretending to dispose vendor observers", async () => {
    const f = fixture();
    await ready();
    f.controller.dispose();
    f.report("LCP");
    expect(f.emit).not.toHaveBeenCalled();
    expect(f.unsubscribe).toHaveBeenCalledTimes(1);
    expect(f.library.onLCP).toHaveBeenCalledTimes(1);
  });
});
