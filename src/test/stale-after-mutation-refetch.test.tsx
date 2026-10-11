/**
 * Phase D v5 (2026-10-11) — "added to bag" toast, then an EMPTY /cart.
 *
 * Root cause: the app-wide React Query default was `refetchOnMount: false`.
 * After an add, `invalidateQueries(["cart"])` refetches only ACTIVE queries;
 * the product page does not observe ["cart"], so the cached (empty) cart was
 * only marked stale. /cart then mounted, showed the stale cache and never
 * refetched. A fresh page load worked, which is why it looked intermittent.
 *
 * This is a CLASS, not a cart bug: any "mutate, then navigate to another
 * screen" flow (session join, league registration, membership) hits it.
 * Storefront, sport prefs, sports catalogue and chats had each opted back in
 * one by one. The fix is at the root: the default refetches a STALE query on
 * mount (TanStack's own default), while staleTime still prevents re-spinning
 * fresh data on tab switches. The cart and checkout always refetch.
 *
 * These tests use the app's REAL client (createAppQueryClient), so changing
 * the default back reproduces the bug here.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
import { render, waitFor, cleanup } from "@testing-library/react";
import React from "react";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createAppQueryClient } from "@/lib/query-client";

afterEach(() => cleanup());

function Screen({ fetcher }: { fetcher: () => Promise<{ items: string[] }> }) {
  const { data } = useQuery({ queryKey: ["cart"], queryFn: fetcher });
  return <div data-testid="count">{data ? data.items.length : "none"}</div>;
}

describe("stale cache after a mutation on another screen", () => {
  it("an invalidated query with no observer refetches when the next screen mounts", async () => {
    const qc = createAppQueryClient();
    // The cart was read earlier (empty) and cached; nothing observes it now.
    qc.setQueryData(["cart"], { items: [] });
    // The add on the product page succeeds and invalidates the inactive key.
    await qc.invalidateQueries({ queryKey: ["cart"] });

    const fetcher = vi.fn(async () => ({ items: ["qa-ramadan-training-plan"] }));
    const { getByTestId } = render(
      <QueryClientProvider client={qc}>
        <Screen fetcher={fetcher} />
      </QueryClientProvider>,
    );
    // Old default: fetcher never called, the screen stays at 0 forever.
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(getByTestId("count").textContent).toBe("1"));
  });

  // NEGATIVE CONTROL: fresh (not invalidated, inside staleTime) data is NOT
  // refetched on mount, so tab switching still does not re-spin.
  it("fresh cached data is not refetched on mount", async () => {
    const qc = createAppQueryClient();
    qc.setQueryData(["cart"], { items: ["x"] });
    const fetcher = vi.fn(async () => ({ items: ["x", "y"] }));
    const { getByTestId } = render(
      <QueryClientProvider client={qc}>
        <Screen fetcher={fetcher} />
      </QueryClientProvider>,
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(fetcher).not.toHaveBeenCalled();
    expect(getByTestId("count").textContent).toBe("1");
  });

  it("the cart and checkout bag queries always refetch on mount (money screens)", () => {
    const read = (p: string) => readFileSync(path.join(process.cwd(), p), "utf8");
    expect(read("src/components/store/Cart.tsx")).toMatch(/queryKey,\s*\n\s*refetchOnMount: "always"/);
    expect(read("src/components/store/Checkout.tsx")).toMatch(/queryKey: cartKey,\s*\n\s*refetchOnMount: "always"/);
  });
});
