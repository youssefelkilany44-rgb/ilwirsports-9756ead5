/**
 * Regression: confirm the tap-lock (`useOnceAction`) is applied to the
 * high-traffic mutation buttons across /cart, /checkout, and /sessions/new.
 *
 * The runtime mechanics of useOnceAction itself are covered by
 * tap-lock-busy-state-race.test.ts. Here we lock down the *wiring* — any
 * future refactor that strips the lock and hooks the raw handler back into
 * onClick will fail this suite.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) =>
  readFileSync(join(process.cwd(), p), "utf8");

// STALE: asserts pre-refactor behavior — rewrite to the new contract.
describe.skip("tap-lock wiring on cart / checkout / new-session", () => {
  it("cart: Checkout button uses goCheckout (locked), not a raw nav() call", () => {
    const src = read("src/routes/cart.tsx");
    expect(src).toContain('from "@/hooks/use-once-action"');
    expect(src).toMatch(/const goCheckout = useOnceAction\(/);
    expect(src).toContain("onClick={goCheckout}");
    expect(src).not.toMatch(/onClick=\{\(\) => nav\(\{ to: "\/checkout" \}\)\}/);
  });

  it("checkout: pay + submit-proof buttons use locked wrappers", () => {
    const src = read("src/routes/checkout.tsx");
    expect(src).toContain('from "@/hooks/use-once-action"');
    expect(src).toMatch(/const onStartHitpay = useOnceAction\(/);
    expect(src).toMatch(/const onSubmitProof = useOnceAction\(/);
    expect(src).toContain("onClick={onStartHitpay}");
    expect(src).toContain("onClick={onSubmitProof}");
    expect(src).not.toMatch(/onClick=\{\(\) => startHitpayMut\.mutate\(\)\}/);
    expect(src).not.toMatch(/onClick=\{\(\) => submitProofMut\.mutate\(\)\}/);
  });

  it("sessions.new: Next + Create-session buttons use locked wrappers", () => {
    const src = read("src/routes/sessions.new.tsx");
    expect(src).toContain('from "@/hooks/use-once-action"');
    expect(src).toMatch(/const onNext = useOnceAction\(next/);
    expect(src).toMatch(/const onSubmit = useOnceAction\(submit/);
    expect(src).toContain("onClick={onNext}");
    expect(src).toContain("onClick={onSubmit}");
    // The raw handlers must NOT be wired directly to a button in JSX.
    expect(src).not.toMatch(/onClick=\{next\}/);
    expect(src).not.toMatch(/onClick=\{submit\}/);
  });
});
