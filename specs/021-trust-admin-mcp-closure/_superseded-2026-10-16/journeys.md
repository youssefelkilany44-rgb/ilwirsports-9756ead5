# Journey Map — 9 personas (FR-038)

Legend: ✅ works on live `e9d1a32` · ⚠️ friction/bug · ⛔ blocked · 🔧 fixed by spec 021 (FR ref)

## 1. Visitor (anonymous)

| Step | Surface | State |
|---|---|---|
| Land | Home | ⚠️ counter differs from `/play` → 🔧 FR-003/004 |
| Read | Home intro | ⚠️ hardcoded "Kuala Lumpur" → 🔧 FR-005 |
| Language | any | ⚠️ SSR locale leak between requests → 🔧 FR-001/002 |
| Browse store | `/store` | ⚠️ QA products visible, ad slot "unavailable" frame → 🔧 FR-006/007 |
| Sign up | auth | ✅ |

**Emotion curve**: curious → doubtful (numbers disagree) → trust restored after 021.

## 2. Player

Find sessions (`/sessions`) ⚠️ empty radius dead-end → 🔧 FR-008 · Join + consent ✅ (D-055 verify FR-009) · Pay host (sandbox/QR) ✅ · Check-in ✅ · XP/progress ✅.

## 3. Host

Create (guided, seats host) ✅ · Share links ✅ · Approve payments ✅ · Check-in code ✅ · Message players ✅ · Refund mark ✅ · Host perks (featured/spotlight/topOf*) ⛔ unbuilt → 🔧 "Coming soon" FR-031.

## 4. Club owner

Create club ✅ · Manage members ✅ · Teams ✅ · Register team into league ✅ · Club featured ⛔ unbuilt → "Coming soon".

## 5. League organiser (ILWIR staff)

Create league/season ✅ · Approve registrations ✅ · Console results ✅ · Flex disputes ✅ · Season close readiness ✅ · Coach tools ⛔ "Coming soon".

## 6. Store buyer

Product page ✅ · Variants/packages ✅ · Up-front total ✅ · Guest checkout ✅ · Pay ⛔ LIVE NO-GO (sandbox only) · Order email ✅ · Digital download ✅ (signed).

## 7. Member

View tiers ✅ · Buy Plus/Pro/Elite ⛔ plan IDs NULL → 🔧 FR-032 honest unavailable · Perks list ⚠️ some unbuilt shown as active → 🔧 FR-031 · Barakah absent → verified Scenario E.

## 8. Store manager

Admin UI full product lifecycle ✅ · MCP connector ⚠️ 10 gaps (restore, delete, typed patch, input schema, schedule, video/spin, typed variants/clear, signed upload, capability fields, packages) → 🔧 FR-020..030.

## 9. Admin / super_admin

super_admin blocked from some admin pages/RPCs ⚠️ → 🔧 FR-011..014 · KPI blank on auth lapse ⚠️ → 🔧 FR-017 · lists capped at 50–1000 rows ⚠️ → 🔧 FR-015/016 · no per-user journey ⚠️ → 🔧 FR-018/019.

## Cross-journey trust moments (design rules)

1. Numbers agree everywhere (one definition).
2. Nothing broken is shown to the public (ads collapse, QA hidden).
3. Every perk/price is truthful ("Coming soon", "unavailable").
4. Staff tools say *why* they cannot act (expired session, has_orders, slug collision).
