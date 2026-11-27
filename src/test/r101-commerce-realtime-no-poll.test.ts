import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const paymentSurfaces = [
 "src/components/admin/payments/PaymentCommandCenter.tsx",
 "src/routes/admin.store.products/-product-rail-controls.tsx",
 "src/lib/use-realtime-payment-methods.ts",
 "src/components/store/Checkout.tsx",
 "src/components/store/ProductDetail.tsx",
 "src/components/leagues/flex/FlexJoinSheet.tsx",
 "src/routes/leagues.$leagueId.register.$seasonId.tsx",
];
describe("R101 owner-selected Realtime-only commerce configuration", () => {
 it.each(paymentSurfaces)("does not periodically poll payment configuration: %s", file => {
   const source = readFileSync(file, "utf8");
   expect(source).not.toMatch(/refetchInterval\s*:[^\n]*15_000/);
 });
 it("retains server-event and reconnect reconciliation instead of a fixed poll", () => {
   const admin = readFileSync(paymentSurfaces[0], "utf8");
   const shared = readFileSync(paymentSurfaces[2], "utf8");
   for (const src of [admin, shared]) {
     expect(src).toContain('table: "public_payment_methods"');
     expect(src).toContain('status === "SUBSCRIBED"');
     expect(src).toContain('refetchOnReconnect:');
     expect(src).toContain('refetchOnWindowFocus:');
   }
 });
});
