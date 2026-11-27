import { describe, expect, it } from "vitest";
import { assertManualProofReadOnly, verifyManualProofReceipt } from "@/lib/store/checkout-client-evidence";
import { readFileSync } from "node:fs";

const actor = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const order = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const payment = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const path = actor + "/" + order + "-1700000000000.png";
const expected = { actor, order, path, reconcile: true };
const raw = {
  actor_id: actor, order_id: order, payment_id: payment, receipt_path: path,
  created: false, payment_status: "succeeded", order_status: "paid",
};
const verify = (r: unknown) => verifyManualProofReceipt(r, expected);
describe("R60 receipt boundary", () => {
  it("returns only validated scalar receipt fields for read-only recovery", () => {
    expect(() => assertManualProofReadOnly(raw, expected)).not.toThrow();
    expect(verify({ ...raw, ok: true, whatsapp_number: null })).toEqual({
      payment_id: payment, created: false, payment_status: "succeeded", order_status: "paid", whatsapp_number: null,
    });
  });
  it.each([
    { order_status: ["paid"] }, { order_status: "unknown" }, { payment_status: ["succeeded"] },
    { payment_id: null }, { actor_id: order }, { receipt_path: "foreign.png" }, { created: true },
  ])("rejects invalid receipt %j", (bad) => {
    expect(() => verify({ ...raw, ok: true, whatsapp_number: null, ...bad })).toThrow("manual_proof_unverified");
  });
  it("rejects a coercible but non-string payment status at the initial read boundary", () => {
    expect(() => assertManualProofReadOnly({ ...raw, payment_status: ["succeeded"] }, expected)).toThrow("manual_proof_read_only_unverified");
  });
  it("requires the post-repair revision for article review and publication", () => {
    const source = readFileSync("src/lib/article-autopilot.server.ts", "utf8");
    const repair = source.indexOf("updated_at: corrected.updated_at");
    const version = source.indexOf("const reviewedVersion = article.updated_at;");
    const gate = source.indexOf("if (!reviewedVersion)", version);
    const readiness = source.indexOf("const check = await buildReadinessReport", version);
    expect(repair).toBeGreaterThanOrEqual(0);
    expect(version).toBeGreaterThan(repair);
    expect(gate).toBeGreaterThan(version);
    expect(readiness).toBeGreaterThan(gate);
    expect(source).toContain("articleVersion:reviewedVersion");
    expect(source).toContain('.eq("product_id", product.id).eq("updated_at", reviewedVersion)');
  });
  it("signs only the previously validated receipt path", () => {
    const source = readFileSync("src/lib/duitnow-ocr.server.ts", "utf8");
    expect(source).toContain(".createSignedUrl(path, 300)");
    expect(source).not.toContain(".createSignedUrl(payment.provider_ref, 300)");
  });
});
