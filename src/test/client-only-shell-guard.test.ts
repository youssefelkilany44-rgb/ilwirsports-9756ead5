/**
 * Phase D v4 A-02 — /admin/* sometimes rendered a black page: the SSR shell was
 * cut off after <head> (2004 bytes, 0 scripts) by React streaming error #391.
 */
import { describe, expect, it, vi } from "vitest";
import { guardClientOnlyShell, isClientOnlyShellPath, isCompleteShell } from "@/lib/client-only-shell-guard";

const GOOD = `<!DOCTYPE html><html><head></head><body><div></div><script type="module" async="" src="/assets/index-x.js"></script></body></html>`;
const CUT = `<!DOCTYPE html><html><head><title>Admin · ILWIR</title><meta property="og:image:width" content="1200"/>`;
const html = (b: string) => new Response(b, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } });

describe("client-only shell guard", () => {
  it("only applies to client-only routes", () => {
    expect(isClientOnlyShellPath("/admin")).toBe(true);
    expect(isClientOnlyShellPath("/admin/orders/x")).toBe(true);
    expect(isClientOnlyShellPath("/connect")).toBe(true);
    expect(isClientOnlyShellPath("/administrator-guide")).toBe(false);
    expect(isClientOnlyShellPath("/store")).toBe(false);
  });
  it("detects a truncated shell", () => {
    expect(isCompleteShell(GOOD)).toBe(true);
    expect(isCompleteShell(CUT)).toBe(false);
  });
  it("re-renders a truncated shell and returns the complete one", async () => {
    const render = vi.fn(async () => html(GOOD));
    const res = await guardClientOnlyShell("/admin", render, html(CUT));
    expect(render).toHaveBeenCalledTimes(1);
    expect(await res.text()).toBe(GOOD);
  });
  it("after repeated truncation serves a self-reloading page, never a black page", async () => {
    const render = vi.fn(async () => html(CUT));
    const res = await guardClientOnlyShell("/admin", render, html(CUT), 3);
    expect(render).toHaveBeenCalledTimes(2);
    const body = await res.text();
    expect(body).toContain("location.reload()");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });
  it("leaves public pages streaming untouched", async () => {
    const first = html(CUT);
    const render = vi.fn();
    expect(await guardClientOnlyShell("/store", render as any, first)).toBe(first);
    expect(render).not.toHaveBeenCalled();
  });
});
