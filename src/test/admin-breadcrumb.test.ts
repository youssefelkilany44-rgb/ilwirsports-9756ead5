/**
 * The admin console has 114 routes and, before this, only a control that left
 * admin entirely. These lock the "up one level" chain so a nested admin page
 * can never again be a dead end.
 */
import { describe, expect, it } from "vitest";
import { buildAdminCrumbs, isOpaqueId } from "@/components/admin/AdminBreadcrumb";

const LABELS = {
  "/admin": "Dashboard",
  "/admin/articles": "Articles",
  "/admin/store": "Store",
  "/admin/store/products": "Products",
};

describe("buildAdminCrumbs", () => {
  it("returns nothing at the admin root — there is nothing above the dashboard", () => {
    expect(buildAdminCrumbs("/admin", LABELS)).toEqual([]);
    expect(buildAdminCrumbs("/admin/", LABELS)).toEqual([]);
  });

  it("always starts the chain at the dashboard", () => {
    const crumbs = buildAdminCrumbs("/admin/articles", LABELS);
    expect(crumbs[0]).toEqual({ path: "/admin", label: "Dashboard" });
  });

  it("gives a one-level page a parent to go back to", () => {
    const crumbs = buildAdminCrumbs("/admin/articles", LABELS);
    expect(crumbs.map((c) => c.path)).toEqual(["/admin", "/admin/articles"]);
  });

  it("walks every ancestor of a deep route, not just the root", () => {
    const crumbs = buildAdminCrumbs("/admin/store/products", LABELS);
    expect(crumbs.map((c) => c.path)).toEqual(["/admin", "/admin/store", "/admin/store/products"]);
    expect(crumbs.map((c) => c.label)).toEqual(["Dashboard", "Store", "Products"]);
  });

  it("labels an unmapped segment readably instead of echoing the slug", () => {
    const crumbs = buildAdminCrumbs("/admin/venue-coverage-reports", LABELS);
    expect(crumbs[1].label).toBe("Venue Coverage Reports");
  });

  it("never shows a raw uuid to a human", () => {
    const crumbs = buildAdminCrumbs("/admin/articles/3f2504e0-4f89-11d3-9a0c-0305e82c3301", LABELS);
    expect(crumbs.at(-1)).toEqual({
      path: "/admin/articles/3f2504e0-4f89-11d3-9a0c-0305e82c3301",
      label: "Detail",
    });
    // The point of the crumb: the id page can get back to the list.
    expect(crumbs.at(-2)!.path).toBe("/admin/articles");
  });

  it("handles a four-deep nested route", () => {
    const crumbs = buildAdminCrumbs("/admin/notifications/campaigns/42", LABELS);
    expect(crumbs.map((c) => c.path)).toEqual([
      "/admin",
      "/admin/notifications",
      "/admin/notifications/campaigns",
      "/admin/notifications/campaigns/42",
    ]);
    expect(crumbs.at(-1)!.label).toBe("Detail");
  });

  it("ignores paths outside admin", () => {
    expect(buildAdminCrumbs("/sessions/abc", LABELS)).toEqual([]);
  });

  it("every crumb path is a real prefix of the current path", () => {
    const path = "/admin/store/products";
    for (const crumb of buildAdminCrumbs(path, LABELS)) {
      expect(path.startsWith(crumb.path)).toBe(true);
    }
  });
});

describe("isOpaqueId", () => {
  it("treats uuids and numeric ids as opaque", () => {
    expect(isOpaqueId("3f2504e0-4f89-11d3-9a0c-0305e82c3301")).toBe(true);
    expect(isOpaqueId("42")).toBe(true);
  });

  it("does not mistake a readable slug for an id", () => {
    expect(isOpaqueId("venue-coverage-reports")).toBe(false);
    expect(isOpaqueId("store")).toBe(false);
    expect(isOpaqueId("payments-health")).toBe(false);
  });
});
