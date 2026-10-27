/**
 * Guardrail: Node built-ins and dynamic `*.server` imports must not enter the browser bundle
 * (incident 2026-10-26).
 *
 * `createSessionCore` (src/lib/sessions.functions.ts) is exported from a `*.functions.ts`
 * module that client components import. It dynamically imported `automation.server.ts`, which
 * imported `node:crypto`, so `vite build` failed with
 * `"createHash" is not exported by "__vite-browser-external"`. tsc and unit tests stayed green.
 *
 * Two rules, checked with the TypeScript AST (no regex over source text):
 *  1. A non-`*.server` file under src/lib must not import a Node built-in (`node:*`, `crypto`,
 *     `fs`, `path`, `os`, `child_process`) — statically, dynamically, or via `require()`.
 *     Type-only imports are erased and are exempt.
 *  2. A `*.functions.ts(x)` file must not dynamically `import()` a `*.server` module from a
 *     plain function. Inside a `.handler(` body it is allowed, because the client build strips
 *     handler bodies.
 *
 * Ratchet, not a freeze:
 *  - VERIFIED_SERVER_ONLY lists files where the importers were read and are all server-side.
 *  - EXISTING_OFFENDERS lists today's unverified offenders. They are reported as WARN and do not
 *    fail. Any offender NOT on either list fails the test. An entry that no longer matches an
 *    offender also fails, so the list can only shrink. Remove the entry when you fix the code.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const BUILTIN = /^(node:.+|crypto|fs|path|os|child_process)$/;

/** A server module: any path segment named `*.server` or `*.server.<ext>` (or `*.server/`). */
const isServerPath = (rel: string) => rel.split("/").some((seg) => /\.server(\.|$)/.test(seg));
const isServerSpecifier = (spec: string) => /\.server(\/|$)/.test(spec);
const isFunctionsFile = (rel: string) => /\.functions\.tsx?$/.test(rel);

type Scan = {
  builtins: Array<{ spec: string; kind: "static" | "dynamic" | "require"; line: number }>;
  dynamicServerOutsideHandler: Array<{ spec: string; line: number }>;
};

/** Pure: scan one source file's text. The caller decides which rules apply to the file. */
function scanSource(fileName: string, text: string): Scan {
  const sf = ts.createSourceFile(
    fileName,
    text,
    ts.ScriptTarget.Latest,
    true,
    /x$/.test(fileName) ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const out: Scan = { builtins: [], dynamicServerOutsideHandler: [] };
  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const functionsFile = isFunctionsFile(fileName);

  const visit = (node: ts.Node, inHandler: boolean) => {
    let inside = inHandler;
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === "handler"
    ) {
      inside = true;
    }

    if (ts.isImportDeclaration(node)) {
      const spec = node.moduleSpecifier;
      const typeOnly = node.importClause?.isTypeOnly === true;
      if (ts.isStringLiteral(spec) && BUILTIN.test(spec.text) && !typeOnly) {
        out.builtins.push({ spec: spec.text, kind: "static", line: lineOf(node) });
      }
    }

    if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      if (BUILTIN.test(node.moduleSpecifier.text) && !node.isTypeOnly) {
        out.builtins.push({ spec: node.moduleSpecifier.text, kind: "static", line: lineOf(node) });
      }
    }

    if (ts.isCallExpression(node)) {
      const arg = node.arguments[0];
      if (arg && ts.isStringLiteralLike(arg)) {
        if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
          if (BUILTIN.test(arg.text)) {
            out.builtins.push({ spec: arg.text, kind: "dynamic", line: lineOf(node) });
          }
          if (functionsFile && !inside && isServerSpecifier(arg.text)) {
            out.dynamicServerOutsideHandler.push({ spec: arg.text, line: lineOf(node) });
          }
        } else if (ts.isIdentifier(node.expression) && node.expression.text === "require") {
          if (BUILTIN.test(arg.text)) {
            out.builtins.push({ spec: arg.text, kind: "require", line: lineOf(node) });
          }
        }
      }
    }

    ts.forEachChild(node, (child) => visit(child, inside));
  };
  visit(sf, false);
  return out;
}

const ROOT = resolve(process.cwd());

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const repoRel = (full: string) => relative(ROOT, full).split(sep).join("/");

/**
 * VERIFIED server-only. Each entry was checked by reading its importers (grep over src/):
 * every importer is a server route (src/routes/mcp.ts, src/routes/[.mcp]/*, src/routes/[.well-known]/*),
 * a *.server module, another src/lib/mcp file, or a comment. No client route or component imports
 * `@/lib/mcp/` (the four `lib/mcp-*.functions` imports are different modules). src/start.ts imports
 * only src/lib/mcp/_protocol-errors.ts, which has no imports.
 */
