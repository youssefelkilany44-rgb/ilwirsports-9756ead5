/**
 * Workstream 0 (2026-10-29) — the admin console must not go dead.
 *
 * Two failure modes the owner hit, pinned here as source facts rather than
 * screenshots:
 *
 *  1. Every hover re-ran the staff gate. `/admin` must stay out of the router's
 *     intent preload and must keep its answer long enough that a child
 *     navigation does not re-check.
 *  2. A store tab that points at a route file that does not exist navigates
 *     nowhere. Every tab target is checked against the real route tree.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

const ADMIN_ROUTE = read("src/routes/admin.tsx");
const STORE_ROUTE = read("src/routes/admin.store.tsx");

function routeFiles(): Set<string> {
  const names = readdirSync(path.join(ROOT, "src/routes"));
  return new Set(
    names
      .filter((name) => name.startsWith("admin.") && name.endsWith(".tsx"))
      .map((name) => name.replace(/\.tsx$/, "")),
  );
}

/** `/admin/store/products` → `admin.store.products`; `/admin/orders` → `admin.orders`. */
function routeKey(to: string): string {
  return to.replace(/^\//, "").replace(/\//g, ".");
}

describe("/admin route options", () => {
  it("opts out of intent preload", () => {
    expect(ADMIN_ROUTE).toMatch(/preload:\s*false/);
  });

  it("keeps the gate answer across child navigations", () => {
    expect(ADMIN_ROUTE).toMatch(/staleTime:\s*5\s*\*\s*60_000/);
  });

  it("checks staff through the cached gate, not a bare 8 s race", () => {
    expect(ADMIN_ROUTE).toContain("ensureStaffAccess");
    expect(ADMIN_ROUTE).not.toContain("withTimeout(getStaffRole(), 8_000");
  });

  it("offers a retry instead of a dead end", () => {
    expect(ADMIN_ROUTE).toContain("Try again");
    expect(ADMIN_ROUTE).toMatch(/onClick=\{reset\}/);
  });
});

describe("store tabs", () => {
  const targets = [...STORE_ROUTE.matchAll(/to:\s*"(\/admin\/[^"]+)"/g)].map((m) => m[1]);
  const files = routeFiles();

  it("finds the tab list", () => {
    expect(targets.length).toBeGreaterThanOrEqual(20);
  });

  it("points every tab at a route file that exists", () => {
    const missing = targets.filter((to) => !files.has(routeKey(to)));
    expect(missing).toEqual([]);
  });

  it("gives every tab a distinct target", () => {
    expect(new Set(targets).size).toBe(targets.length);
  });
});
