/**
 * 026 / T042 — every admin route that reads data must render a failure.
 *
 * The owner's report was "the page doesn't reload, the sub-tabs feel dead". One
 * cause was the staff gate (fixed separately). The other is a page whose query
 * fails and then renders nothing: an empty table reads as "no orders", not as
 * "the read failed", so the operator taps around looking for a page that works.
 *
 * The rule pinned here: a route file that calls `useQuery(` must also reference
 * an error branch — `error`, `isError`, `StoreAdminSurfaceState`, or a route
 * `errorComponent`. Routes that only mutate are not in scope.
 *
 * This is a source sweep, not a render test. The behavioural half lives in
 * `026-admin-surface-state.test.tsx`, which drives the shared component.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROUTES = path.join(process.cwd(), "src/routes");

const ERROR_BRANCH = /\berror\b|isError|StoreAdminSurfaceState|errorComponent/;

function adminRoutes(): string[] {
  return readdirSync(ROUTES)
    .filter((name) => name.startsWith("admin") && name.endsWith(".tsx"))
    .sort();
}

function source(name: string): string {
  return readFileSync(path.join(ROUTES, name), "utf8");
}

describe("admin route error states (T042)", () => {
  const routes = adminRoutes();
  const dataRoutes = routes.filter((name) => source(name).includes("useQuery("));

  it("has an admin surface to sweep", () => {
    expect(routes.length).toBeGreaterThan(100);
    expect(dataRoutes.length).toBeGreaterThan(20);
  });

  it("renders an error branch in every route that reads data", () => {
    const missing = dataRoutes.filter((name) => !ERROR_BRANCH.test(source(name)));
    expect(missing).toEqual([]);
  });

  it("keeps the layout boundary that catches everything else", () => {
    const layout = source("admin.tsx");
    expect(layout).toContain("errorComponent");
    expect(layout).toContain("Try again");
  });

  it("covers the surfaces the owner named", () => {
    const named = [
      "admin.orders.tsx",
      "admin.funnel.tsx",
      "admin.store.analytics.tsx",
      "admin.analytics.tsx",
      "admin.store.tsx",
    ];
    for (const name of named) {
      const text = source(name);
      expect(text, `${name} reads data`).toContain("useQuery(");
      expect(ERROR_BRANCH.test(text), `${name} must render a failure`).toBe(true);
      expect(/refetch|onRetry|reset/.test(text), `${name} must offer a retry`).toBe(true);
    }
  });
});