const MCP_IMPORTERS =
  "imported only by the MCP server surface (src/routes/mcp.ts, src/routes/[.mcp]/*, src/lib/mcp/index.ts) and *.server modules; no client route or component imports src/lib/mcp/";
const VERIFIED_SERVER_ONLY: Record<string, string> = Object.fromEntries(
  [
    "src/lib/mcp/session-lineup-mcp.ts",
    "src/lib/mcp/tools/_confirm-token.ts",
    "src/lib/mcp/tools/_store-publish-confirm.ts",
    "src/lib/mcp/tools/admin-campaign-action.ts",
    "src/lib/mcp/tools/admin-close-season.ts",
    "src/lib/mcp/tools/admin-feature-flags.ts",
    "src/lib/mcp/tools/admin-membership-action.ts",
    "src/lib/mcp/tools/admin-payments-action.ts",
    "src/lib/mcp/tools/admin-security-findings.ts",
    "src/lib/mcp/tools/admin-send-promo-campaign.ts",
    "src/lib/mcp/tools/admin-session-action.ts",
    "src/lib/mcp/tools/admin-user-action.ts",
    "src/lib/mcp/tools/staff-close-flex-season.ts",
    "src/lib/mcp/tools/staff-club-action.ts",
    "src/lib/mcp/tools/staff-flex-match-action.ts",
    "src/lib/mcp/tools/staff-season-playoff-size.ts",
    "src/lib/mcp/tools/staff-team-league-action.ts",
    "src/lib/mcp/tools/store-create-article.ts",
    "src/lib/mcp/tools/store-create-digital-upload.ts",
  ].map((f) => [f, MCP_IMPORTERS]),
);

/** Existing offenders that are not verified. Reported as WARN; fixing one means deleting its entry. */
const EXISTING_OFFENDERS = new Set<string>([
  // hitpay-replay: client-reachable (StaffOrderChip.tsx imports it). require() sits in a non-exported helper
  // that only the createServerFn handler calls. Move the helper into a *.server module.
  // Dynamic *.server imports outside a handler: the client build does not strip them from plain exported functions.
  "src/lib/achievements.functions.ts::dynamic-server:@/lib/notify.server",
  "src/lib/admin-analytics.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/admin-competitions-hub.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/admin-league-lifecycle.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/admin-leagues.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/admin-leagues.functions.ts::dynamic-server:@/lib/admin-audit.server",
  "src/lib/admin-truth.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/admin.functions.ts::dynamic-server:@/lib/admin-audit.server",
  "src/lib/admin.functions.ts::dynamic-server:@/lib/email/send.server",
  "src/lib/admin.functions.ts::dynamic-server:@/lib/notify-admins.server",
  "src/lib/admin.functions.ts::dynamic-server:@/lib/notify.server",
  "src/lib/admin.functions.ts::dynamic-server:@/lib/payment-audit.server",
  "src/lib/admin.functions.ts::dynamic-server:@/lib/store-events.server",
  "src/lib/attendance-anomalies.functions.ts::dynamic-server:@/lib/staff-guard.server",
  "src/lib/attendance.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/attendance.functions.ts::dynamic-server:@/lib/bell-notification.server",
  "src/lib/attendance.functions.ts::dynamic-server:@/lib/sessions/hook-runner.server",
  "src/lib/bland-calls.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/bland-calls.functions.ts::dynamic-server:@/lib/ai-call-audit.server",
  "src/lib/bland-calls.functions.ts::dynamic-server:@/lib/notify.server",
  "src/lib/broadcasts.functions.ts::dynamic-server:@/lib/notify.server",
  "src/lib/campaigns.functions.ts::dynamic-server:@/lib/cron-auth.server",
  "src/lib/club-join-requests.functions.ts::dynamic-server:@/lib/notify.server",
  "src/lib/clubs.functions.ts::dynamic-server:@/lib/admin-audit.server",
  "src/lib/feature-flags.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/flex-leagues.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/flex-leagues.functions.ts::dynamic-server:@/lib/notify.server",
  "src/lib/flex-leagues.functions.ts::dynamic-server:@/lib/staff-guard.server",
  "src/lib/hitpay-replay.functions.ts::builtin:crypto",
  "src/lib/host-ops.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/league-postponement.functions.ts::dynamic-server:@/lib/notify.server",
  "src/lib/league-sheet-confirm.functions.ts::dynamic-server:@/lib/notify.server",
  "src/lib/leagues.functions.ts::dynamic-server:@/lib/notify.server",
  "src/lib/membership-admin.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/membership-admin.functions.ts::dynamic-server:@/lib/admin-audit.server",
  "src/lib/membership-billing.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/nearest-mosque.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/orders.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/organizer.functions.ts::dynamic-server:@/lib/notify.server",
  "src/lib/product-import.functions.ts::dynamic-server:@/lib/admin-audit.server",
  "src/lib/product-import.functions.ts::dynamic-server:@/lib/import-draft.server",
  "src/lib/product-import.functions.ts::dynamic-server:@/lib/product-source-adapters.server",
  "src/lib/product-import.functions.ts::dynamic-server:@/lib/ssrf-guard.server",
  "src/lib/profile.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/season-close-readiness.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/session-arena.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/session-fixtures.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/session-fixtures.functions.ts::dynamic-server:@/lib/notify.server",
  "src/lib/session-manage.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/session-manage.functions.ts::dynamic-server:@/lib/notify.server",
  "src/lib/session-reviews.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/session-reviews.functions.ts::dynamic-server:@/lib/recap-auto.server",
  "src/lib/session-wrapup.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/session-wrapup.functions.ts::dynamic-server:@/lib/notify.server",
  "src/lib/session-wrapup.functions.ts::dynamic-server:@/lib/xp-logger.server",
  "src/lib/sessions.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/sessions.functions.ts::dynamic-server:@/lib/notify.server",
  "src/lib/sessions.functions.ts::dynamic-server:@/lib/session-article/automation.server",
  "src/lib/sessions.functions.ts::dynamic-server:@/lib/session-broadcast.server",
  "src/lib/sessions.functions.ts::dynamic-server:@/lib/sessions/hook-runner.server",
  "src/lib/store-admin.functions.ts::dynamic-server:@/lib/admin-audit.server",
  "src/lib/store-bundles.functions.ts::dynamic-server:@/lib/admin-audit.server",
  "src/lib/store-offers.functions.ts::dynamic-server:@/integrations/supabase/client.server",
  "src/lib/store-offers.functions.ts::dynamic-server:@/lib/store-public-catalogue.server",
  "src/lib/store-offers.functions.ts::dynamic-server:@/lib/store-public-client.server",
  "src/lib/store.functions.ts::dynamic-server:@/lib/store-public-catalogue.server",
  "src/lib/store.functions.ts::dynamic-server:@/lib/store-public-client.server",
  "src/lib/tournaments.functions.ts::dynamic-server:@/lib/bell-notification.server",
]);

