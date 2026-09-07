# 007 T051 — Hardcoded user-facing strings: accessible-name inventory (Lane E)

Date: 2026-09-07. Measured with a source scan for `aria-label="English…"`
literals across `src/components` + `src/routes` (test files excluded).
Reproduce: `src/test/i18n-no-hardcoded-aria.test.ts` exports the detector
(`findLiteralAriaLabels`); the full-scan script lives outside the repo
 Lane-E scratch, pattern `aria-label="[A-Z][A-Za-z /&.,'’—–-]+"`.

## Done this pass (covered set — guarded by T052, fails the build on regress)

| File | Literals removed | Routed through |
|---|---|---|
| `src/components/layout/BottomNav.tsx` | 6 (`Primary`, `More navigation options`, `Close more navigation`, unread/cart templates, coming-soon/maintenance templates) | `nav.primary`, `nav.moreOptions`, `nav.closeMore`, `nav.unreadMessages{count}`, `nav.cartItems{count}`, `nav.statusMaintenance`, `nav.statusComingSoon` |
| `src/components/ask-ilwir/FloatingAskPill.tsx` | 11 (pill label, companion dialog, language/voice/expand/collapse/mic/send/hints, input placeholder+label) | `ask.pill.*` (13 keys incl. `inputPlaceholder`), reuse of `common.close` |

All 21 keys resolve in all seven locales (en ms ar id tr ur fr), proven by
`i18n-no-hardcoded-aria.test.ts` (parity + `{count}` interpolation + negative
control). The same pass gave the pill composer a real input label
(`aria-label` = placeholder key — a placeholder alone is never a label) and
raised every pill control to a 44px minimum target.

## Backlog for the owning lanes (NOT done — do not claim)

497 bare-literal `aria-label`s remain outside the covered set (486 counted by
the ASCII-safe sweep above; the balance carry non-ASCII punctuation and were
counted by the primary scan).

By area: `src/routes` 245 · `src/components` 241 · (+11 covered, now zero).

Top values (cheapest wins first):

| Count | Literal | Suggested key family |
|---|---|---|
| 26 | `Close` | `common.close` already exists in all 7 locales — mechanical swap |
| 5 | `Dismiss` | `notifications.banner.dismissAria` exists — reuse or new `common.dismiss` |
| 5 | `Send` | new `common.send` (chat/composer surfaces) |
| 3 each | `Verified`, `Captain`, `Cancel`, `Clear search`, `Clear`, `Resend verification email`, `Buzzer volume` | per-surface keys |
| 2 each | `Approve`, `Decline`, `Share`, `Delete`, `Reply`, `React`, `Back`, `Previous/Next page`, `Zoom in/out`, `City`, `Venue name`, `Online`, … | per-surface keys |

Hot spots for the owning lanes: PWA sheets (`PwaInstallSheet`,
`PwaUpdateSheet`, `PwaUnsupportedSheet` — install affordances must also satisfy
T063 wording guard), session venue pickers (`Search venue or address`,
`Venue name`, `City`, `Zoom in/out`), chat composer surfaces (`Send`,
`Reply`, `React`), admin telemetry (`Behavioral telemetry`, `Remove set`).

Out of scope of this file: visible (non-aria) hardcoded copy on the seven
main tabs — that is the second half of T051 and belongs to the lanes that own
each surface. This inventory covers accessible names only, per FR-036's
explicit inclusion of `aria-label` values as user-facing text.

## T052 status

`src/test/i18n-no-hardcoded-aria.test.ts` — green. Guards the covered set
(zero literals), proves the 21 keys in all locales, and carries a negative
control (synthetic literal fails the detector; `t()` passes). Extending
COVERED to a new file is a one-line change once that file is migrated.
