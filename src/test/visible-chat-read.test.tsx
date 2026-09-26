import { act, cleanup, render, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
const auth = vi.hoisted(() => ({ actor: "a" as string | null, listeners: new Set<() => void>() }));
vi.mock("@/lib/require-auth-client", () => ({ getClientUserId: () => auth.actor }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { subscribe: (fn: () => void) => { auth.listeners.add(fn); return () => auth.listeners.delete(fn); } } }));
import { useVisibleChatRead } from "@/hooks/use-visible-chat-read";
import { latestReadCursor, readCursorMicros, mergeReadCursors, isReadThrough } from "@/lib/chat-read-cursor";

const instances: Observer[] = [];
class Observer {
  elements = new Set<Element>();
  constructor(readonly callback: IntersectionObserverCallback) { instances.push(this); }
  observe = (element: Element) => this.elements.add(element);
  unobserve = (element: Element) => this.elements.delete(element);
  disconnect = () => this.elements.clear();
  fire(element: Element, ratio = 1) {
    this.callback([{ target: element, isIntersecting: ratio > 0, intersectionRatio: ratio } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
}
let qc: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
const at = (n: number) => `2026-09-26T10:00:00.00000${n}+00:00`;
const message = (id = "1", n = 1) => ({ id, created_at: at(n), sender_id: "b" });
const visible = async (element: Element, ratio = 1, observer = instances.at(-1)!) => { await act(async () => observer.fire(element, ratio)); };
beforeEach(() => {
  auth.actor = "a"; auth.listeners.clear(); instances.length = 0;
  vi.stubGlobal("IntersectionObserver", Observer);
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  qc = new QueryClient();
});
afterEach(() => { cleanup(); qc.clear(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("visible message read cursors", () => {
  it("keeps microseconds and timezone equivalents, rejects invalid cursors", () => {
    expect(latestReadCursor(at(1), at(2))).toBe(at(2));
    expect(readCursorMicros(at(2))).toBe(readCursorMicros("2026-09-26T18:00:00.000002+08:00"));
    expect(readCursorMicros("tomorrow")).toBeNull();
    expect(isReadThrough(at(1), at(2))).toBe(false);
    expect(isReadThrough(at(2), at(2))).toBe(true);
    expect(isReadThrough(null, at(1))).toBe(false);
  });
  it("keeps a newer realtime receipt when an older snapshot resolves later", () => {
    expect(mergeReadCursors({ a: at(3) }, { a: at(1), b: at(2) })).toEqual({ a: at(3), b: at(2) });
  });
  it("observes refs registered before effects; mount alone acknowledges nothing", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    function Bubble() {
      const { register } = useVisibleChatRead("thread", "a", write);
      return <div data-testid="bubble" ref={(el) => register(el, message())} />;
    }
    const page = render(<Bubble />, { wrapper });
    const element = page.getByTestId("bubble");
    expect(instances[0].elements.has(element)).toBe(true);
    expect(write).not.toHaveBeenCalled();
    await visible(element, 0.59);
    expect(write).not.toHaveBeenCalled();
    await visible(element, 0.6);
    expect(write).toHaveBeenCalledWith(at(1));
  });
  it("excludes self, deleted/system/pending messages and unfocused or hidden views", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useVisibleChatRead("thread", "a", write), { wrapper });
    const own = document.createElement("div"), removed = document.createElement("div"), incoming = document.createElement("div");
    result.current.register(own, { ...message("own"), sender_id: "a" });
    result.current.register(removed, { ...message("removed"), eligible: false });
    result.current.register(incoming, message());
    await visible(own); await visible(removed);
    vi.mocked(document.hasFocus).mockReturnValue(false);
    await visible(incoming);
    vi.mocked(document.hasFocus).mockReturnValue(true);
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    await visible(incoming);
    expect(write).not.toHaveBeenCalled();
    vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    await act(async () => window.dispatchEvent(new Event("focus")));
    expect(write).not.toHaveBeenCalled();
    await visible(incoming);
    expect(write).toHaveBeenCalledTimes(1);
  });
  it("serializes observations and never acknowledges an unseen newer arrival", async () => {
    let release!: () => void;
    const write = vi.fn().mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve; })).mockResolvedValue(undefined);
    const { result } = renderHook(() => useVisibleChatRead("thread", "a", write), { wrapper });
    const first = document.createElement("div"), second = document.createElement("div"), unseen = document.createElement("div");
    result.current.register(first, message()); result.current.register(second, message("2", 2)); result.current.register(unseen, message("3", 3));
    await visible(first); await visible(second);
    expect(write).toHaveBeenCalledTimes(1);
    await act(async () => release());
    expect(write.mock.calls.map((c) => c[0])).toEqual([at(1), at(2)]);
    await visible(first);
    expect(write).toHaveBeenCalledTimes(2);
  });
  it("retries a failed observed cursor on reconnect without a busy loop", async () => {
    const write = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    const { result } = renderHook(() => useVisibleChatRead("thread", "a", write), { wrapper });
    const element = document.createElement("div"); result.current.register(element, message());
    await visible(element);
    expect(write).toHaveBeenCalledTimes(1);
    await visible(element);
    expect(write).toHaveBeenCalledTimes(1);
    await act(async () => window.dispatchEvent(new Event("online")));
    expect(write.mock.calls.map((c) => c[0])).toEqual([at(1), at(1)]);
  });
  it("does not send the old thread's pending cursor through the new writer", async () => {
    let release!: () => void;
    const oldWrite = vi.fn().mockImplementationOnce(() => new Promise<void>((resolve) => { release = resolve; }));
    const newWrite = vi.fn().mockResolvedValue(undefined);
    const { result, rerender } = renderHook(({ scope, write }) => useVisibleChatRead(scope, "a", write), { wrapper, initialProps: { scope: "old", write: oldWrite } });
    const element = document.createElement("div"), later = document.createElement("div");
    result.current.register(element, message()); result.current.register(later, message("2", 2));
    await visible(element); await visible(later);
    const oldObserver = instances[0];
    rerender({ scope: "new", write: newWrite });
    await act(async () => release()); await visible(later, 1, oldObserver);
    expect(newWrite).not.toHaveBeenCalled();
    result.current.register(element, message()); await visible(element);
    expect(newWrite).toHaveBeenCalledWith(at(1));
  });
  it("latches account departure, including A-B-A, before any late observation", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useVisibleChatRead("thread", "a", write), { wrapper });
    const element = document.createElement("div"); result.current.register(element, message());
    auth.actor = "b"; auth.listeners.forEach((fn) => fn());
    auth.actor = "a"; auth.listeners.forEach((fn) => fn());
    await visible(element);
    expect(write).not.toHaveBeenCalled();
  });
});
