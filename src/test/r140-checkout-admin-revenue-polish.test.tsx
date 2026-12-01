// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { orderWaitingReason } from "@/lib/order-status-flow";
import { resolveRowMode } from "@/components/admin/payments/TransactionStream";

const ROOT = resolve(process.cwd());
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("R140 Workstream A: HitPayEmbed, CompletionScene & /checkout/success", () => {
  it("HitPayEmbed dismisses iframe and restores scroll on success before invoking onSuccess", () => {
    const src = read("src/components/payments/HitPayEmbed.tsx");
    const successBranch = src.slice(src.indexOf('data.type === "success"'), src.indexOf('data.type === "error"'));
    expect(successBranch).toContain("hide();");
    expect(successBranch).toContain('document.body.style.overflow = ""');
    expect(successBranch.indexOf("hide()")).toBeLessThan(successBranch.indexOf("onSuccess"));
  });

  it("CompletionScene clips oversized atmospheric backdrop inside fixed overflow-hidden wrapper", () => {
    const src = read("src/components/ui/ilwir/CompletionScene.tsx");
    expect(src).toContain('className="pointer-events-none fixed inset-0 overflow-hidden"');
    const wrapperIdx = src.indexOf('className="pointer-events-none fixed inset-0 overflow-hidden"');
    const conicIdx = src.indexOf("absolute inset-[-40%]");
    expect(wrapperIdx).toBeGreaterThan(-1);
    expect(conicIdx).toBeGreaterThan(wrapperIdx);
  });

  it("/checkout/success uses normal-flow ConfirmationShell, parses HitPay return params, breaks out of nested iframe, polls while pending, and suppresses Pro/Elite upsell", () => {
    const src = read("src/routes/checkout.success.tsx");
    expect(src).toContain("reference: z.string().optional()");
    expect(src).toContain("status: z.string().optional()");
    expect(src).toContain("window.top !== window.self");
    expect(src).toContain('st === "pending" || st === "pending_review" ? 3_000 : false');
    expect(src).toContain('data-testid="checkout-confirmation-shell"');
    expect(src).not.toContain("<CompletionScene");
    expect(src).toContain('const isPaidMember = tier === "pro" || tier === "elite"');
    expect(src).toContain("sandboxNotice={sandboxNotice}");
  });
});

describe("R140 Workstream B: Admin Manual Rail Quick-Approval & Live vs Sandbox Separation", () => {
  it("orderWaitingReason mentions both DuitNow and WhatsApp for pending_review", () => {
    const reason = orderWaitingReason("pending_review");
    expect(reason).toContain("DuitNow");
    expect(reason).toContain("WhatsApp");
  });

  it("admin.orders.$id supports quick approval for both DuitNow and WhatsApp", () => {
    const src = read("src/routes/admin.orders.$id.tsx");
    expect(src).toContain('p.provider === "duitnow" || p.provider === "whatsapp"');
    expect(src).toContain("Approve {railLabel}");
  });

  it("admin-order-paid.server does not record live store_events when approved order is sandbox", () => {
    const src = read("src/lib/admin-order-paid.server.ts");
    expect(src).toContain('.select("id, payment_mode")');
    expect(src).toContain('approvedOrderMode !== "sandbox"');
  });

  it("HitpayLiveBanner links to /admin/store/settings instead of /admin/payments", () => {
    const src = read("src/components/admin/HitpayLiveBanner.tsx");
    expect(src).toContain('to="/admin/store/settings"');
    expect(src).not.toContain('to="/admin/payments"');
  });

  it("TransactionStream resolveRowMode surfaces immutable LIVE/SANDBOX/FREE mode for all rails", () => {
    expect(resolveRowMode({ provider: "whatsapp", orders: { payment_mode: "sandbox" } } as unknown as Parameters<typeof resolveRowMode>[0]).label).toBe("SANDBOX");
    expect(resolveRowMode({ provider: "duitnow", orders: { payment_mode: "live" } } as unknown as Parameters<typeof resolveRowMode>[0]).label).toBe("LIVE");
    expect(resolveRowMode({ provider: "hitpay", orders: { payment_mode: "sandbox" } } as unknown as Parameters<typeof resolveRowMode>[0]).label).toBe("SANDBOX");
    expect(resolveRowMode({ provider: "duitnow", orders: { payment_mode: "free" } } as unknown as Parameters<typeof resolveRowMode>[0]).label).toBe("FREE");
  });

  it("Store analytics separates Sandbox Volume into a dedicated non-financial ledger tab", () => {
    const fnSrc = read("src/lib/store-admin.functions.ts");
    const routeSrc = read("src/routes/admin.store.analytics.tsx");
    expect(fnSrc).toContain('z.enum(["live", "sandbox", "preview"])');
    expect(fnSrc).toContain('.eq("payment_mode", "sandbox")');
    expect(fnSrc).toContain("orders: { live, sandbox, preview }");
    expect(routeSrc).toContain("Non-Financial Test Ledger");
    expect(routeSrc).toContain('id: "sandbox", label: "Sandbox Volume"');
  });
});

