import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluatePaymentReleasePreflight as evaluate,
  requiredCheckIds,
  PAYMENT_RELEASE_PREFLIGHT_SQL,
} from "./payment-release-preflight.mjs";

const good = () => requiredCheckIds.map((id) => ({ id, ok: true }));
test("exact positive receipt passes", () => assert.equal(evaluate(good()).ok, true));
test("every individual missing dependency blocks release", () => {
  for (const id of requiredCheckIds) {
    const verdict = evaluate(good().filter((row) => row.id !== id));
    assert.equal(verdict.ok, false, id);
    assert.deepEqual(verdict.blocked, [id]);
  }
});
test("every explicit false dependency blocks release", () => {
  for (const id of requiredCheckIds) {
    const verdict = evaluate(good().map((row) => (row.id === id ? { id, ok: false } : row)));
    assert.equal(verdict.ok, false, id);
    assert.deepEqual(verdict.blocked, [id]);
  }
});
test("duplicate, unexpected, truthy non-boolean and null results fail closed", () => {
  for (const rows of [
    null,
    [],
    [...good(), good()[0]],
    [...good(), { id: "other", ok: true }],
    good().map((r) => ({ ...r, ok: "true" })),
    [...good(), null],
  ])
    assert.equal(evaluate(rows).ok, false);
});
test("critical authority and history checks are mandatory and unique", () => {
  assert.equal(new Set(requiredCheckIds).size, requiredCheckIds.length);
  for (const key of [
    "function:public.admin_payment_readiness_v2()",
    "function:public.hitpay_config_revision_v1()",
    "function:public.create_store_checkout_once_v1(uuid,uuid,text,text,text,text,jsonb,jsonb,jsonb,uuid,jsonb)",
    "function:public.apply_membership_charge_v2(text,text,uuid,text,integer,text,timestamptz,text)",
    "issuer:isolation",
    "public:authority-projection",
    "history:20261124223500",
  ])
    assert.ok(requiredCheckIds.includes(key), key);
});
test("probe is a catalog-only SELECT and does not access secrets/customer records", () => {
  assert.match(PAYMENT_RELEASE_PREFLIGHT_SQL, /^\s*WITH expected_functions/);
  assert.doesNotMatch(
    PAYMENT_RELEASE_PREFLIGHT_SQL,
    /\b(?:INSERT INTO|UPDATE public\.|DELETE FROM|DROP TABLE|CREATE TABLE|ALTER TABLE|SELECT .* FROM vault\.)\b/i,
  );
});
