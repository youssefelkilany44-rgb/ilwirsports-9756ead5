import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const origin = "https://ilwirsports.app";
const workerSource = readFileSync("public/arena-sw.js", "utf8");
const assets = ["/assets/arena-entry.js", "/assets/arena-styles.css"];

function bootWorker() {
  type TestRequest = { url: string; credentials: string; method: "GET"; mode: string };
  const handlers = new Map<string, (event: unknown) => void>();
  const stored = new Map<string, { ok: boolean; type: string; clone: () => unknown }>();
  const fetched: string[] = [];
  let online = true;
  const key = (item: string | TestRequest) =>
    new URL(typeof item === "string" ? item : item.url, origin).href;

  const cache = {
    put: async (
      item: string | TestRequest,
      response: { ok: boolean; type: string; clone: () => unknown },
    ) => {
      stored.set(key(item), response);
    },
    match: async (item: string | TestRequest) => stored.get(key(item)),
  };
  const makeResponse = () => ({ ok: true, type: "basic", clone: makeResponse });
  const makeRequest = (raw: string, options?: { credentials?: string }) => ({
    url: new URL(raw, origin).href,
    credentials: options?.credentials ?? "same-origin",
    method: "GET" as const,
    mode: "navigate",
  });
  const scope = {
    self: {
      location: { origin },
      addEventListener: (name: string, handler: (event: unknown) => void) => {
        handlers.set(name, handler);
      },
      skipWaiting: async () => undefined,
      clients: { claim: async () => undefined },
    },
    caches: {
      open: async () => cache,
      keys: async () => ["ilwir-arena-public-v2"],
      delete: async () => true,
    },
    fetch: async (request: TestRequest) => {
      if (!online) throw new Error("offline");
      fetched.push(request.url);
      return makeResponse();
    },
    Request: class {
      url: string;
      credentials: string;
      method = "GET" as const;
      mode = "navigate";
      constructor(raw: string, options?: { credentials?: string }) {
        const req = makeRequest(raw, options);
        this.url = req.url;
        this.credentials = req.credentials;
      }
    },
    Response: { error: () => ({ offlineFailure: true }) },
    URL,
    Promise,
    Set,
  };
  runInNewContext(workerSource, scope);

  const emit = async (name: string, info: Record<string, unknown> = {}) => {
    let pending: Promise<unknown> | null = null;
    let response: Promise<unknown> | null = null;
    const listener = handlers.get(name);
    if (!listener) throw new Error("Worker event not registered: " + name);
    listener({
      ...info,
      waitUntil: (value: Promise<unknown>) => {
        pending = value;
      },
      respondWith: (value: Promise<unknown>) => {
        response = value;
      },
    });
    if (pending) await pending;
    return response ? await response : undefined;
  };
  const warm = async (urls: string[]) => {
    const messages: Array<{ type: string; ready: boolean }> = [];
    await emit("message", {
      data: { type: "ARENA_WARM_ASSETS", urls },
      ports: [{ postMessage: (value: { type: string; ready: boolean }) => messages.push(value) }],
    });
    return messages[0];
  };
  return {
    emit,
    warm,
    fetched,
    stored,
    setOnline: (value: boolean) => {
      online = value;
    },
  };
}

describe("Spec036 A56/A60 — real Arena worker code offline cache handshake", () => {
  it("caches anonymous Arena page + essential JS/CSS and acknowledges readiness", async () => {
    const worker = bootWorker();
    await worker.emit("install");
    const reply = await worker.warm(assets);
    expect(reply).toEqual({ type: "ARENA_WARM_RESULT", ready: true });
    expect([...worker.stored.keys()]).toEqual(
      expect.arrayContaining([origin + "/arena", origin + assets[0], origin + assets[1]]),
    );
    expect(worker.fetched).toHaveLength(3);
  });

  it("keeps cached Arena HTML and assets functional after network disappears", async () => {
    const worker = bootWorker();
    await worker.emit("install");
    expect((await worker.warm(assets))?.ready).toBe(true);
    worker.setOnline(false);
    expect((await worker.warm(assets))?.ready).toBe(true);
    const fallback = await worker.emit("fetch", {
      request: { ...{ url: origin + "/arena", method: "GET", mode: "navigate" } },
    });
    expect(fallback).toMatchObject({ ok: true, type: "basic" });
  });

  it("reports NOT ready when public code chunks are missing or warming fails", async () => {
    const worker = bootWorker();
    await worker.emit("install");
    worker.setOnline(false);
    expect((await worker.warm(assets))?.ready).toBe(false);
    expect((await worker.warm([]))?.ready).toBe(false);
  });

  it("never caches same-origin staff, API, auth or payment assets as anonymous resources", async () => {
    const worker = bootWorker();
    await worker.emit("install");
    const reply = await worker.warm([
      ...assets,
      "/admin/secret.js",
      "/api/private.js",
      "/auth/login.js",
      "/checkout/pay.js",
      "/sessions/private.js",
      "https://evil.example/track.js",
    ]);
    expect(reply?.ready).toBe(true);
    expect(worker.fetched).toHaveLength(3);
    expect([...worker.stored.keys()]).not.toEqual(
      expect.arrayContaining([origin + "/admin/secret.js", origin + "/api/private.js"]),
    );
  });
});


describe("Spec036 A69 offline worker recovers the anonymous shell", () => {
  it("retries a missed first-install Arena HTML fetch during a later online warm", async () => {
    const worker = bootWorker();
    worker.setOnline(false);
    await worker.emit("install");
    expect([...worker.stored.keys()]).not.toContain(origin + "/arena");
    worker.setOnline(true);
    expect((await worker.warm(assets))?.ready).toBe(true);
    expect([...worker.stored.keys()]).toEqual(
      expect.arrayContaining([origin + "/arena", origin + assets[0], origin + assets[1]]),
    );
  });
});
