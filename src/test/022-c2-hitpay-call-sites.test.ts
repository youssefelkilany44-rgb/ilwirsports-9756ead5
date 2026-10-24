/**
 * C2-05 · every HitPay call site resolves through the ONE runtime resolver.
 *
 * Source-level guard (comments stripped). The behaviour itself is proven in 022-c2-hitpay-runtime and
 * 022-c2-hitpay-webhook-salts; this file proves no payment path still reads the env directly.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

/** Source with block and line comments removed, so a pin cannot pass on a comment. */
function code(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((line) => line.replace(/(^|[^:"'`])\/\/.*$/, "$1"))
    .join("\n");
}

/** Each payment path and the resolver names it must import. */
const CALL_SITES: Array<[string, string[]]> = [
  ["src/lib/commerce-payment.server.ts", ["resolveHitpayRuntime"]],
  ["src/lib/entry-checkout.server.ts", ["resolveHitpayRuntime"]],
  ["src/lib/flex-leagues.functions.ts", ["resolveHitpayRuntime"]],
  ["src/lib/club-fees.functions.ts", ["resolveHitpayRuntime"]],
  ["src/lib/membership-billing.functions.ts", ["resolveHitpayRuntime", "resolveHitpayCurrentMode"]],
  ["src/lib/commerce-order.server.ts", ["resolveHitpayCurrentMode"]],
  ["src/lib/refund/refund-order.ts", ["resolveHitpayRuntime"]],
  [
    "src/routes/api.public.webhooks.hitpay.ts",
    ["resolveWebhookSaltCandidates", "resolveEventWebhookSaltCandidates", "resolveHitpayCurrentMode"],
  ],
  ["src/lib/hitpay-replay.functions.ts", ["resolveWebhookSaltCandidates"]],
  ["src/lib/store-admin.functions.ts", ["resolveHitpayCurrentMode", "resolveHitpayRuntime"]],
  ["src/lib/mcp/tools/admin-payments-health.ts", ["resolveHitpayCurrentMode", "resolveHitpayRuntime"]],
];

/** Env-only readers. None of them may appear in a payment path after comments are stripped. */
const ENV_ONLY_READERS = [
  "resolveHitpayMode(",
  "assertHitpayReady(",
  "resolveWebhookSalts(",
  "resolveEventWebhookSalts(",
  "process.env.HITPAY_MODE",
];

describe("C2-05 · every payment call site imports the one resolver", () => {
  for (const [file, names] of CALL_SITES) {
    it(`${file} imports ${names.join(", ")} from the runtime module`, () => {
      const source = code(read(file));
      // Static import or dynamic import(): both reach the same module.
      expect(source).toMatch(/(from|import\()\s*"@\/lib\/hitpay-runtime\.server"/);
      for (const name of names) {
        expect(source, `${file} does not use ${name}`).toContain(name);
      }
    });

    it(`${file} never calls an env-only HitPay reader`, () => {
      const source = code(read(file));
      for (const reader of ENV_ONLY_READERS) {
        expect(source, `${file} still calls ${reader}`).not.toContain(reader);
      }
    });
  }
});

describe("C2-05 · the admin server functions are guarded and never return a secret", () => {
  const source = code(read("src/lib/hitpay-settings.functions.ts"));

  it("every server function runs the requireSupabaseAuth middleware", () => {
    const fns = source.match(/createServerFn\(\{ method: "(GET|POST)" \}\)/g) ?? [];
    expect(fns.length).toBeGreaterThanOrEqual(3);
    const middlewares = source.match(/\.middleware\(\[requireSupabaseAuth\]\)/g) ?? [];
    expect(middlewares).toHaveLength(fns.length);
  });

  it("each handler delegates to a core function that runs assertAdmin first", () => {
    for (const core of ["getHitpayAdminView", "setHitpaySecret", "setHitpayMode"]) {
      expect(source).toContain(`${core}(serverDeps()`);
    }
    const core = code(read("src/lib/hitpay-settings.server.ts"));
    const guarded = core.match(/await deps\.assertAdmin\(/g) ?? [];
    expect(guarded.length).toBeGreaterThanOrEqual(3);
  });

  it("the functions file never reads a secret value into a response", () => {
    expect(source).not.toMatch(/return\s+\{[^}]*\bvalue\b/);
    expect(source).not.toMatch(/decrypted_secret|\bsecret\b\s*:/);
  });
});