describe("R140 Workstream C: Night/Day Contrast, AI Credit Cache, Orders Bubble & SQL Migration", () => {
  it("styles.css lifts night borders/text and defines theme-adaptive hero/card surface tokens", () => {
    const css = read("src/styles.css");
    expect(css).toContain("--border: oklch(1 0 0 / 14%)");
    expect(css).toContain("--input: oklch(1 0 0 / 18%)");
    expect(css).toContain("--mist: oklch(0.77 0.005 90)");
    expect(css).toContain("--obsidian: oklch(0.19 0 0)");
    expect(css).toContain("--surface-hero-radar:");
    expect(css).toContain("--surface-card-emerald:");
    expect(css).toContain("--surface-card-gold:");
  });

  it("personal-motivation uses zero-LLM deterministic /store copy and 24h DB cache", () => {
    const src = read("src/lib/personal-motivation.functions.ts");
    expect(src).toContain('if (surface === "store")');
    expect(src).toContain('from("personal_motivation_cache")');
  });

  it("StoreHeaderShortcuts renders customer waiting-payment Orders bubble and clears on click", () => {
    const src = read("src/components/store/StoreHeaderShortcuts.tsx");
    expect(src).toContain("getMyWaitingPaymentOrdersCount");
    expect(src).toContain("markMyWaitingPaymentOrdersSeen");
    expect(src).toContain("customer-waiting-orders-badge");
  });

  it("SQL migration 20261129223000 applies cleanly in PGlite, enforces RLS/ACLs, and is idempotent", async () => {
    const db = new PGlite();
    await db.exec(`
      DO $$ BEGIN
        CREATE ROLE anon NOLOGIN;
        CREATE ROLE authenticated NOLOGIN;
        CREATE ROLE service_role NOLOGIN;
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY);
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULL::uuid $$;
      CREATE TABLE IF NOT EXISTS public.profiles_private (id uuid PRIMARY KEY REFERENCES auth.users(id));
    `);

    const sql = read("supabase/migrations/20261129223000_spec038_r140_motivation_cache_and_orders_badge_v1.sql");
    await db.exec(sql);
    // Idempotency: second run must succeed cleanly.
    await db.exec(sql);

    const colCheck = await db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'profiles_private' AND column_name = 'orders_waiting_seen_at'`,
    );
    expect(colCheck.rows).toHaveLength(1);

    const rlsCheck = await db.query<{ relrowsecurity: boolean }>(
      `SELECT relrowsecurity FROM pg_class WHERE oid = 'public.personal_motivation_cache'::regclass`,
    );
    expect(rlsCheck.rows[0]?.relrowsecurity).toBe(true);

    const privCheck = await db.query<{
      anon_sel: boolean;
      auth_sel: boolean;
      auth_ins: boolean;
      svc_ins: boolean;
    }>(`
      SELECT
        has_table_privilege('anon', 'public.personal_motivation_cache', 'SELECT') AS anon_sel,
        has_table_privilege('authenticated', 'public.personal_motivation_cache', 'SELECT') AS auth_sel,
        has_table_privilege('authenticated', 'public.personal_motivation_cache', 'INSERT') AS auth_ins,
        has_table_privilege('service_role', 'public.personal_motivation_cache', 'INSERT') AS svc_ins
    `);
    expect(privCheck.rows[0]).toEqual({
      anon_sel: false,
      auth_sel: true,
      auth_ins: false,
      svc_ins: true,
    });
    await db.close();
  });
});
