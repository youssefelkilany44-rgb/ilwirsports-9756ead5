import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

/**
 * Admin order contact is email-first (Shopify/Shopee standard): the shipping
 * phone stays a delivery contact only, never a WhatsApp chat CTA. Guest orders
 * expose a mailto; member orders use the in-app message action.
 */
const listPage = readFileSync("src/routes/admin.orders.tsx", "utf8");
const detailPage = readFileSync("src/routes/admin.orders.$id.tsx", "utf8");
const adminFns = readFileSync("src/lib/admin.functions.ts", "utf8");
const merchantQuery = readFileSync("src/lib/store/merchant-orders-query.functions.ts", "utf8");
const merchantPage = readFileSync("src/lib/store/merchant-order-page.ts", "utf8");

describe("admin orders — email-first customer contact", () => {
  it.each([
    ["orders list", listPage],
    ["order detail", detailPage],
  ])("%s drops the WhatsApp CTA entirely", (_name, src) => {
    expect(src).not.toMatch(/wa\.me/);
    expect(src).not.toMatch(/waLink/);
    expect(src).not.toMatch(/MessageCircle/);
  });

  it.each([
    ["orders list", listPage],
    ["order detail", detailPage],
  ])("%s offers a mailto with the order-scoped subject for guest orders", (_name, src) => {
    expect(src).toContain("mailtoLink(o.guest_email, o.id)");
    expect(src).toMatch(/mailto:\$\{email\}\?subject=\$\{subject\}/);
    expect(src).toContain("ILWIR Order #");
  });
});

describe("admin orders — inline status steppers", () => {
  it("wires the advance/cancel actions to the updateOrderStatus server fn", () => {
    expect(listPage).toContain("updateOrderStatus");
    expect(listPage).toContain("nextOrderAction");
    expect(listPage).toContain("canCancelOrder");
    expect(listPage).toContain("useMutation");
    // refetch the list after a status change
    expect(listPage).toMatch(/invalidateQueries\(\{\s*queryKey:\s*\["admin-orders"\]/);
  });

  it("collects a tracking number in a ship modal before marking shipped", () => {
    expect(listPage).toContain("confirmShip");
    expect(listPage).toMatch(/status:\s*"shipped"/);
    expect(listPage).toContain("tracking_number:");
    expect(listPage).toContain("<DialogContent");
    expect(listPage).toContain("<DialogTitle");
    expect(listPage).toContain("<DialogDescription");
    expect(listPage).toContain("if (!shipFor || !tracking.trim()) return;");
    expect(listPage).toContain("disabled={!shipFor || !tracking.trim() || mutation.isPending}");
  });

  it("wires debounced search to the complete authorized server dataset before pagination", () => {
    expect(listPage).toContain("setSubmittedSearch(query.trim())");
    expect(listPage).toContain("search: submittedSearch");
    expect(merchantQuery).toContain("selectPersistedMerchantOrderPage");
    expect(merchantPage).toContain("filterOrders(");
    expect(merchantPage).toContain("if (!complete)");
    expect(listPage).toContain('type="search"');
    expect(listPage).toMatch(/onChange=\{\(e\) => setQuery\(e\.target\.value\)\}/);
  });

  it("renders status buttons as card siblings, not inside a wrapping anchor", () => {
    // The card maps to a keyed <div> with <button> steppers as siblings of the
    // links — a single <a> wrapping the buttons would be invalid interactive-in-
    // anchor and would swallow the button clicks into navigation.
    expect(listPage).toContain('const physicalOrder = merchantOrderPresentationKind(o) === "physical"');
    expect(listPage).toContain("const action = physicalOrder ? nextOrderAction(o.status) : null");
    expect(listPage).toContain("physicalOrder && canCancelOrder(o.status)");
    expect(listPage).toContain("onClick={() => advance(o)}");
    expect(listPage).toContain("onClick={() => cancelOrder(o)}");
  });
});

describe("admin orders — customer AvatarTier ring", () => {
  it("renders the canonical AvatarTier with the order's normalized customer tier", () => {
    expect(listPage).toContain('import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier"');
    expect(listPage).toContain("<AvatarTier");
    expect(listPage).toContain("tier={asDisplayTier(o.customer_tier)}");
    expect(listPage).toContain("avatarUrl={o.customer_avatar_url}");
  });

  it("surfaces the customer tier server-side via the admin (service_role) profile fetch, not a client select", () => {
    expect(adminFns).toContain("distinctOrderUserIds");
    expect(adminFns).toContain("attachCustomerTier");
    // The tier read goes through supabaseAdmin (bypasses column grants), and the
    // batched fetch stays admin-side — never a client select on a revoked column.
    expect(adminFns).toMatch(/supabaseAdmin[\s\S]*?\.from\("profiles"\)[\s\S]*?display_tier/);
  });
});
