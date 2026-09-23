# Roadmap — Spec 014

**Rule:** launch blockers and future enhancements never share a wave. A wave is done when its
success criteria carry the evidence class they demand — not when its code exists.

---

## Gate dependency map

Read this first. Most of the P0 remainder is blocked on five owner actions, not on code.

```
OG-201  CI runners restored ......... unblocks every automated-evidence claim
OG-202  HitPay sandbox creds ........ unblocks Wave 1 (money proof)         [21 cases]
OG-203  Merge PR #9 (after 42/42) ... unblocks membership closure
OG-204  Lovable Publish ............. unblocks Waves 2,3,4,6 browser proof
EG-201  Browser automation .......... unblocks every DEPLOYED_BROWSER claim

OG-205  Production SQL .............. P1 only (support dedupe, capability cols)
OG-206  Private storage bucket ...... P1 only (digital rails)
OG-207  Email provider access ....... P0 for SC-223 only
OG-208  Real devices (Android/iOS) .. P0 for SC-222 only
OG-209  HitPay LIVE ................. forbidden until SC-210..213 green
```

**Consequence to state plainly:** of the 22 enumerated launch blockers, **13 are proofs, not
builds**. OpenCode can make real progress on the other 9 today. The 13 will sit at
`CODE_READY` until the owner clears OG-201/202/204 and EG-201, and no amount of implementation
will move them.

---

## Wave 0 — Proof infrastructure (P0, strictly first)

**Why first:** with CI dead, a stale PR open, an unknown deployed SHA and no sandbox
credential, every later claim is unanchored.

| Task | Outcome |
|---|---|
| T-014-001 | Complete the task-debt census; classify the residue by the §9 rules |
| T-014-002 | Close the PR #9 42/42 delta, or explain the 38→42 gap with evidence |
| T-014-003 | Re-probe CI at current main; distinguish dead runner from real failure |
| T-014-004 | Resolve stale PR #1 — rebase or close with a reason |
| T-014-005 | Record the deployed SHA baseline from `/version.json` |
| T-014-006 | Re-pin the backward-compatibility baseline (013 T112 numbers are stale) |

**Exit:** the programme knows what is open, what is green, and what is deployed.

---

## Wave 1 — Money path (P0)

**Gated on OG-202.** The contract half can proceed without credentials; the provider half cannot.

| Task | Outcome |
|---|---|
| T-014-010 | Observe the real HitPay webhook delivery shape (settles 004 S-Z21) |
| T-014-011 | Verify `HITPAY_SALT` presence **and match** without printing it |
| T-014-012 | Set the classic webhook field if the handler only speaks the classic shape |
| T-014-013 | Unknown topic returns 2xx and is ignored, never 500-and-retry |
| T-014-014 | Run the 21-case sandbox acceptance matrix |
| T-014-015 | Prove the six-step reservation lifecycle on one real order |
| T-014-016 | Prove concurrent reservation at the database with parallel connections |
| T-014-017 | Prove refund + restock exactly once, including duplicate refund |

**Exit:** SC-210 .. SC-214. **Only then** may Phase B consider OG-209.

---

## Wave 2 — Flagship media (P0)

The component landed in PR #8. This wave closes named gaps and prepares assets.

| Task | Outcome |
|---|---|
| T-014-020 | Still hero is discoverable even when `primary_media = video` |
| T-014-021 | Thumbnails expose all five media; hidden ones are signposted with a count |
| T-014-022 | Desktop arrows where the rail does not make navigation obvious |
| T-014-023 | Package selection focuses matching media; no-media package does not blank |
| T-014-024 | Generate the AVIF/WebP delivery ladder beside immutable sources |
| T-014-025 | Measure CLS = 0 and zoom-asset resolution at six widths |
| T-014-026 | Extend the media skill with a §9 acceptance matrix |

**Exit:** SC-204 .. SC-208.

---

## Wave 3 — Support chat-first (P0)

**Starts with a reversal**, not a build.

| Task | Outcome |
|---|---|
| T-014-040 | Reverse the PDP support CTA from `/contact` to ILWIR Support chat |
| T-014-041 | Authenticated CTA opens/creates the user's thread with product/order context |
| T-014-042 | Guest context survives sign-in and returns to support chat |
| T-014-043 | Admin fan-out: inbox + badge + in-app + FCM + email + deep link |
| T-014-044 | Admin reply fan-out to the user, per preferences, same thread |
| T-014-045 | Preview redaction + retry deduplication |
| T-014-046 | Guided quick actions; AI never states authoritative state it did not read |

**Exit:** SC-215 .. SC-217.

