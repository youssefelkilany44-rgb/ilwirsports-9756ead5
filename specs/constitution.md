# Constitution: ILWIR Sports — Five-Star Store

## Project Principles (from AGENTS.md + ledger, supersedes local guesses)
1. **GIT ≠ LIVE.** `main` push never reaches `ilwirsports.app`; Lovable Publish does. Migrations applied by owner hand. Every status must say `in-main` vs `live`.
2. **Small store, not enterprise.** Every feature must pass "would single owner-operator use this on phone?" Shopify-simple > ERP-complex.
3. **Payment ≠ fulfillment.** Separate `payment_status` from `order status`. HitPay webhook auto-confirms, DuitNow manual verify, digital `power_up` auto-completes.
4. **RLS intact.** `assertStaff` for admin, `auth.uid()` for customer, `store_audit_log` for every status change. No `USING(true)`.
5. **No fabrication.** Never invent users, sessions, stock, prices, reviews, analytics. Unknown stays unknown until founder provides truth.
6. **Mobile-first + a11y.** 375px, reduced-motion, WCAG 2.1 AA: alt text, aria-pressed, aria-label, region landmarks, keyboard, focus.
7. **HitPay sandbox until explicit live auth.** Product drafts never auto-publish, channel feeds need complete catalog truth.
8. **Worship free + private.** Faith content sincere, respectful. Visuals: compression bottoms fully cover knees.
9. **Public anon keys safe.** `VITE_SUPABASE_*` anon in `.env` committed for Lovable file-build; `SERVICE_ROLE` NEVER in git — Lovable Cloud secrets only.
10. **Evidence before claim.** No "five-star" without vitest + tsc + TestSprite + axe/lighthouse evidence. `#1` rule for every agent: brain query first.

## Tech Standards
- TanStack Start + React + Supabase + Cloudflare + Lovable (existing, no rewrite)
- Server functions `createServerFn` + `supabaseAdmin` for staff, `supabase` for RLS reads
- `vitest --project unit` for unit (298/298), TestSprite CLI for E2E (38 tests: 6 legacy + 32 new), `node node_modules/typescript/lib/tsc.js --noEmit -p tsconfig.json` (0 errors)
- Never commit secrets, never expose PII/banking/faith data, forward-only migrations

## Testing Policy
- Every server function + UI component has test; TestSprite covers: guest, all 4 member tiers (Free/Plus/Pro/Elite), admin order flow (list→detail→note→ship/deliver), digital vs physical, wishlist, rewards, promo codes, performance/SEO/a11y/security
- tsc clean before commit, push via `./team-push.sh` or `git push origin main` in `_codex_work/join-hotfix`

## What’s Left (priority, from ledger ~1 month ago → now)
1. Publish `f16f303` env hotfix → verify /store loads live
2. Re-run 38 TestSprite tests live (after Publish) — expect 30+ pass
3. One-link importer `specs/one-link-product-importer/spec.md:1` — Shopee/AliExpress → draft products
4. Article clusters + Search Console indexing
5. HitPay live keys (#29, owner-gated)
6. Store performance: bundle split, image optimization, LCP <2.5s, CLS <0.1
7. Admin sale email leg (currently in-app+push only, no email) — from ledger

## Verification Gates (RUFLO consensus ≥80%)
- `vitest` 0 failed, `tsc` 0 errors, `testsprite test lint` 0 problems, `git ls-files .env` tracked, no `SERVICE_ROLE` in client bundle
