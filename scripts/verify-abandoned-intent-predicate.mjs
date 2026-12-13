// Does the sweep still agree with the claim function about what "abandoned" means?
//
// membership_retire_abandoned_intents_v1() exists so an abandoned checkout is
// retired on a timer instead of only when the buyer next tries to claim. Its
// predicate is a copy of the clause the claim function applies inline, and the
// claim function is frozen (owner rule 2026-12-13: do not change it). A copy is
// only safe while something notices when the original moves, so this does.
//
// It compares tokens, not formatting: both sides are stripped of comments,
// lowercased and whitespace-collapsed before the assertions run.
//
//   node scripts/verify-abandoned-intent-predicate.mjs

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const CLAIM = new URL("../drizzle/migrations/0015_exclude_uncreated_abandoned_membership_intents.sql", import.meta.url);
const SWEEP = new URL("../supabase/migrations/20261213160000_membership_abandoned_checkout_sweep_v1.sql", import.meta.url);

const norm = (s) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/--[^\n]*/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s*=\s*/g, "=")
    .toLowerCase();

// One clause each: the failed-with-no-outcome case and the expired-lease case.
const FAILED = [
  "status='failed'",
  "provider_outcome_proven_absent is true",
  "provider_ref is null",
];
const LEASE = [
  "status='pending'",
  "provider_creation_state='in_progress'",
  "provider_ref is null",
  "checkout_url is null",
  "interval '2 minutes'",
];

const claim = norm(await readFile(CLAIM, "utf8"));
const sweep = norm(await readFile(SWEEP, "utf8"));

// The claim function must still contain both clauses as written.
for (const t of [...FAILED, ...LEASE]) {
  assert.ok(claim.includes(t), `claim function no longer contains ${t} — the sweep predicate is now wrong, fix both or neither`);
}

// The sweep's predicate function must contain the same tokens. p_grace defaults
// to 2 minutes, which is the claim function's own grace.
const predicate = sweep.slice(
  sweep.indexOf("create or replace function public.membership_intent_abandoned_v1"),
  sweep.indexOf("comment on function public.membership_intent_abandoned_v1"),
);
assert.ok(predicate.length > 0, "predicate function not found in the sweep migration");
for (const t of [...FAILED, ...LEASE]) {
  assert.ok(predicate.includes(t), `sweep predicate drifted from the claim function at ${t}`);
}
assert.ok(
  sweep.includes("interval '2 minutes'"),
  "the sweep must default to the claim function's two-minute grace",
);

// Neither job may ever delete, and neither may write 'cancelled'.
for (const banned of ["delete from", "truncate"]) {
  assert.ok(!sweep.includes(banned), `sweep must never ${banned}`);
}
assert.ok(!/status\s*=\s*'cancelled'/.test(sweep), "sweep must never mark a subscription cancelled — that word means cancelled at the provider");

console.log("ok: sweep predicate matches claim_membership_checkout_slot_v2, no deletes, no 'cancelled'");
