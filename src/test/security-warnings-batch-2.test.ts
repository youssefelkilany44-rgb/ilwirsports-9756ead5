/**
 * Security warnings batch 2 — regression guards.
 *
 * Covers five findings fixed on fix/security-warnings-batch-2:
 *  1. saveGuestWishlist leaked the manage/unsubscribe token and let anyone
 *     rewrite alert prefs with only an email + product id.
 *  2. /llms-full.txt exposed hitpay_settings.mode (sandbox vs live).
 *  3. /api/crawler-health counted clubs without the public-visibility filter,
 *     leaking private-club existence into an unauthenticated endpoint.
 *  4. /api/public/og/badge/$code rendered hidden achievement details through
 *     the service role, bypassing the table's authenticated-only RLS.
 *  5. /api/public/log-error persisted a caller-controlled dedupe key, and
 *     report_client_error overwrote first-seen forensics on conflict.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

function section(src: string, start: string, end: string) {
  const from = src.indexOf(start);
  const to = src.indexOf(end, from + start.length);
  expect(from, `${start} must exist`).toBeGreaterThanOrEqual(0);
  expect(to, `${end} must exist after ${start}`).toBeGreaterThan(from);
  return src.slice(from, to);
}

describe("wishlist guest save proves ownership", () => {
  const store = read("src/lib/store.functions.ts");
  const guest = section(store, "export const saveGuestWishlist", "export const getWishlistByToken");

  it("never returns the manage token for an existing guest row", () => {
    const existing = section(guest, "if (existing)", "const { data: row, error }");
    expect(existing).not.toContain("token:");
    expect(guest).not.toContain('.select("id, unsubscribe_token")');
    expect(existing).toContain("saved: true");
  });

  it("never rewrites alert prefs for an existing guest row", () => {
    const existing = section(guest, "if (existing)", "const { data: row, error }");
    expect(existing).not.toContain(".update(");
  });

  it("keeps token-based manage reads token-gated", () => {
    const token = section(store, "export const getWishlistByToken", "export const updateWishlistPrefsByToken");
    expect(token).toContain('.eq("unsubscribe_token", data.token)');
  });
});

describe("llms-full.txt hides payment-provider mode", () => {
  const src = read("src/routes/llms-full[.]txt.ts");
  it("does not read hitpay_settings", () => {
    expect(src).not.toContain("hitpay_settings");
  });
  it("does not print a checkout mode", () => {
    expect(src).not.toContain("Checkout Mode");
    expect(src).not.toContain("hitpayMode");
  });
});

describe("crawler-health counts only public clubs", () => {
  const src = read("src/lib/crawler-health.functions.ts");
  it("filters clubs by is_public and not suspended", () => {
    const clubs = section(src, 'supabaseAdmin\n            .from("clubs")', 'supabaseAdmin\n            .from("sessions")');
    expect(clubs).toContain('.eq("is_public", true)');
    expect(clubs).toContain('.eq("suspended", false)');
  });
});

describe("og badge hides hidden achievements", () => {
  const src = read("src/routes/api/public/og/badge.$code.ts");
  it("renders hidden codes exactly like unknown codes", () => {
    expect(src).toContain("data && !data.is_hidden ? data : null");
    expect(src).not.toContain("Hidden badge revealed");
  });
});

describe("public log-error dedupe key is server-scoped", () => {
  const src = read("src/routes/api.public.log-error.ts");
  it("never persists the caller dedupe key verbatim", () => {
    expect(src).toContain('`pub:${source}:${d.message.slice(0, 120)}${callerKeyHash}`');
    expect(src).toContain('createHash("sha256")');
    expect(src).not.toContain("const dedupeKey = d.dedupeKey");
  });
});

describe("report_client_error keeps first-seen forensics", () => {
  const migrations = readdirSync(join(process.cwd(), "supabase/migrations"))
    .filter((f) => f.endsWith(".sql"))
    .map((f) => read(`supabase/migrations/${f}`));
  const latest = migrations[migrations.length - 1];
  const def = migrations
    .filter((m) => m.includes("CREATE OR REPLACE FUNCTION public.report_client_error("))
    .pop();

  it("a migration redefines the conflict update without forensic overwrites", () => {
    expect(def).toBeTruthy();
    const conflict = section(def!, "on conflict (dedupe_key) do update set", "returning id into _id");
    expect(conflict).toContain("occurrences = client_errors.occurrences + 1");
    for (const col of ["stack", "route", "user_agent", "context"]) {
      expect(conflict).not.toContain(`${col} = excluded.${col}`);
    }
    expect(latest).toBeTruthy();
  });
});
