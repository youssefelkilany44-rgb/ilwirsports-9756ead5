import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { hydrateRoot, type Root } from "react-dom/client";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/store/store-navigation.functions", () => ({ getStoreNavigationSnapshotFn: read }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
import { StoreNavigation, StoreNavigationRenderer } from "@/components/store/StoreNavigation";
import {
  defaultStoreNavigation,
  projectStoreNavigation,
  type StoreNavigationSnapshot,
} from "@/lib/store/store-navigation";
import { newNode } from "@/lib/store/visual-page";
let root: Root | undefined;
const clients: QueryClient[] = [];
function client() {
  const value = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(value);
  return value;
}
function snapshot(): StoreNavigationSnapshot {
  return {
    revision: 7,
    navigation: projectStoreNavigation(defaultStoreNavigation()),
    checkedAt: Date.now(),
  };
}
afterEach(async () => {
  if (root) {
    await act(async () => root!.unmount());
    root = undefined;
  }
  cleanup();
  clients.splice(0).forEach((c) => c.clear());
  vi.useRealTimers();
  read.mockReset();
});
describe("released navigation server rendering and hydration", () => {
  it("renders links in server HTML and hydrates the identical release", async () => {
    const data = snapshot(),
      qc = client();
    const tree = (
      <QueryClientProvider client={qc}>
        <StoreNavigation placement="header" initialNavigation={data} />
        <StoreNavigation placement="footer" initialNavigation={data} />
      </QueryClientProvider>
    );
    const html = renderToString(tree);
    expect(html).toContain('href="/store"');
    expect(html).toContain('href="/terms"');
    expect(read).not.toHaveBeenCalled();
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const mismatch = vi.fn();
    await act(async () => {
      root = hydrateRoot(container, tree, { onRecoverableError: mismatch });
    });
    expect(mismatch).not.toHaveBeenCalled();
    expect(container.innerHTML).toBe(html);
    expect(read).not.toHaveBeenCalled();
    await act(async () => root!.unmount());
    root = undefined;
    container.remove();
  });
  it("does not resurrect a stale cached menu over a fresh loader snapshot", () => {
    const qc = client();
    qc.setQueryData(["store-released-navigation"], snapshot());
    const data = { ...snapshot(), navigation: { header: [], footer: [] } };
    const html = renderToString(
      <QueryClientProvider client={qc}>
        <StoreNavigation placement="header" initialNavigation={data} />
      </QueryClientProvider>,
    );
    expect(html).not.toContain('href="/store"');
  });
  it("removes a withdrawn destination on revalidation at the same menu revision", async () => {
    const data = snapshot(),
      qc = client();
    read.mockResolvedValue({
      ...data,
      checkedAt: data.checkedAt + 1,
      navigation: { header: [], footer: [] },
    });
    render(
      <QueryClientProvider client={qc}>
        <StoreNavigation placement="header" initialNavigation={data} />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("link", { name: "Shop" })).toBeTruthy();
    await act(async () => {
      await qc.invalidateQueries({ queryKey: ["store-released-navigation"] });
    });
    await waitFor(() => expect(screen.queryByRole("link", { name: "Shop" })).toBeNull());
  });
  it("expires links while a refresh hangs instead of keeping stale destinations", async () => {
    vi.useFakeTimers();
    read.mockImplementation(() => new Promise(() => {}));
    const qc = client();
    render(
      <QueryClientProvider client={qc}>
        <StoreNavigation placement="header" initialNavigation={snapshot()} />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("link", { name: "Shop" })).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_001);
    });
    expect(screen.queryByRole("link", { name: "Shop" })).toBeNull();
  });
  it("expires within thirty seconds even when the server clock is an hour ahead", async () => {
    vi.useFakeTimers();
    read.mockImplementation(() => new Promise(() => {}));
    const data = { ...snapshot(), checkedAt: Date.now() + 3_600_000 };
    render(
      <QueryClientProvider client={client()}>
        <StoreNavigation placement="header" initialNavigation={data} />
      </QueryClientProvider>,
    );
    expect(screen.getByRole("link", { name: "Shop" })).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_001);
    });
    expect(screen.queryByRole("link", { name: "Shop" })).toBeNull();
  });
  it("omits groups with no links at the preview viewport and hides their public shell", () => {
    const doc = defaultStoreNavigation(),
      group = newNode("group", doc.nodes[0].id),
      link = newNode("button", group.id);
    group.settings.heading = "Desktop resources";
    link.settings.label = "Read articles";
    link.settings.href = "/blog";
    link.visible = "desktop";
    doc.nodes.push(group, link);
    const navigation = projectStoreNavigation(doc);
    const mobile = renderToString(
      <StoreNavigationRenderer
        navigation={navigation}
        placement="header"
        preview
        viewport="mobile"
      />,
    );
    expect(mobile).not.toContain("Desktop resources");
    const html = renderToString(
      <StoreNavigationRenderer navigation={navigation} placement="header" />,
    );
    expect(html).toMatch(/class="[^"]*hidden md:block"[^>]*><details/);
  });
});
