# Checklist 013 - Release Readiness

Nothing in Spec 013 may be called release-ready until every row is PASS or
explicitly gated. A gated row is never reported as PASS.

## A. Backward compatibility (hard gate)

| # | Item | Proof | Task |
|---|---|---|---|
| A1 | 12 products still present | connector count | T112 |
| A2 | `product_kind` distribution still physical=9, power_up=3 | `admin_select` | T112 |
| A3 | 4 published/live, 8 archived, 0 draft unchanged | `admin_store_overview` | T112 |
| A4 | 33 feed variants included, 0 skipped (absent deliberate edits) | `feed_preview_diff` | T111, T112 |
| A5 | 9 paid orders unchanged; gross still 461505 cents | `admin_select orders` | T112 |
| A6 | The 4 live PDPs render with identical media resolution | browser | T112, T160 |
| A7 | Video-only product `ilwir-obsidian-energy` still renders | browser | T121, T160 |

## B. Merchant admin

| # | Item | Proof | Task |
|---|---|---|---|
| B1 | Create -> draft -> edit -> preview -> publish with no code and no SQL | screen capture | T130, T131, T132 |
| B2 | Unpublish, archive, duplicate, delete-where-safe, restore-where-safe | per-action capture | T131 |
| B3 | Product with orders cannot be hard-deleted | refusal capture | T131 |
| B4 | Kind change blocked on a product with orders | refusal capture | T131 |
| B5 | Form shows only capability-applicable fields, all 5 kinds | 5 field-presence assertions | T130 |
| B6 | No shipping/inventory fields on a purely digital product | assertion | T130 |
| B7 | Every mutation audited in the existing audit trail | audit rows | T131 |
| B8 | Readiness gate blocks publish with named reasons | capture | T125, T133 |
| B9 | Preview output identical to published output | diff | T132 |

## C. PDP media gallery

| # | Item | Proof | Task |
|---|---|---|---|
| C1 | Multiple images ordered, cover set, alt text present | admin + PDP | T120, T121 |
| C2 | Thumbnail rail, arrows, mobile swipe, desktop click, keyboard arrows | browser matrix | T121, T160 |
| C3 | Active index/count visible and announced | a11y assertion | T121 |
| C4 | First/last clamp behaviour correct; controls disabled not inert | test | T121 |
| C5 | Single-image product degrades cleanly | test | T121 |
| C6 | Variant media sync; variant without media does not reset | test | T122 |
| C7 | Measured layout shift = 0 at all six widths | measurement | T124 |
| C8 | Failed image renders defined fallback | test | T121 |
| C9 | No vertical-scroll capture, no nested horizontal-scroll trap | browser | T121, T160 |
| C10 | Lightbox built with focus trap + Escape, or formally DECLINED | either | T123 |

## D. Digital download

| # | Item | Proof | Task |
|---|---|---|---|
| D1 | Assets in a PRIVATE bucket; no public raw URL is the fulfilment path | bucket policy | T105, T140 |
| D2 | Entitlement created only on durable webhook paid truth | webhook test | T141 |
| D3 | Replayed webhook -> exactly one entitlement | replay test | T141 |
| D4 | Forged/mismatched webhook -> zero entitlements | negative test | T141 |
| D5 | Client cannot create an entitlement | negative test | T141 |
| D6 | Download endpoint verifies ownership, mints short-lived signed access | test | T142 |
| D7 | Signed-out, wrong-user, expired, over-limit, revoked all denied | 5 negatives | T142 |
| D8 | Every download attempt audited with reason | audit rows | T142 |
| D9 | Reachable from order history and receipt; admin can resend | capture | T143 |
| D10 | Digital-only cart requests no address and no shipping cost | test | T144 |
| D11 | Asset replacement versions rather than mutates | test | T140 |

## E. External link

| # | Item | Proof | Task |
|---|---|---|---|
| E1 | https-only destination; javascript/data URIs rejected | negative test | T145 |
| E2 | Reveal policy always / after_payment / after_claim each honoured | 3 tests | T145 |
| E3 | `rel="noopener noreferrer"` present | DOM assertion | T145 |
| E4 | No fabricated local paid order after an external purchase | order query | T145 |
| E5 | Admin preview works without publishing | capture | T145 |

