# Release Gates Checklist — 015 (/spec-checklist)

**Purpose:** "unit tests for the requirements" — each item is answered YES with evidence before Phase D sign-off.

## Store (omni)
- [ ] CHK-S01 Can each of physical, free physical, paid digital, free digital be created and published by staff in admin without SQL? (FR-A03, SC-1)
- [ ] CHK-S02 Is a published product always visible and purchasable, and an unpublished one never? (FR-A04)
- [ ] CHK-S03 Is a digital file reachable only through an owner-verified, time-limited link? (FR-C01/C03)
- [ ] CHK-S04 Does any entitlement exist without a paid order or free claim? Must be NO (SC-2)
- [ ] CHK-S05 Does any MYR 0 order call HitPay? Must be NO (SC-3)
- [ ] CHK-S06 Can MCP and Ask ILWIR create drafts but never publish without confirmation and staff role? (FR-B02/B03)
- [ ] CHK-S07 Does every price, stock, badge and count shown come from data (no fabrication)? (FR-E02, SC-8)
- [ ] CHK-S08 Is the live jersey (rev cbab8f2b) and the 3 power-ups behaviour unchanged? (plan §4)

## Sessions & attendance
- [ ] CHK-A01 Can a new session feature be added with zero edits to core lifecycle files? (SC-5)
- [ ] CHK-A02 Is a forwarded screenshot of a pass always rejected or sent to review? (SC-4)
- [ ] CHK-A03 Are raw coordinates stored anywhere? Must be NO (FR-G02)
- [ ] CHK-A04 Can a host validate attendance without a player proof? Must be NO (AGENTS.md)
- [ ] CHK-A05 Do join errors show user-safe text in all 7 locales? (FR-F04)

## Competition
- [ ] CHK-C01 Does a Flex season close create the qualifier tournament once? (FR-H01)
- [ ] CHK-C02 Can staff cancel/postpone/void/close/notify from admin and MCP with audit? (FR-H03)
- [ ] CHK-C03 Are only real open/upcoming tournaments listed? (FR-H04)

## UX
- [ ] CHK-U01 0 overflow / 0 overlap at 320/375/430/768/1440 on all touched routes (SC-7)
- [ ] CHK-U02 Splash absent on store/product/membership/cart/competition (FR-I01)
- [ ] CHK-U03 Every touched route has loading/empty/restricted/failed/success states (FR-I06)

## Gates (FR-J01)
- [ ] CHK-G01 `git diff --check` clean · CHK-G02 tsc 0 · CHK-G03 full vitest = only known pre-existing failures · CHK-G04 all PGlite harnesses PASS · CHK-G05 build 0 · CHK-G06 security negatives PASS · CHK-G07 live journeys PASS · CHK-G08 remote SHA == Lovable `latest_commit_sha`
