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

## T051 status — the seven main tabs (2026-10-30)

### Done this pass: the whole JSX layer

Every JSX text node and every `aria-label` / `title` / `alt` / `label` literal on
the seven tab routes is now a locale key. **80 keys** added, each defined in all
seven locales (en, ms, ar, id, tr, ur, fr) — the structure test requires an exact
key-set match per locale, so there is no English fallback for any of them.

| Domain file | Keys | Covers |
|---|---|---|
| `src/lib/i18n/domains/tabs-shell.ts` | 14 | `tabs.home.*` (3), `tabs.deen.*` (4), `tabs.clubs.label`, `tabs.store.label`, `tabs.fallback.*` (4), `tabs.invite.label` |
| `src/lib/i18n/domains/tabs-profile.ts` | 66 | `tabs.profile.*` — accessible names, reminders, legal acceptance, Community Builder, XP feed |

Also migrated: `src/components/TabErrorFallback.tsx` was itself fully hardcoded
(four sentences plus the tab name). It now takes `labelKey` and translates
internally, because its callers are module-level route configs that cannot call a
hook. Three call sites updated (`_tabs.clubs`, `_tabs.store`, `invite.$code`).

Accessible names included per FR-036: `Copy invite link`, `Filter XP activity`,
`Older XP activity`, `Toggle reward expiry alerts`, `Flex match honours earned
from peers`, `View competitions and honours`, `Sport`, `Deen`, `ILWIR Sports`.

**Method.** Extracted by line-offset with a widened window and a
whitespace-tolerant fallback for wrapped JSX, then verified by re-scan: the JSX
scanner now returns **0** real literals on all seven tabs. Remaining hits are code
fragments (`) : isError ? (`, `fetchMy() as Promise`).

### NOT done: 121 code-level literals

The JSX layer is complete; the **JavaScript** layer is not. Strings held in
variables, ternaries and toast arguments never appear as JSX text, so they are
still hardcoded:

| File | Remaining literals |
|---|---|
| `src/routes/_tabs.profile.tsx` | 71 |
| `src/routes/_tabs.index.tsx` | 16 |
| `src/routes/_tabs.deen.tsx` | 16 |
| `src/routes/_tabs.store.tsx` | 11 |
| `src/routes/_tabs.sessions.tsx` | 3 |
| `src/routes/_tabs.chats.tsx` | 2 |
| `src/routes/_tabs.clubs.tsx` | 2 |
| **Total** | **121** |

Measured with `scripts/_scan-i18n-code.mjs` (capitalised literals containing a
space, excluding `className`/`style`/`data-*`/`to=`/`value=` and `t()` keys).
Representative examples from `_tabs.profile.tsx`: the XP reason labels (`Joined a
session`, `Match MVP`, `Streak bonus`), the toast bodies (`Mission save
temporarily unavailable.`, `Reminder settings saved`), the weekly-plan narrative
lines, and the density toggle labels (`Switch to cozy density`).

T051 therefore stays **open**. Its JSX half is complete and guarded; its
JavaScript half needs ~121 keys × 7 locales and is not started.

### Verification

| Gate | Result |
|---|---|
| `i18n-domain-files-structure.test.ts` | 10/10 — 80 keys × 7 locales, disjoint, ≤700 lines, assembler wired |
| `i18n-no-hardcoded-aria.test.ts` | 5/5 — covered set still zero literals |
| Tab-adjacent suites (10 files incl. `full-app-a11y-scan`, `error-internals-gate`, `022-c3-profile-help-legal`) | **100/100** |
| `tsc --noEmit` | exit 0 |

## T052 status

`src/test/i18n-no-hardcoded-aria.test.ts` — green. Guards the covered set
(zero literals), proves the 21 keys in all locales, and carries a negative
control (synthetic literal fails the detector; `t()` passes). Extending
COVERED to a new file is a one-line change once that file is migrated.
