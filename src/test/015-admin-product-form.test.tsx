/**
 * Spec 015 T040 / FR-A03 — capability-aware admin product dialog.
 *
 * - `PublishReadinessPanel` renders from `evaluatePublishReadiness` directly:
 *   ready truth shows the pass state; failing truth lists every reason.
 * - Dialog shape pins: 4-kind picker, Free toggle wired to billing_model,
 *   panel mount, publish-button disable driven by readiness (not a parallel
 *   hand-rolled rule), and the server-side kind-change refusal kept intact.
 * - `-product-details.tsx` carries no kind switch (nothing to migrate there).
 */
import { describe, expect, it, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PublishReadinessPanel } from "@/routes/admin.store.products/-publish-readiness-panel";
import type { ProductCatalogTruth } from "@/lib/store-product-truth";
import { billingModelSchema } from "@/lib/store-product-schema";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const DIALOG = read("src/routes/admin.store.products/-product-dialog.tsx");
const DETAILS = read("src/routes/admin.store.products/-product-details.tsx");
const ADMIN = read("src/lib/admin.functions.ts");

const READY: ProductCatalogTruth = {
  title: "Obsidian Energy Bar",
  slug: "obsidian-energy",
  description: "A slow-release training fuel made for disciplined sessions.",
  price_cents: 1290,
  product_kind: "physical",
  billing_model: "one_time",
  product_images: [{ url: "https://cdn.example.com/hero.webp", alt: "Bar front" }],
  product_variants: [{ size: "60g", stock: 10, price_cents: 1290 }],
};

afterEach(() => {
  cleanup();
});

describe("T040 PublishReadinessPanel — same reasons the server enforces", () => {
  it("shows the pass state for ready truth", () => {
    render(<PublishReadinessPanel truth={READY} assetsLoading={false} />);
    expect(screen.getByTestId("publish-readiness-ok")).toBeDefined();
    expect(screen.queryByTestId("publish-readiness-reasons")).toBeNull();
  });

  it("lists every failing reason in human copy", () => {
    render(
      <PublishReadinessPanel
        truth={{ ...READY, title: "", product_images: [{ url: "https://cdn.example.com/logo.svg", alt: "" }] }}
        assetsLoading={false}
      />,
    );
    const box = screen.getByTestId("publish-readiness-reasons");
    expect(box.textContent).toContain("Add a public product title.");
    expect(box.textContent).toContain("Every image needs alt text");
    expect(box.textContent).toContain("photo formats");
    expect(box.textContent).toContain("still save an incomplete draft");
  });

  it("flags the asset wait separately from refusal reasons", () => {
    render(
      <PublishReadinessPanel
        truth={{ ...READY, product_kind: "digital_download", product_digital_assets: [] }}
        assetsLoading={true}
      />,
    );
    expect(screen.getByTestId("publish-readiness-reasons").textContent).toContain(
      "Checking the attached file",
    );
  });
});

describe("T040 dialog — 4-kind picker, Free toggle, readiness-driven publish", () => {
  it("offers all four catalogue kinds", () => {
    for (const kind of ["physical", "digital_download", "external_link", "power_up"]) {
      expect(DIALOG).toContain(`"${kind}"`);
    }
    expect(DIALOG).toContain("Digital download — file after payment");
    expect(DIALOG).toContain("External link — buy elsewhere");
  });

  it("maps the Free toggle to billing_model (never sends the boolean)", () => {
    expect(DIALOG).toContain("billing_free");
    expect(DIALOG).toContain('billing_model: billing_free ? "free" : "one_time"');
    // Phase C C1: "paid" is NOT a billing model. The schema (and the DB CHECK
    // products_billing_model_check) only accept free | one_time | subscription,
    // so sending "paid" made every non-free product unsavable from the editor.
    expect(DIALOG).not.toMatch(/billing_model:[^\n]*"paid"/);
    expect(billingModelSchema.safeParse("one_time").success).toBe(true);
    expect(billingModelSchema.safeParse("free").success).toBe(true);
    expect(billingModelSchema.safeParse("paid").success).toBe(false);
    // The form-only boolean is stripped before the payload is built.
    expect(DIALOG).toMatch(/billing_free,\s*\n?\s*external_url,/);
  });

  it("asks for the external URL only for external_link", () => {
    expect(DIALOG).toContain('v.product_kind === "external_link"');
    expect(DIALOG).toContain("External URL (https)");
  });

  it("mounts the readiness panel and disables publish on its verdict", () => {
    expect(DIALOG).toContain("<PublishReadinessPanel truth={readinessTruth}");
    expect(DIALOG).toContain("(mode === \"publish\" &&");
    expect(DIALOG).toContain("!readiness.ok");
    expect(DIALOG).toContain("Publish blocked: ${readiness.reasons.join");
  });

  it("keeps the server-side kind-change refusal for ordered products", () => {
    expect(ADMIN).toContain("refuseKindChangeIfOrdered");
    expect(ADMIN).toContain("kindGate.ok");
  });

  it("product-details carries no kind switch to migrate", () => {
    expect(DETAILS).not.toContain("product_kind");
  });
});
