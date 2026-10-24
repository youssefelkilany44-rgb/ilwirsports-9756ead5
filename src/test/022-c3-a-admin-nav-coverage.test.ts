/**
 * C3-A (2026-10-25) — every admin route is reachable from the admin menu, or is deliberately hidden
 * with a written reason. Owner complaint: "many admin URLs are reachable only by typing the URL".
 *
 * Source-level checks against src/routes/admin.tsx (NAV_SECTIONS and ADMIN_NAV_HIDDEN) and the
 * admin route files. Route paths are derived from file names the way TanStack Router does it
 * (admin.orders_.$id.slip.tsx -> /admin/orders/$id/slip, admin.flex-disputes.index.tsx -> /admin/flex-disputes).
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const SHELL = readFileSync(join(ROOT, "src/routes/admin.tsx"), "utf8");
const ROUTES_DIR = join(ROOT, "src/routes");

function navBlock(): string {
  const start = SHELL.indexOf("const NAV_SECTIONS");
  const end = SHELL.indexOf("\n];", SHELL.indexOf("= [", start));
  return SHELL.slice(start, end);
}

function hiddenBlock(): string {
  const start = SHELL.indexOf("const ADMIN_NAV_HIDDEN");
  const end = SHELL.indexOf("\n};", start);
  return SHELL.slice(start, end);
}

const NAV_TO = [...navBlock().matchAll(/to:\s*"([^"]+)"/g)].map((m) => m[1]);
const HIDDEN = [...hiddenBlock().matchAll(/"(\/admin[^"]*)":\s*"([^"]*)"/g)].map((m) => ({
  path: m[1],
  reason: m[2],
}));
const SECTION_PURPOSES = [...navBlock().matchAll(/purpose:\s*"([^"]*)"/g)].map((m) => m[1]);
const SECTION_LABELS = [...navBlock().matchAll(/^\s{4}label:\s*"([^"]+)"/gm)].map((m) => m[1]);

function routePathOf(file: string): string {
  let base = file.replace(/\.tsx$/, "");
  if (base === "admin") return "/admin";
  base = base.replace(/^admin\./, "").replace(/\.index$/, "").replace(/^index$/, "");
  return base === "" ? "/admin" : "/admin/" + base.split(".").join("/").replace(/_(?=\/|$)/g, "");
}

const ADMIN_ROUTE_FILES = readdirSync(ROUTES_DIR).filter((f) => /^admin([.].*)?\.tsx$/.test(f));
const ROUTE_PATHS = ADMIN_ROUTE_FILES.map((file) => ({ file, path: routePathOf(file) }));
const KNOWN_PATHS = new Set(ROUTE_PATHS.map((r) => r.path));

describe("admin navigation: every admin route is reachable from the menu or deliberately hidden", () => {
  it("parses a real menu (every section, every item) so the checks below are not vacuous", () => {
    expect(SECTION_LABELS.length).toBeGreaterThanOrEqual(8);
    expect(NAV_TO.length).toBeGreaterThan(90);
    expect(ADMIN_ROUTE_FILES.length).toBeGreaterThan(120);
  });

  it("every admin route file is linked from the menu or listed in ADMIN_NAV_HIDDEN", () => {
    const menu = new Set(NAV_TO);
    const hidden = new Set(HIDDEN.map((h) => h.path));
    const missing = ROUTE_PATHS.filter((r) => !menu.has(r.path) && !hidden.has(r.path)).map((r) => `${r.file} -> ${r.path}`);
    expect(missing).toEqual([]);
  });

  it("every menu entry points at a real admin route (no dead menu link)", () => {
    const dead = NAV_TO.filter((p) => !KNOWN_PATHS.has(p));
    expect(dead).toEqual([]);
  });

  it("no menu path appears twice (one place per screen)", () => {
    const seen = new Set<string>();
    const dupes = NAV_TO.filter((p) => (seen.has(p) ? true : (seen.add(p), false)));
    expect(dupes).toEqual([]);
  });

  it("every hidden entry has a written reason and a real route file, and is not also in the menu", () => {
    const menu = new Set(NAV_TO);
    for (const h of HIDDEN) {
      expect(h.reason.trim().length, `reason for ${h.path}`).toBeGreaterThan(10);
      expect(KNOWN_PATHS.has(h.path), `route file for hidden ${h.path}`).toBe(true);
      expect(menu.has(h.path), `${h.path} is both hidden and in the menu`).toBe(false);
    }
  });

  it("the audit gaps are now in the menu (flex disputes, competitions, clubs, reviews, promo codes, payouts)", () => {
    for (const p of [
      "/admin/flex-disputes",
      "/admin/competitions",
      "/admin/competitions/new",
      "/admin/clubs",
      "/admin/reviews",
      "/admin/promo-codes",
      "/admin/payouts",
    ]) {
      expect(NAV_TO, p).toContain(p);
    }
  });
});

describe("admin navigation: each hidden reason is checked against the page that really opens the route", () => {
  it("a route the reason says sits on the Store hub is a tab on admin.store.tsx", () => {
    const hub = readFileSync(join(ROOT, "src/routes/admin.store.tsx"), "utf8");
    const hubHidden = HIDDEN.filter((h) => h.reason.includes("Store hub"));
    expect(hubHidden.length).toBeGreaterThanOrEqual(5);
    for (const h of hubHidden) expect(hub, `Store hub tab ${h.path}`).toContain(`"${h.path}"`);
  });

  it("a product audit-events page is opened from a row on the Audit trail", () => {
    const trail = readFileSync(join(ROOT, "src/routes/admin.store.audit-trail.tsx"), "utf8");
    expect(trail).toContain('to="/admin/store/audit-events/$productId"');
  });

  it("the legacy /admin/audit route is a redirect to /admin/audit-log", () => {
    const legacy = readFileSync(join(ROOT, "src/routes/admin.audit.tsx"), "utf8");
    expect(legacy).toContain('redirect({ to: "/admin/audit-log"');
  });
});

describe("admin navigation: sections are categorised with one purpose line each", () => {
  it("every section has a label and a one-line purpose (one sentence, under 120 characters)", () => {
    expect(SECTION_PURPOSES).toHaveLength(SECTION_LABELS.length);
    for (const [i, purpose] of SECTION_PURPOSES.entries()) {
      expect(purpose.trim().length, `purpose for ${SECTION_LABELS[i]}`).toBeGreaterThan(20);
      expect(purpose.length, `purpose for ${SECTION_LABELS[i]}`).toBeLessThan(120);
      expect(purpose.includes("\n"), `one line for ${SECTION_LABELS[i]}`).toBe(false);
    }
  });

  it("the sections follow the owner's categories (Store and Payments are separate)", () => {
    expect(SECTION_LABELS).toEqual(
      expect.arrayContaining(["Overview", "Store", "Payments", "Content", "Community", "Members", "Growth", "Ops"]),
    );
  });

  it("the sidebar renders each section's purpose under its label", () => {
    expect(SHELL).toContain("{section.purpose}");
  });
});