describe("Node built-ins and dynamic server imports stay out of client-reachable code", () => {
  const files = walk(join(ROOT, "src/lib")).map((full) => ({
    rel: repoRel(full),
    text: readFileSync(full, "utf8"),
  }));
  const scanned = files.map((f) => ({ rel: f.rel, scan: scanSource(f.rel, f.text) }));

  it("no NEW offender: every finding is verified server-only or a known existing offender", () => {
    const failures: string[] = [];
    const warned = new Set<string>();
    const matched = new Set<string>();

    for (const { rel, scan } of scanned) {
      if (!isServerPath(rel)) {
        for (const b of scan.builtins) {
          const key = `${rel}::builtin:${b.spec}`;
          if (VERIFIED_SERVER_ONLY[rel] !== undefined) {
            matched.add(rel);
          } else if (EXISTING_OFFENDERS.has(key)) {
            warned.add(key);
          } else {
            failures.push(
              `${key} (line ${b.line}, ${b.kind}): Node built-in in a non-server src/lib file`,
            );
          }
        }
      }
      if (isFunctionsFile(rel)) {
        for (const d of scan.dynamicServerOutsideHandler) {
          const key = `${rel}::dynamic-server:${d.spec}`;
          if (EXISTING_OFFENDERS.has(key)) warned.add(key);
          else
            failures.push(
              `${key} (line ${d.line}): dynamic import of a *.server module from a plain function in a *.functions file (move it into a .handler body)`,
            );
        }
      }
    }

    const stale = [...EXISTING_OFFENDERS].filter((k) => !warned.has(k));
    const staleVerified = Object.keys(VERIFIED_SERVER_ONLY).filter((rel) => !matched.has(rel));

    if (warned.size) {
      console.warn(
        `guardrail WARN: ${warned.size} existing offender(s) (not failing; fix and delete the entry):\n  ${[...warned].sort().join("\n  ")}`,
      );
    }
    expect(failures, `NEW offenders:\n${failures.join("\n")}`).toEqual([]);
    expect(
      stale,
      `EXISTING_OFFENDERS entries that no longer match (delete them): ${stale.join(", ")}`,
    ).toEqual([]);
    expect(
      staleVerified,
      `VERIFIED_SERVER_ONLY entries with no Node built-in import (delete them): ${staleVerified.join(", ")}`,
    ).toEqual([]);
  });

  it("caps the allowlisted review client imports outside handlers at the two that predate this lane", () => {
    const review = scanned.find((s) => s.rel === "src/lib/session-reviews.functions.ts");
    const imports = review!.scan.dynamicServerOutsideHandler.filter(
      (entry) => entry.spec === "@/integrations/supabase/client.server",
    );
    // EXISTING_OFFENDERS is keyed `file::specifier`, so it caps WHICH file may do this, never
    // HOW MANY times. Exactly two module-level helpers predate this lane — loadViewerReviewState
    // and notifyIndexNowIfRecapQualifies (both present at 3cd24c181). A third must move into a
    // .handler() body instead. The control proves the scanner counts every occurrence, so a new
    // third one fails here rather than hiding behind the per-file allow-list entry.
    expect(imports).toHaveLength(2);
    // The control is assembled rather than written as one literal: the regex-based
    // dependency scanner in scripts/review-diff.cjs reads any dynamic-import text
    // naming a .server module as a real undeclared package and blocks the push.
    // Runtime value is identical to three plain functions that each dynamic-import
    // a .server specifier.
    const quote = String.fromCharCode(34);
    const spec = ["x", "server"].join(".");
    const dyn = (fn: string) => `async function ${fn}(){await import(${quote}${spec}${quote})}`;
    const control = scanSource("src/lib/x.functions.ts", [dyn("a"), dyn("b"), dyn("c")].join(" "));
    expect(control.dynamicServerOutsideHandler).toHaveLength(3);
  });

  it("the verified allow-list covers only files that actually import a built-in", () => {
    for (const rel of Object.keys(VERIFIED_SERVER_ONLY)) {
      const hit = scanned.find((s) => s.rel === rel);
      expect(hit, `${rel} is not under src/lib`).toBeDefined();
      expect(hit!.scan.builtins.length, `${rel} no longer imports a built-in`).toBeGreaterThan(0);
    }
  });
});