## F. Free claim

| # | Item | Proof | Task |
|---|---|---|---|
| F1 | ZERO HitPay calls during a free claim | provider-call log | T150 |
| F2 | No MYR 0 payment intent constructed anywhere | code + runtime assertion | T150 |
| F3 | Price and eligibility resolved server-side; client claim ignored | negative test | T150 |
| F4 | Concurrent double-submit -> exactly one entitlement | concurrency test | T150 |
| F5 | Finite inventory of 1 with two claimers -> one success, one honest refusal | test | T150 |
| F6 | Per-user limit enforced server-side | test | T150 |
| F7 | Receipt + history entry produced | capture | T151 |
| F8 | Free physical still collects shipping; free digital fulfils digitally | 2 tests | T151 |
| F9 | Abuse/fraud boundary approved by owner | owner sign-off | OG-103 |
| F10 | Claims visible to admin and counted in analytics | capture | T151, T163 |

## G. Mixed capability

| # | Item | Proof | Task |
|---|---|---|---|
| G1 | Physical + bonus digital asset: ships AND grants, from one order | test | T152 |
| G2 | Capability resolver refuses to guess an unstated `policy` atom | unit test | T110 |
| G3 | Unknown kind string -> explicit error, never a silent default | unit test | T110 |

## H. Security

| # | Item | Proof | Task |
|---|---|---|---|
| H1 | Every new table has RLS enabled at creation | live read | T103, T113 |
| H2 | No blanket `using (true)` policy for authenticated | policy read | T113 |
| H3 | anon has no access to entitlements or digital assets | negative test | T113 |
| H4 | A user cannot read another user's entitlement | negative test | T113 |
| H5 | No column grant widened on products/orders/order items | `audit:rls-mapping` | T113 |
| H6 | Download audit readable by admin only | negative test | T142 |
| H7 | `restock_order_items` still service-role only | privilege probe | T113 |
| H8 | HitPay webhook route has no unreviewed modification (`git diff` per change; the two mandated exceptions — paid CAS `639feb1e`, restock physical scope `8108679c5` — are recorded in tasks.md) | `git diff` | all |

## I. Experience

| # | Item | Proof | Task |
|---|---|---|---|
| I1 | Six widths 320/360/375/390/430/768 + desktop, all store surfaces | matrix | T160 |
| I2 | Light/dark, LTR/RTL, reduced motion | matrix | T160 |
| I3 | Keyboard path, >=44px targets, safe areas, bottom nav intact | matrix | T160 |
| I4 | Zero horizontal overflow, exactly one `<main>` | matrix | T160 |
| I5 | Back behaviour, refresh, deep link, stale cache | matrix | T160 |
| I6 | Offline/retry, network error, slow response, double click | matrix | T160 |
| I7 | NO indefinite skeleton on any store surface | matrix | T160 |
| I8 | No raw backend error text surfaced | trust sweep | T161 |
| I9 | No dead buttons | trust sweep | T161 |
| I10 | No fake stock, fake success, or fake premium claims | trust sweep | T161 |
| I11 | Unbuilt capability reads COMING SOON or is hidden | trust sweep | T161 |

## J. Gates that must remain closed

| # | Gate | State |
|---|---|---|
| J1 | OG-101 production SQL | OWNER - no agent applies |
| J2 | OG-102 storage bucket policy | OWNER |
| J3 | OG-103 free-claim abuse policy | OWNER |
| J4 | OG-104 browser proof | EXTERNAL |
| J5 | OG-105 HitPay sandbox credentials | EXTERNAL |
| J6 | OG-106 live real-money HitPay | FORBIDDEN without explicit owner authorization |
| J7 | OG-107 live schema discovery (`admin_list_tables` broken) | EXTERNAL |
| J8 | Lovable publish | OWNER (012 OG-4) |

## K. Deen protection (must stay true while the store expands)

| # | Item | Proof |
|---|---|---|
| K1 | No store, ad, or monetization surface introduced into salah/Quran/duas/tasbih | DOM sweep |
| K2 | No manipulative urgency UI added to Deen | review |
| K3 | Worship data privacy unchanged | review |

## Final rule

A blocked live proof does not erase source-level work.
A source-level pass does not satisfy a live gate.
Both are reported separately, always.
