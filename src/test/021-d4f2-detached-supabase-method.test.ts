import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * D4-F2 (spec 021 §4) — "7 notification routes crash".
 *
 * The live symptom was an opaque client error on /admin/notifications/monitoring,
 * /campaigns/status and /deep-link-tester:
 *
 *   Cannot read properties of undefined (reading 'rest')
 *
 * Captured from the wire, the server function returned HTTP 200 with
 *   {"result":true,"error":{"message":"Cannot read properties of undefined (reading 'rest')"}}
 * i.e. the failure was SERVER-side and merely re-thrown by the client deserializer.
 *
 * Root cause: assertAdmin() in campaigns.functions.ts and
 * deep-link-test.functions.ts did
 *
 *   const rpc = supabase.rpc;      // detaches the method from its instance
 *   await rpc("has_role", {...});  // this === undefined
 *
 * supabase-js implements SupabaseClient.rpc() as `this.rest.rpc(...)`, so an
 * unbound call throws exactly "reading 'rest'". Every route using that helper
 * died before it ever reached its query — which is why the tables and columns
 * were all present and correct.
 */

/** Minimal stand-in for supabase-js: rpc() needs `this.rest`, exactly like the real client. */
function makeClient() {
  return {
    rest: {
      rpc: (fn: string, args: Record<string, unknown>) => ({ data: { fn, args } }),
    },
    rpc(fn: string, args: Record<string, unknown>) {
      // This is the line that throws when `this` is undefined.
      return this.rest.rpc(fn, args);
    },
  };
}

describe("D4-F2 detached supabase method", () => {
  it("reproduces the production error when the method is extracted unbound", () => {
    const client = makeClient();
    const rpc = client.rpc; // the old assertAdmin shape
    expect(() => rpc("has_role", { _user_id: "u", _role: "admin" })).toThrow(
      /Cannot read properties of undefined \(reading 'rest'\)/,
    );
  });

  it("works when the method is bound to its client, as the fix does", () => {
    const client = makeClient();
    const rpc = client.rpc.bind(client);
    expect(rpc("has_role", { _user_id: "u", _role: "admin" })).toEqual({
      data: { fn: "has_role", args: { _user_id: "u", _role: "admin" } },
    });
  });

  it("no src file copies supabase.rpc without binding it", () => {
    const root = join(process.cwd(), "src", "lib");
    const files = ["campaigns.functions.ts", "deep-link-test.functions.ts"];

    for (const file of files) {
      const source = readFileSync(join(root, file), "utf8");
      // Strip comments so the explanatory prose in the fix cannot satisfy or
      // defeat the assertion.
      const code = source
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/(^|[^:])\/\/.*$/gm, "$1");

      // Any `).rpc;` or `.rpc;` assignment must be followed by .bind(
      const detach = /\.rpc\s*;/.test(code) && !/\.rpc\.bind\(/.test(code);
      expect(detach, `${file} still detaches .rpc without .bind()`).toBe(false);
    }
  });

  it("the reference implementation in product-authority.server.ts keeps the bind", () => {
    const source = readFileSync(
      join(process.cwd(), "src", "lib", "store", "product-authority.server.ts"),
      "utf8",
    );
    expect(source).toMatch(/supabaseAdmin\.rpc\.bind\(supabaseAdmin\)/);
  });
});
