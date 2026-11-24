import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { brokeredPreviewStorage } from "../integrations/supabase/previewAuthStorage";

let events: EventTarget;
let sent: Array<{ requestId: string; type: string }>;
let values: Map<string, string>;
const key = "test-auth-session";

beforeEach(() => {
  vi.useFakeTimers();
  events = new EventTarget();
  sent = [];
  values = new Map();
  const storage = {
    getItem: (k: string) => values.get(k) ?? null,
    setItem: (k: string, value: string) => values.set(k, value),
    removeItem: (k: string) => values.delete(k),
  };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", {
    parent: { postMessage: (message: (typeof sent)[number]) => sent.push(message) },
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  });
  vi.stubGlobal("location", {
    hostname: "id-preview--30f83fcd-12f5-4c50-9ee3-df47d5332543.lovable.app",
    ancestorOrigins: ["https://lovable.dev"],
  });
  vi.stubGlobal("document", { referrer: "https://lovable.dev/" });
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function reply(index: number, value?: string) {
  events.dispatchEvent(new MessageEvent("message", {
    origin: "https://lovable.dev",
    data: { type: "lovable-preview-auth:result", requestId: sent[index].requestId, ok: true, value },
  }));
}

describe("preview auth storage response ordering", () => {
  it("does not resurrect a session when an older get arrives after logout", async () => {
    values.set(key, "account-a");
    const storage = brokeredPreviewStorage()!;
    const read = storage.getItem(key);
    const remove = storage.removeItem(key);
    reply(1);
    await remove;
    reply(0, "account-a");
    expect(await read).toBeNull();
    expect(values.has(key)).toBe(false);
  });

  it("does not clear a new login with an older logout tombstone", async () => {
    const storage = brokeredPreviewStorage()!;
    const read = storage.getItem(key);
    const write = storage.setItem(key, "account-b");
    reply(1, "account-b");
    await write;
    reply(0, "");
    expect(await read).toBe("account-b");
    expect(values.get(key)).toBe("account-b");
  });

  it("rejects an old set reply after an A-B-A account transition", async () => {
    const storage = brokeredPreviewStorage()!;
    const a = storage.setItem(key, "account-a");
    const b = storage.setItem(key, "account-b");
    const aAgain = storage.setItem(key, "account-a");
    reply(0, "old-canonical-a");
    await a;
    expect(values.get(key)).toBe("account-a");
    reply(1, "account-b");
    reply(2, "new-canonical-a");
    await Promise.all([b, aAgain]);
    expect(values.get(key)).toBe("new-canonical-a");
  });

  it("preserves main's current broker set synchronization and tombstone", async () => {
    const storage = brokeredPreviewStorage()!;
    const write = storage.setItem(key, "account-a");
    reply(0, "canonical-a");
    await write;
    expect(values.get(key)).toBe("canonical-a");
    const read = storage.getItem(key);
    reply(1, "");
    expect(await read).toBeNull();
  });

  it("does not resend a timed-out GET carrying the old account after logout", async () => {
    values.set(key, "account-a");
    const storage = brokeredPreviewStorage()!;
    const read = storage.getItem(key);
    await vi.advanceTimersByTimeAsync(2000);
    const remove = storage.removeItem(key);
    reply(1);
    await remove;
    await vi.advanceTimersByTimeAsync(250);
    expect(sent.map((message) => message.type)).toEqual([
      "lovable-preview-auth:get", "lovable-preview-auth:remove",
    ]);
    expect(await read).toBeNull();
    expect(values.has(key)).toBe(false);
  });

  it("does not resend a timed-out GET after an A-B-A account switch", async () => {
    values.set(key, "account-a");
    const storage = brokeredPreviewStorage()!;
    const read = storage.getItem(key);
    await vi.advanceTimersByTimeAsync(2000);
    const b = storage.setItem(key, "account-b");
    const a = storage.setItem(key, "account-a");
    reply(1, "account-b");
    reply(2, "account-a");
    await Promise.all([a, b]);
    await vi.advanceTimersByTimeAsync(250);
    expect(sent.map((message) => message.type)).toEqual([
      "lovable-preview-auth:get", "lovable-preview-auth:set", "lovable-preview-auth:set",
    ]);
    expect(await read).toBe("account-a");
  });
  it("uses normal local storage outside framed preview hosts", () => {
    vi.stubGlobal("location", { hostname: "ilwirsports.app" });
    expect(brokeredPreviewStorage()).toBe(localStorage);
  });
});
