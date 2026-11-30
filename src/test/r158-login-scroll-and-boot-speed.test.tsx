import { describe, expect, it, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { hasActiveModalOverlay, releaseOrphanedScrollLocks } from "@/lib/scroll-unlock";

const ROOT = process.cwd();
const readSrc = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("R158 — Login Freeze, Scroll Lock Sanitizer & Fast App Boot", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    document.body.style.overflow = "";
    document.documentElement.style.overflow = "";
    document.body.style.pointerEvents = "";
    document.body.removeAttribute("data-scroll-locked");
    document.body.classList.remove("modal-open");
    delete document.body.dataset.modalOpenCount;
  });

  it("releases orphaned scroll & pointer locks when no modal is open", () => {
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    document.body.style.pointerEvents = "none";
    document.body.setAttribute("data-scroll-locked", "1");
    document.body.classList.add("modal-open");
    document.body.dataset.modalOpenCount = "1";

    expect(hasActiveModalOverlay()).toBe(false);
    expect(releaseOrphanedScrollLocks()).toBe(true);

    expect(document.body.style.overflow).toBe("");
    expect(document.documentElement.style.overflow).toBe("");
    expect(document.body.style.pointerEvents).toBe("");
    expect(document.body.hasAttribute("data-scroll-locked")).toBe(false);
    expect(document.body.classList.contains("modal-open")).toBe(false);
    expect(document.body.dataset.modalOpenCount).toBeUndefined();
  });

  it("preserves scroll lock while an active modal dialog is open", () => {
    const dlg = document.createElement("div");
    dlg.setAttribute("role", "dialog");
    dlg.setAttribute("data-state", "open");
    document.body.appendChild(dlg);
    document.body.style.overflow = "hidden";

    expect(hasActiveModalOverlay()).toBe(true);
    expect(releaseOrphanedScrollLocks()).toBe(false);
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("keeps CompletionScene autoCloseMs immune to parent onDone re-renders and safe on overflow cleanup", () => {
    const src = readSrc("src/components/ui/ilwir/CompletionScene.tsx");
    expect(src).toContain("onDoneRef.current?.()");
    expect(src).toContain("}, [open, autoCloseMs, pending]);");
    expect(src).toContain('previous === "hidden" ? "" : previous');
  });

  it("prevents /login freezes with single-shot auth trigger, 2s profile timeout & hard-nav fallback", () => {
    const src = readSrc("src/routes/login.tsx");
    expect(src).toContain("successTriggeredRef");
    expect(src).toContain("autoCloseMs={900}");
    expect(src).toContain('withTimeout(currentSession(), 2000, "login session")');
    expect(src).toContain("window.location.replace(safeDest)");
  });

  it("bounds root loader latency with staleTime, 1500ms timeouts, server TTL caches & scroll sanitizer", () => {
    const rootSrc = readSrc("src/routes/__root.tsx");
    expect(rootSrc).toContain("staleTime: 5 * 60 * 1000");
    expect(rootSrc).toContain('withTimeout(getPublishedBranding(), 1500, "root branding")');
    expect(rootSrc).toContain('withTimeout(getPublicAdProviderSettings(), 1500, "root ad settings")');
    expect(rootSrc).toContain("releaseOrphanedScrollLocks()");

    const brandingSrv = readSrc("src/lib/public-branding.server.ts");
    expect(brandingSrv).toContain("BRANDING_CACHE_TTL_MS");

    const playFn = readSrc("src/lib/play-page.functions.ts");
    expect(playFn).toContain("AD_SETTINGS_CACHE_TTL_MS");
  });
});
