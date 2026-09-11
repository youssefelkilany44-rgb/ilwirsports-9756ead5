import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * `persistImportDraft` takes its client as a parameter. That is the correct
 * shape for a pure server helper — the credential is INJECTED rather than
 * chosen inside the helper — but it is also how a caller credential can slip
 * onto a revoked catalogue table without the catalogue scanner seeing a local
 * binding.
 *
 * The property that matters is not "the helper is exempt". It is:
 *
 *   every production call site passes supabaseAdmin
 *   the helper never constructs its own client
 *   a call site that injects the caller credential is rejected by this gate
 *
 * The catalogue-consumers scan points here. An exemption without this file is a hole.
 */

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      if (entry === "test" || entry === "node_modules") continue;
      walk(path, out);
    } else if (/\.tsx?$/.test(entry)) {
      out.push(path.replace(/\\/g, "/"));
    }
  }
  return out;
}

/**
 * Collect every live call expression to persistImportDraft outside its
 * definition and this gate.
 *
 * IMPORTANT: do not strip block comments with a naive slash-star stripper here.
 * product-import.functions.ts contains the character sequence slash-star inside a
 * string literal; a comment stripper treats that as an open comment and
 * swallows the real call site (measured: stmt hits 0, raw hits 1).
 */
function productionCallSites(): { file: string; line: number; snippet: string }[] {
  const found: { file: string; line: number; snippet: string }[] = [];
  for (const file of walk("src")) {
    if (file === "src/lib/import-draft.server.ts") continue;
    if (file.startsWith("src/test/")) continue;
    const source = readFileSync(file, "utf8");
    let cursor = 0;
    for (;;) {
      const at = source.indexOf("persistImportDraft(", cursor);
      if (at === -1) break;
      cursor = at + "persistImportDraft(".length;
      // Skip the function definition / export itself.
      const before = source.slice(Math.max(0, at - 48), at);
      if (/\b(?:async\s+)?function\s+$/.test(before) || /\bexport\s+(?:async\s+)?function\s+$/.test(before)) {
        continue;
      }
      // Skip full-line comments that merely mention the helper.
      const lineStart = source.lastIndexOf("\n", at) + 1;
      const lineEnd = source.indexOf("\n", at);
      const line = source.slice(lineStart, lineEnd === -1 ? source.length : lineEnd);
      if (line.trimStart().startsWith("//") || line.trimStart().startsWith("*")) continue;
      const end = source.indexOf(")", cursor);
      const args = source.slice(cursor, end === -1 ? cursor + 120 : end);
      found.push({
        file,
        line: source.slice(0, at).split("\n").length,
        snippet: args.replace(/\s+/g, " ").trim(),
      });
    }
  }
  return found;
}

describe("import-draft injection contract", () => {
  it("every production call injects supabaseAdmin as the first argument", () => {
    const sites = productionCallSites();
    expect(sites.length, "expected at least one production importer call site").toBeGreaterThan(0);
    for (const site of sites) {
      expect(
        site.snippet.startsWith("supabaseAdmin"),
        `${site.file}:${site.line} injects a non-service client: ${site.snippet}`,
      ).toBe(true);
    }
  });

  it("the helper never constructs or imports a catalogue client of its own", () => {
    // Line-comment strip only — block-comment stripping is unsafe on this file set
    // (see productionCallSites note about string-literal /* sequences).
    const helper = readFileSync("src/lib/import-draft.server.ts", "utf8")
      .split("\n")
      .map((line) => (line.trim().startsWith("//") ? "" : line))
      .join("\n");
    expect(helper).not.toContain("supabaseAdmin");
    expect(helper).not.toContain("createClient");
    expect(helper).not.toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(helper).not.toContain("SUPABASE_PUBLISHABLE_KEY");
    expect(helper).not.toContain("getPublicStoreClient");
    // The only catalogue touch is through the injected admin parameter.
    expect(helper).toContain('admin.from("products")');
  });

  it("NEGATIVE_CONTROL_CALLER_CREDENTIAL: a caller-client injection is rejected by the same rule", () => {
    // This string is the covering-test evidence the catalogue scanner pins.
    // If a future call site injects `supabase` / context.supabase, it must fail
    // the same startsWith("supabaseAdmin") check the production scan uses.
    const bad = "supabase, userId, requestId, normalized";
    const good = "supabaseAdmin, userId, requestId, normalized";
    expect(bad.startsWith("supabaseAdmin")).toBe(false);
    expect(good.startsWith("supabaseAdmin")).toBe(true);
    // Reconstruct the production rule against a synthetic offender.
    const offenders = [
      { file: "synthetic", line: 1, snippet: bad },
      { file: "synthetic", line: 2, snippet: good },
    ].filter((site) => !site.snippet.startsWith("supabaseAdmin"));
    expect(offenders.map((o) => o.snippet)).toEqual([bad]);
  });

  it("the only production call sites are the staff-gated importer entries", () => {
    const sites = productionCallSites();
    // Admin server fn + the admin-guarded marketplace MCP tool. Nothing else.
    expect([...new Set(sites.map((s) => s.file))].sort()).toEqual([
      "src/lib/mcp/tools/store-import-marketplace-product.ts",
      "src/lib/product-import.functions.ts",
    ]);
    const importer = readFileSync("src/lib/product-import.functions.ts", "utf8");
    // Staff gate remains on both save paths that reach the helper.
    expect(importer).toContain("await assertStoreStaff(userId)");
    expect(importer).toContain("persistImportDraft(supabaseAdmin, userId, requestId, normalized)");
    // The MCP path is admin-gated before it ever reaches the service client.
    const tool = readFileSync("src/lib/mcp/tools/store-import-marketplace-product.ts", "utf8");
    expect(tool).toContain("const guard = await requireAdmin(ctx)");
    expect(tool.indexOf("requireAdmin(ctx)")).toBeLessThan(tool.indexOf("supabaseServiceRole()"));
  });

});