---

## Wave 4 — Admin console and order operations (P0)

| Task | Outcome |
|---|---|
| T-014-050 | Produce the 24-surface admin audit matrix (closes 013 T102) |
| T-014-051 | Field-by-field manual product creation matrix: EXISTS-at-route or MISSING |
| T-014-052 | Build only the MISSING set |
| T-014-053 | Lifecycle actions with safety refusals and audit rows |
| T-014-054 | Preview parity with the published PDP including the new gallery |
| T-014-055 | Admin order walk paid→packed→shipped→delivered with audit + notification |
| T-014-056 | Refund, partial refund where supported, restock, tracking, packing slip |
| T-014-057 | Denied-side proof for every admin mutation |
| T-014-058 | Customer order journey states, all honest |

**Exit:** SC-218 .. SC-220.

---

## Wave 5 — Measurement and delivery (P0)

| Task | Outcome |
|---|---|
| T-014-070 | Move `purchase` dedupe off the browser onto server-authoritative identity |
| T-014-071 | Separate consent from measurement so a consent-refusing buyer is still counted |
| T-014-072 | Verify all eleven GA4 events fire with server-authoritative money |
| T-014-073 | `refund` references the original transaction id |
| T-014-074 | Prove one real device push receipt, Android and iOS |
| T-014-075 | Prove one transactional email delivered at the provider |
| T-014-076 | Keep FCM/email truth split across nine lanes; registration ≠ delivery |

**Exit:** SC-221 .. SC-223. Gated on OG-207, OG-208.

---

## Wave 6 — Deployed acceptance (P0, strictly last in P0)

| Task | Outcome |
|---|---|
| T-014-090 | Confirm deployed `/version.json` equals merged main |
| T-014-091 | Six-width browser matrix across store surfaces (closes 013 T160) |
| T-014-092 | Trust sweep: no fake stock, fake success, dead buttons, raw backend errors |
| T-014-093 | Seven-tab critical journey walk at one deployed SHA |
| T-014-094 | AntiGravity independent red-team pass |
| T-014-095 | Honest completion report with evidence class per claim |

**Exit:** SC-203, SC-224. Then and only then: `READY_FOR_HITPAY_PRODUCTION_CUTOVER`.

---

## Wave 7 — P1, after the Store is live

- Remaining critical seven-tab journeys: CUJ-2 play, CUJ-3 pay entry, CUJ-4 organise,
  CUJ-5 club, CUJ-8 Deen (007 T074–T077, T080).
- Admin polish: honest empty states, 375px operability, contrast, purpose lines
  (009 T012, T018, T019, T021, T038), and the 009 ledger contradiction (T015/T020/T022).
- Digital rails: private bucket, product versions, entitlement on paid, download
  authorization, Library/Purchases, refund revocation, test-purchase (013 T140–T145).
- Importer: adapter contract implemented for MANUAL/JSON/CSV first; marketplace adapters only
  where an official or compliant API exists.
- Capability columns migration, once a real product needs a kind the live CHECK forbids.
- Session reliability finish: 012 T087, T089.
- Denied-side completion: 004 S-Z30's 25 inferred rows.

## Wave 8 — P2 / post-launch

- AdSense expansion and submission (010 T018 is owner-only and already annotated).
- Auto-generated articles and the editorial pipeline's content half.
- Advanced SEO / AEO / GEO automation.
- Tier-ranker (needs three founder decisions before its Phase 2).
- `/teams` directory and team profiles (004 T091–T099).
- Free-claim rail (013 T150–T152), bundles, event access.
- Growth experimentation. **Ad spend stays off.**

---

## Stop conditions

| Condition | Action |
|---|---|
| A P0 task needs production SQL | Stop. Author the owner package. Do not execute |
| A sandbox case fails | Stop that lane, record the exact failure, do not proceed to the next case |
| Playwright will not launch | Use CDP and label it CDP. Never report it as Playwright |
| A grep returns zero | Run the negative control before reporting an absence |
| Three failed attempts at one problem | Stop and report. Do not keep trying |
| Any temptation to fabricate stock, a success state, or a provider result | Stop. This is the highest-severity defect class in this programme |

---

## What "launched" means

All of: main merged and published; deployed SHA verified; the 21-case sandbox matrix green;
one real sandbox order paid by real webhook with receipt and admin notification; refund and
restock proven exactly once; the flagship PDP showing all five media at six widths with zero
CLS; support chat reachable from the Store with working admin notification; the admin order
chain walked end to end; GA4 purchase counted once; one real device push and one real email
receipt. Anything short of that is a state, not a launch.