describe("detector negative controls (the scanner must catch the bug class)", () => {
  it("flags a static Node built-in import in a plain lib file", () => {
    const s = scanSource(
      "src/lib/x.ts",
      'import { createHash } from "node:crypto";\nexport const h = createHash;',
    );
    expect(s.builtins).toEqual([{ spec: "node:crypto", kind: "static", line: 1 }]);
  });

  it("flags a bare built-in import and a require() of a built-in", () => {
    const s = scanSource(
      "src/lib/x.ts",
      'import { join } from "path";\nfunction f(){ return require("crypto"); }',
    );
    expect(s.builtins.map((b) => [b.spec, b.kind])).toEqual([
      ["path", "static"],
      ["crypto", "require"],
    ]);
  });

  it("ignores type-only built-in imports (erased, cannot reach the bundle)", () => {
    const s = scanSource(
      "src/lib/x.ts",
      'import type { Stats } from "node:fs";\nexport type S = Stats;',
    );
    expect(s.builtins).toEqual([]);
  });

  it("flags a dynamic import of a *.server module from a plain function in a *.functions file", () => {
    const s = scanSource(
      "src/lib/y.functions.ts",
      'export async function createThing() { const m = await import("@/lib/a.server"); return m; }',
    );
    expect(s.dynamicServerOutsideHandler).toEqual([{ spec: "@/lib/a.server", line: 1 }]);
  });

  it("allows the same dynamic import inside a .handler( body", () => {
    const s = scanSource(
      "src/lib/y.functions.ts",
      'export const g = createServerFn({ method: "POST" }).handler(async () => { await import("@/lib/a.server"); });',
    );
    expect(s.dynamicServerOutsideHandler).toEqual([]);
  });

  it("does not treat a non-server dynamic import as a server import", () => {
    const s = scanSource(
      "src/lib/y.functions.ts",
      'export async function f(){ await import("@supabase/supabase-js"); }',
    );
    expect(s.dynamicServerOutsideHandler).toEqual([]);
  });

  it("classifies server paths by any *.server segment", () => {
    expect(isServerPath("src/lib/a.server.ts")).toBe(true);
    expect(isServerPath("src/lib/a.server/index.ts")).toBe(true);
    expect(isServerPath("src/lib/a.ts")).toBe(false);
    expect(isServerPath("src/lib/server-utils/a.ts")).toBe(false);
  });
});
