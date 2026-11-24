import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  defaultStoreNavigation,
  projectStoreNavigation,
  filterStoreNavigation,
  navigationTarget,
  navigationLinks,
  STORE_NAVIGATION_SLUG,
} from "@/lib/store/store-navigation";
import { visualDocumentSchema, newNode } from "@/lib/store/visual-page";
import { StoreNavigationRenderer } from "@/components/store/StoreNavigation";
vi.mock("@/lib/store/store-navigation.functions", () => ({
  getStoreNavigationSnapshotFn: vi.fn(),
}));
describe("released store header and footer navigation", () => {
  it("uses the existing versioned document and retains link order", () => {
    const n = projectStoreNavigation(defaultStoreNavigation());
    expect(n.header.map((v) => v.label)).toEqual(["Shop", "Articles"]);
    expect(n.footer.map((v) => v.label)).toEqual(["Privacy", "Terms"]);
    expect(navigationLinks(n)).toHaveLength(4);
  });
  it("filters hidden nodes and conflicting viewport groups, and never accepts private destinations", () => {
    const doc = defaultStoreNavigation(),
      header = doc.nodes[0];
    const group = newNode("group", header.id);
    group.settings.heading = "Group";
    group.visible = "mobile";
    const link = newNode("button", group.id);
    link.settings.label = "Private on mobile";
    link.settings.href = "/blog";
    link.visible = "desktop";
    const nav = projectStoreNavigation(
      visualDocumentSchema.parse({ ...doc, nodes: [...doc.nodes, group, link] }),
    );
    expect(navigationLinks(nav)).toHaveLength(4);
    for (const url of [
      "/admin/store",
      "/checkout?token=secret",
      "/product/qa-test",
      "https://evil.test",
      "/pages/" + STORE_NAVIGATION_SLUG,
    ])
      expect(navigationTarget(url)).toBeNull();
  });
  it("rejects ordinary sections, duplicate placements and unsupported nested blocks", () => {
    const doc = defaultStoreNavigation();
    expect(() =>
      projectStoreNavigation({ ...doc, nodes: [...doc.nodes, newNode("rich_text", null)] }),
    ).toThrow();
    const roots = doc.nodes.filter((n) => n.parentId === null);
    roots[1].settings.navigationPlacement = "header";
    expect(() => projectStoreNavigation(doc)).toThrow();
  });
  it("filters stale/ineligible destinations and gives non-navigable draft preview", () => {
    const doc = defaultStoreNavigation();
    doc.nodes[1].visible = "mobile";
    const nav = projectStoreNavigation(doc);
    const released = filterStoreNavigation(nav, new Set(["/store", "/terms"]));
    expect(navigationLinks(released).map((l) => l.href)).toEqual(["/store", "/terms"]);
    expect(
      renderToStaticMarkup(<StoreNavigationRenderer navigation={released} placement="header" />),
    ).toContain('href="/store"');
    expect(
      renderToStaticMarkup(
        <StoreNavigationRenderer navigation={nav} placement="header" preview viewport="desktop" />,
      ),
    ).not.toContain("Shop");
    expect(
      renderToStaticMarkup(
        <StoreNavigationRenderer navigation={nav} placement="header" preview viewport="mobile" />,
      ),
    ).not.toContain("href=");
  });
});
