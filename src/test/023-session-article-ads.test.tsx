/**
 * Spec 023 indexing lane — no ad slot on a noindex session story. Red first.
 * The root shell mounts AdSlot on every route, so the article route match is the
 * only signal AdSlot can read; these tests pin that signal.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import React from "react";

const router = vi.hoisted(() => ({ matches: [] as Array<{ routeId: string; loaderData?: unknown }> }));

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ state: { matches: router.matches } }),
}));

vi.mock("@/components/ads/AdSenseLoader", () => ({
  getAdsConsent: () => "granted",
}));

vi.mock("@/lib/ads-config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ads-config")>();
  return { ...actual, adsEnabled: () => true };
});

import { AdSlot, isNoindexSessionStoryMatch } from "@/components/ads/AdSlot";

const REAL_SLOT = "1234567890";

function setArticleRoute(loaderData: Record<string, unknown>) {
  router.matches = [
    { routeId: "__root__", loaderData: undefined },
    { routeId: "/blog/$slug", loaderData },
  ];
}

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

afterEach(() => {
  cleanup();
  router.matches = [];
});

describe("023 indexing — AdSlot and the session-story noindex rule", () => {
  it("the pure check flags only a noindex session story match", () => {
    expect(isNoindexSessionStoryMatch([{ routeId: "/blog/$slug", loaderData: { is_session_article_noindex: true } }])).toBe(true);
    expect(isNoindexSessionStoryMatch([{ routeId: "/blog/$slug", loaderData: { is_session_article_noindex: false } }])).toBe(false);
    expect(isNoindexSessionStoryMatch([{ routeId: "/blog/$slug", loaderData: { is_unenriched_product_article: true } }])).toBe(false);
    expect(isNoindexSessionStoryMatch([{ routeId: "/sessions/$id", loaderData: { is_session_article_noindex: true } }])).toBe(false);
    expect(isNoindexSessionStoryMatch([])).toBe(false);
  });

  it("renders the ad slot on an indexable session story", async () => {
    setArticleRoute({ is_session_article_noindex: false, is_unenriched_product_article: false });
    const { container } = render(<AdSlot slotId={REAL_SLOT} />);
    await waitFor(() => expect(container.querySelector("[data-adslot-state]")).not.toBeNull());
  });

  it("renders no ad slot and no ad unit on a noindex (thin or pending) session story", async () => {
    setArticleRoute({ is_session_article_noindex: true, is_unenriched_product_article: false });
    const { container } = render(<AdSlot slotId={REAL_SLOT} />);
    await settle();
    await settle();
    expect(container.querySelector("[data-adslot-state]")).toBeNull();
    expect(container.querySelector("ins.adsbygoogle")).toBeNull();
    expect(container.innerHTML).toBe("");
  });

  it("keeps the ad slot on an editorial article (non-session) unchanged", async () => {
    setArticleRoute({ is_session_article_noindex: false, is_unenriched_product_article: false });
    const { container } = render(<AdSlot slotId={REAL_SLOT} />);
    await waitFor(() => expect(container.querySelector("[data-adslot-state]")).not.toBeNull());
  });

  it("does not bypass the noindex hide in debug mode", async () => {
    (window as unknown as { __ilwirAdDebug?: boolean }).__ilwirAdDebug = true;
    try {
      setArticleRoute({ is_session_article_noindex: true });
      const { container } = render(<AdSlot slotId={REAL_SLOT} />);
      await settle();
      await settle();
      expect(container.querySelector("ins.adsbygoogle")).toBeNull();
      expect(container.querySelector("[data-adslot-state]")).toBeNull();
    } finally {
      delete (window as unknown as { __ilwirAdDebug?: boolean }).__ilwirAdDebug;
    }
  });
});
